"""Facturation mensuelle des bars, rapports bar / organisateur et exports CSV / PDF.

- Joueurs d'un mois = inscriptions confirmées aux tournois du bar qui ont eu lieu ce mois-là
  (hors tournois annulés). Un joueur venu à deux tournois compte deux fois.
- Facture = joueurs × tarif par joueur (réglage admin, 1 € par défaut).
- CA indirect estimé = joueurs × consommation moyenne déclarée par le bar.
"""

import csv
import io
from datetime import date, datetime
from zoneinfo import ZoneInfo

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q, Sum

from apps.payments.models import Payment, Transfer
from apps.tournaments.models import Registration, Tournament

from .models import BillingSettings, Venue, VenueInvoice

LOCAL_TZ = ZoneInfo(settings.TIME_ZONE)
MONTH_NAMES = [
    "janvier", "février", "mars", "avril", "mai", "juin",
    "juillet", "août", "septembre", "octobre", "novembre", "décembre",
]  # fmt: skip


class ReportError(Exception):
    """Paramètre de rapport invalide (message affiché à l'utilisateur)."""


# --- Mois ----------------------------------------------------------------------------
def parse_month(value: str | None, *, default: date) -> date:
    if not value:
        return default
    try:
        year, month = (int(part) for part in value.split("-"))
        return date(year, month, 1)
    except ValueError as exc:
        raise ReportError("Mois invalide : format attendu AAAA-MM.") from exc


def month_bounds(month: date) -> tuple[datetime, datetime]:
    start = datetime(month.year, month.month, 1, tzinfo=LOCAL_TZ)
    following = date(month.year + month.month // 12, month.month % 12 + 1, 1)
    end = datetime(following.year, following.month, 1, tzinfo=LOCAL_TZ)
    return start, end


def previous_month(today: date) -> date:
    return date(today.year - (today.month == 1), (today.month - 2) % 12 + 1, 1)


def month_label(month: date) -> str:
    return f"{MONTH_NAMES[month.month - 1]} {month.year}"


def _pct(part: int, total: int) -> float:
    return round(100 * part / total, 1) if total else 0.0


# --- Rapports ---------------------------------------------------------------------------
def _tournament_rows(tournaments) -> list[dict]:
    confirmed = Q(registrations__status=Registration.Status.CONFIRMED)
    paid = Q(payments__status=Payment.Status.PAID)
    rows = []
    qs = tournaments.annotate(
        players=Count("registrations", filter=confirmed, distinct=True),
    ).order_by("starts_at")
    revenue = {
        r["pk"]: r
        for r in tournaments.annotate(
            gross=Sum("payments__amount_cents", filter=paid, default=0),
            venue_share=Sum("payments__venue_amount_cents", filter=paid, default=0),
            platform_share=Sum("payments__platform_amount_cents", filter=paid, default=0),
        ).values("pk", "gross", "venue_share", "platform_share")
    }
    # Tickets de pack utilisés : part du bar reversée à la fin du tournoi (DECISIONS D8)
    pack_shares = dict(
        Transfer.objects.filter(
            registration__tournament__in=tournaments, beneficiary=Transfer.Beneficiary.VENUE
        )
        .exclude(status=Transfer.Status.REVERSED)
        .values("registration__tournament")
        .annotate(total=Sum("amount_cents"))
        .values_list("registration__tournament", "total")
    )
    for t in qs.select_related("venue"):
        money = revenue[t.pk]
        rows.append(
            {
                "tournament": t.title,
                "slug": t.slug,
                "venue": t.venue.name,
                "starts_at": t.starts_at,
                "players": t.players,
                "capacity": t.max_players,
                "fill_rate": _pct(t.players, t.max_players),
                "gross_cents": money["gross"],
                "venue_share_cents": money["venue_share"] + pack_shares.get(t.pk, 0),
                "platform_share_cents": money["platform_share"],
            }
        )
    return rows


def _played_in(month: date, **filters):
    start, end = month_bounds(month)
    return Tournament.objects.filter(starts_at__gte=start, starts_at__lt=end, **filters).exclude(
        status__in=[Tournament.Status.CANCELLED, Tournament.Status.DRAFT]
    )


def venue_report(venue: Venue, month: date) -> dict:
    rows = _tournament_rows(_played_in(month, venue=venue))
    players = sum(r["players"] for r in rows)
    unit = BillingSettings.current().price_per_player_cents
    return {
        "venue": venue.name,
        "month": month,
        "month_label": month_label(month),
        "tournaments": rows,
        "tournaments_count": len(rows),
        "players": players,
        "fill_rate": _pct(players, sum(r["capacity"] for r in rows)),
        "ticket_revenue_cents": sum(r["venue_share_cents"] for r in rows),
        "indirect_revenue_cents": players * venue.avg_spend_per_player_cents,
        "unit_price_cents": unit,
        "invoice_amount_cents": players * unit,
    }


def organizer_report(user, month: date) -> dict:
    rows = _tournament_rows(_played_in(month, organizer=user))
    players = sum(r["players"] for r in rows)
    return {
        "month": month,
        "month_label": month_label(month),
        "tournaments": rows,
        "tournaments_count": len(rows),
        "players": players,
        "fill_rate": _pct(players, sum(r["capacity"] for r in rows)),
        "gross_revenue_cents": sum(r["gross_cents"] for r in rows),
        "venue_share_cents": sum(r["venue_share_cents"] for r in rows),
        "platform_share_cents": sum(r["platform_share_cents"] for r in rows),
    }


# --- Factures ---------------------------------------------------------------------------
def invoice_number(venue: Venue, month: date) -> str:
    return f"CB-{month:%Y%m}-{venue.pk:05d}"


def generate_invoices(month: date) -> int:
    """Crée les factures du mois (une par bar ayant reçu des joueurs). Rejouable sans doublon."""
    created = 0
    unit = BillingSettings.current().price_per_player_cents
    venues = Venue.objects.filter(tournaments__in=_played_in(month)).distinct()
    for venue in venues:
        if VenueInvoice.objects.filter(venue=venue, month=month).exists():
            continue
        report = venue_report(venue, month)
        if report["players"] == 0:
            continue
        try:
            with transaction.atomic():
                VenueInvoice.objects.create(
                    venue=venue,
                    number=invoice_number(venue, month),
                    month=month,
                    players_count=report["players"],
                    tournaments_count=report["tournaments_count"],
                    unit_price_cents=unit,
                    amount_cents=report["players"] * unit,
                )
            created += 1
        except IntegrityError:
            continue  # créée en parallèle
    return created


# --- Exports -----------------------------------------------------------------------------
def euros(cents: int) -> str:
    return f"{cents / 100:.2f}".replace(".", ",") + " €"


CSV_HEADERS = [
    ("tournament", "Tournoi"),
    ("venue", "Bar"),
    ("starts_at", "Date"),
    ("players", "Joueurs"),
    ("capacity", "Places"),
    ("fill_rate", "Remplissage (%)"),
    ("gross_cents", "CA tickets (€)"),
    ("venue_share_cents", "Part bar (€)"),
    ("platform_share_cents", "Part plateforme (€)"),
]


def _cell(key: str, value) -> str:
    if key.endswith("_cents"):
        return f"{value / 100:.2f}".replace(".", ",")
    if key == "starts_at":
        return value.astimezone(LOCAL_TZ).strftime("%d/%m/%Y %H:%M")
    if isinstance(value, float):
        return f"{value:.1f}".replace(".", ",")
    return str(value)


def to_csv(rows: list[dict]) -> str:
    """CSV au format français (séparateur « ; », virgule décimale), lisible dans Excel."""
    buffer = io.StringIO()
    buffer.write("﻿")  # BOM : accents corrects à l'ouverture dans Excel
    writer = csv.writer(buffer, delimiter=";")
    writer.writerow([label for _, label in CSV_HEADERS])
    for row in rows:
        writer.writerow([_safe(_cell(key, row[key])) for key, _ in CSV_HEADERS])
    return buffer.getvalue()


def _safe(text: str) -> str:
    """Neutralise l'injection de formules dans les tableurs (=, +, -, @ en début de cellule)."""
    return f"'{text}" if text[:1] in {"=", "+", "-", "@", "\t", "\r"} else text


def to_pdf(title: str, summary: list[tuple[str, str]], rows: list[dict]) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4, landscape
    from reportlab.lib.styles import getSampleStyleSheet
    from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=landscape(A4), title=title, author="ChessBar")
    styles = getSampleStyleSheet()
    story = [Paragraph(title, styles["Title"]), Spacer(1, 8)]
    summary_table = Table(summary, hAlign="LEFT")
    summary_table.setStyle(TableStyle([("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold")]))
    story += [summary_table, Spacer(1, 14)]
    data = [[label for _, label in CSV_HEADERS]]
    data += [
        [
            euros(row[key]) if key.endswith("_cents") else _cell(key, row[key])
            for key, _ in CSV_HEADERS
        ]
        for row in rows
    ]
    table = Table(data, repeatRows=1)
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0F1115")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#F4EFE6")),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#6B4F3A")),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#F4EFE6")]),
            ]
        )
    )
    story.append(table if rows else Paragraph("Aucun tournoi ce mois-ci.", styles["Normal"]))
    doc.build(story)
    return buffer.getvalue()


