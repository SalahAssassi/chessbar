"""Droit d'accès (RGPD, art. 15) : export de toutes les données d'un utilisateur."""

from django.utils import timezone


def _rows(qs, *fields) -> list[dict]:
    return [
        {k: (v.isoformat() if hasattr(v, "isoformat") else v) for k, v in row.items()}
        for row in qs.values(*fields)
    ]


def export_user_data(user) -> dict:
    from apps.academy.models import CourseEnrollment
    from apps.loyalty.models import Referral, UserBadge
    from apps.notifications.models import DeviceToken, Notification
    from apps.payments.models import Payment
    from apps.ratings.models import PlayerRating, RatingChange
    from apps.ticketing.models import Subscription, TicketMovement
    from apps.tournaments.models import Registration

    rating = PlayerRating.objects.filter(user=user).values("rating", "peak_rating").first()
    return {
        "exported_at": timezone.now().isoformat(),
        "profile": {
            "email": user.email,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "city": user.city,
            "phone": user.phone,
            "role": user.role,
            "date_joined": user.date_joined.isoformat(),
            "accepted_terms_at": user.accepted_terms_at.isoformat()
            if user.accepted_terms_at
            else None,
            "marketing_opt_in": user.marketing_opt_in,
            "public_id": str(user.public_id),
        },
        "tournament_registrations": _rows(
            Registration.objects.filter(player=user),
            "tournament__title", "tournament__starts_at", "status", "payment_method", "created_at",
        ),
        "payments": _rows(
            Payment.objects.filter(user=user),
            "sale_type", "amount_cents", "currency", "status", "created_at", "paid_at",
        ),
        "ticket_movements": _rows(
            TicketMovement.objects.filter(wallet__user=user), "delta", "reason", "created_at"
        ),
        "subscriptions": _rows(
            Subscription.objects.filter(user=user),
            "plan__name", "status", "current_period_start", "current_period_end", "is_gift",
        ),
        "courses": _rows(
            CourseEnrollment.objects.filter(user=user), "course__title", "created_at"
        ),
        "rating": rating,
        "rated_games": _rows(
            RatingChange.objects.filter(user=user),
            "played_at", "color", "score", "rating_before", "rating_after",
        ),
        "badges": _rows(UserBadge.objects.filter(user=user), "badge__name", "awarded_at"),
        "referrals_made": _rows(
            Referral.objects.filter(referrer=user), "status", "reward_cents", "created_at"
        ),
        "notifications": _rows(
            Notification.objects.filter(user=user), "kind", "title", "created_at", "read_at"
        ),
        "devices": _rows(DeviceToken.objects.filter(user=user), "platform", "created_at"),
    }  # fmt: skip
