"""Indicateurs de la plateforme pour l'administrateur."""

from datetime import timedelta

from django.db.models import Count, Sum
from django.utils import timezone

from apps.payments.models import Payment
from apps.ticketing.models import Subscription
from apps.tournaments.models import Registration, Tournament
from apps.venues.models import Venue

from .models import User

ACTIVE_WINDOW = timedelta(days=30)


def _month_start(now):
    return timezone.localtime(now).replace(day=1, hour=0, minute=0, second=0, microsecond=0)


def platform_stats() -> dict:
    now = timezone.now()
    month = _month_start(now)
    since = now - ACTIVE_WINDOW
    paid = Payment.objects.filter(status=Payment.Status.PAID, paid_at__gte=month)
    totals = paid.aggregate(
        gross=Sum("amount_cents", default=0), platform=Sum("platform_amount_cents", default=0)
    )
    by_type = {
        row["sale_type"]: row["total"]
        for row in paid.values("sale_type").annotate(total=Sum("amount_cents"))
    }
    recent = Tournament.objects.filter(starts_at__gte=since, starts_at__lte=now)
    return {
        "month": month,
        "revenue_cents": totals["gross"],
        "platform_revenue_cents": totals["platform"],
        "revenue_by_type": by_type,
        "refunds_this_month": Payment.objects.filter(
            status=Payment.Status.REFUNDED, refunded_at__gte=month
        ).count(),
        "payments_to_review": Payment.objects.filter(status=Payment.Status.NEEDS_REVIEW).count()
        + Payment.objects.filter(disputed=True).count(),
        "active_players": Registration.objects.filter(
            status=Registration.Status.CONFIRMED, tournament__in=recent
        )
        .values("player")
        .distinct()
        .count(),
        "active_organizers": recent.values("organizer").distinct().count(),
        "active_venues": Venue.objects.filter(status=Venue.Status.ACTIVE).count(),
        "pending_venues": Venue.objects.filter(status=Venue.Status.PENDING).count(),
        "new_users": User.objects.filter(date_joined__gte=month, is_active=True).count(),
        "active_subscriptions": Subscription.objects.filter(
            status=Subscription.Status.ACTIVE
        ).count(),
        "upcoming_tournaments": Tournament.objects.filter(
            starts_at__gte=now, status=Tournament.Status.PUBLISHED
        ).count(),
        "users_by_role": dict(
            User.objects.filter(is_active=True)
            .values_list("role")
            .annotate(n=Count("pk"))
            .values_list("role", "n")
        ),
    }