def venue_report_pdf(report: dict) -> bytes:
    summary = [
        ("Bar", report["venue"]),
        ("Mois", report["month_label"]),
        ("Joueurs", str(report["players"])),
        ("Taux de remplissage", f"{report['fill_rate']:.1f} %".replace(".", ",")),
        ("Revenus tickets (part bar)", euros(report["ticket_revenue_cents"])),
        ("CA indirect estimé", euros(report["indirect_revenue_cents"])),
        (
            "Facture ChessBar",
            f"{report['players']} × {euros(report['unit_price_cents'])} = "
            f"{euros(report['invoice_amount_cents'])}",
        ),
    ]
    return to_pdf(f"Rapport mensuel — {report['venue']}", summary, report["tournaments"])


def organizer_report_pdf(report: dict, name: str) -> bytes:
    summary = [
        ("Organisateur", name),
        ("Mois", report["month_label"]),
        ("Tournois", str(report["tournaments_count"])),
        ("Joueurs", str(report["players"])),
        ("Taux de remplissage", f"{report['fill_rate']:.1f} %".replace(".", ",")),
        ("CA tickets", euros(report["gross_revenue_cents"])),
    ]
    return to_pdf(f"Revenus du mois — {report['month_label']}", summary, report["tournaments"])


def invoice_pdf(invoice: VenueInvoice) -> bytes:
    summary = [
        ("Facture", invoice.number),
        ("Bar", f"{invoice.venue.name} — {invoice.venue.address}, {invoice.venue.city}"),
        ("SIRET", invoice.venue.siret or "—"),
        ("Période", month_label(invoice.month)),
        ("Joueurs accueillis", str(invoice.players_count)),
        ("Prix par joueur", euros(invoice.unit_price_cents)),
        ("Montant", euros(invoice.amount_cents)),
        ("Statut", invoice.get_status_display()),
    ]
    rows = venue_report(invoice.venue, invoice.month)["tournaments"]
    return to_pdf(f"Facture {invoice.number}", summary, rows)
