from datetime import date, datetime, timedelta
from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.accounts.models import User
from apps.payments.models import Payment, SaleType
from apps.payments.services import create_pending_payment
from apps.tournaments.models import Registration, Tournament
from apps.venues import billing
from apps.venues.models import BillingSettings, Venue, VenueInvoice

LOCAL = billing.LOCAL_TZ


class MonthMathTests(TestCase):
    def test_months(self):
        self.assertEqual(billing.previous_month(date(2027, 1, 15)), date(2026, 12, 1))
        self.assertEqual(billing.previous_month(date(2027, 3, 1)), date(2027, 2, 1))
        start, end = billing.month_bounds(date(2026, 12, 1))
        self.assertEqual((start.month, end.year, end.month), (12, 2027, 1))
        self.assertEqual(billing.parse_month("2027-02", default=None), date(2027, 2, 1))
        with self.assertRaises(billing.ReportError):
            billing.parse_month("février", default=None)
        self.assertEqual(billing.month_label(date(2027, 8, 1)), "août 2027")


class BillingBase(TestCase):
    MONTH = date(2027, 3, 1)

    def setUp(self):
        self.client = APIClient()
        self.owner = User.objects.create_user("bar@test.fr", "x", role=User.Role.VENUE_OWNER)
        self.other_owner = User.objects.create_user(
            "autre-bar@test.fr", "x", role=User.Role.VENUE_OWNER
        )
        self.organizer = User.objects.create_user("orga@test.fr", "x", role=User.Role.ORGANIZER)
        self.venue = Venue.objects.create(
            owner=self.owner,
            name="Le Fou",
            address="1 rue",
            city="Paris",
            postal_code="75011",
            status=Venue.Status.ACTIVE,
            avg_spend_per_player_cents=800,
            siret="12345678901234",
        )
        self.players = [User.objects.create_user(f"j{i}@test.fr", "x") for i in range(4)]
        on = datetime(2027, 3, 10, 19, tzinfo=LOCAL)
        self.t1 = self.tournament("Blitz", on, confirmed=3, pending=1)
        self.t2 = self.tournament('=HYPERLINK("x")', on + timedelta(days=7), confirmed=2)
        self.tournament("Annulé", on, confirmed=4, status=Tournament.Status.CANCELLED)
        self.tournament("Avril", datetime(2027, 4, 2, 19, tzinfo=LOCAL), confirmed=4)
        payment = create_pending_payment(
            self.players[0],
            sale_type=SaleType.TOURNAMENT_TICKET,
            amount_cents=1000,
            tournament=self.t1,
        )
        Payment.objects.filter(pk=payment.pk).update(status=Payment.Status.PAID)

    def tournament(self, title, starts_at, confirmed, pending=0, status=None):
        t = Tournament.objects.create(
            venue=self.venue,
            organizer=self.organizer,
            title=title,
            starts_at=starts_at,
            max_players=10,
            ticket_price_cents=500,
            status=status or Tournament.Status.FINISHED,
        )
        for player in self.players[:confirmed]:
            Registration.objects.create(
                tournament=t, player=player, status=Registration.Status.CONFIRMED
            )
        for player in self.players[confirmed : confirmed + pending]:
            Registration.objects.create(
                tournament=t, player=player, status=Registration.Status.PENDING_PAYMENT
            )
        return t

    def report_url(self, venue=None, **params):
        query = "&".join(f"{k}={v}" for k, v in {"month": "2027-03", **params}.items())
        return f"/api/v1/venues/{(venue or self.venue).slug}/report/?{query}"


class VenueReportTests(BillingBase):
    def test_monthly_figures(self):
        report = billing.venue_report(self.venue, self.MONTH)
        self.assertEqual(report["tournaments_count"], 2)  # annulé et avril exclus
        self.assertEqual(report["players"], 5)  # 3 + 2 confirmés, attente exclue
        self.assertEqual(report["fill_rate"], 25.0)
        self.assertEqual(report["ticket_revenue_cents"], 700)  # 70 % de 10 €
        self.assertEqual(report["indirect_revenue_cents"], 5 * 800)
        self.assertEqual(report["invoice_amount_cents"], 5 * 100)

    def test_owner_api_and_exports(self):
        self.client.force_authenticate(self.owner)
        res = self.client.get(self.report_url())
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data["players"], 5)

        csv = self.client.get(self.report_url(export="csv"))
        self.assertEqual(csv["Content-Type"], "text/csv")
        body = csv.content.decode("utf-8")
        self.assertTrue(body.startswith("﻿Tournoi;Bar;Date"))
        self.assertIn("'=HYPERLINK", body)  # pas d'injection de formule
        self.assertIn("10,00", body)

        pdf = self.client.get(self.report_url(export="pdf"))
        self.assertEqual(pdf["Content-Type"], "application/pdf")
        self.assertTrue(pdf.content.startswith(b"%PDF"))

    def test_permissions(self):
        self.assertEqual(APIClient().get(self.report_url()).status_code, 401)
        self.client.force_authenticate(self.other_owner)
        self.assertEqual(self.client.get(self.report_url()).status_code, 403)

    def test_invalid_month(self):
        self.client.force_authenticate(self.owner)
        res = self.client.get(self.report_url(month="mars"))
        self.assertEqual(res.status_code, 400)
        self.assertIn("AAAA-MM", res.data["detail"])


class InvoiceTests(BillingBase):
    def test_generate_once_with_configured_price(self):
        settings = BillingSettings.current()
        settings.price_per_player_cents = 200
        settings.save()
        self.assertEqual(billing.generate_invoices(self.MONTH), 1)
        self.assertEqual(billing.generate_invoices(self.MONTH), 0)
        invoice = VenueInvoice.objects.get()
        self.assertEqual(invoice.number, f"CB-202703-{self.venue.pk:05d}")
        self.assertEqual((invoice.players_count, invoice.amount_cents), (5, 1000))

    def test_no_invoice_without_players(self):
        self.assertEqual(billing.generate_invoices(date(2027, 1, 1)), 0)

    def test_management_command(self):
        out = StringIO()
        call_command("generate_venue_invoices", "--month", "2027-03", stdout=out)
        self.assertIn("1 facture(s) créée(s) pour mars 2027", out.getvalue())

    def test_owner_lists_and_downloads_invoice(self):
        billing.generate_invoices(self.MONTH)
        invoice = VenueInvoice.objects.get()
        self.client.force_authenticate(self.owner)
        listing = self.client.get(f"/api/v1/venues/{self.venue.slug}/invoices/")
        self.assertEqual(listing.data["results"][0]["number"], invoice.number)
        url = f"/api/v1/venues/{self.venue.slug}/invoices/{invoice.number}/pdf/"
        pdf = self.client.get(url)
        self.assertTrue(pdf.content.startswith(b"%PDF"))
        self.client.force_authenticate(self.other_owner)
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_admin_marks_paid_and_downloads(self):
        billing.generate_invoices(self.MONTH)
        invoice = VenueInvoice.objects.get()
        admin_user = User.objects.create_superuser("admin@test.fr", "x")
        self.client.force_login(admin_user)
        self.client.post(
            "/admin/venues/venueinvoice/",
            {"action": "mark_paid", "_selected_action": [invoice.pk]},
        )
        invoice.refresh_from_db()
        self.assertEqual(invoice.status, VenueInvoice.Status.PAID)
        pdf = self.client.get(f"/admin/venues/venueinvoice/{invoice.pk}/pdf/")
        self.assertTrue(pdf.content.startswith(b"%PDF"))


class OrganizerReportTests(BillingBase):
    URL = "/api/v1/tournaments/organizer-report/?month=2027-03"

    def test_organizer_report(self):
        self.client.force_authenticate(self.organizer)
        data = self.client.get(self.URL).data
        self.assertEqual((data["tournaments_count"], data["players"]), (2, 5))
        self.assertEqual(data["gross_revenue_cents"], 1000)
        pdf = self.client.get(self.URL + "&export=pdf")
        self.assertTrue(pdf.content.startswith(b"%PDF"))

    def test_players_cannot_see_it(self):
        self.client.force_authenticate(self.players[0])
        self.assertEqual(self.client.get(self.URL).status_code, 403)


class VenueManagementTests(BillingBase):
    def payload(self, **extra):
        return {
            "name": "La Dame",
            "address": "2 rue",
            "city": "Lyon",
            "postal_code": "69001",
            **extra,
        }

    def test_only_venue_owners_create_venues(self):
        self.client.force_authenticate(self.players[0])
        self.assertEqual(
            self.client.post("/api/v1/venues/", self.payload(), format="json").status_code, 403
        )
        self.client.force_authenticate(self.owner)
        res = self.client.post("/api/v1/venues/", self.payload(), format="json")
        self.assertEqual(res.status_code, 201)
        self.assertEqual(res.data["status"], Venue.Status.PENDING)

    def test_siret_validated_and_private(self):
        self.client.force_authenticate(self.owner)
        res = self.client.post("/api/v1/venues/", self.payload(siret="123"), format="json")
        self.assertEqual(res.status_code, 400)
        public = APIClient().get(f"/api/v1/venues/{self.venue.slug}/").data
        self.assertNotIn("siret", public)
        self.assertNotIn("avg_spend_per_player_cents", public)
        mine = self.client.get(f"/api/v1/venues/{self.venue.slug}/").data
        self.assertEqual(mine["siret"], "12345678901234")
