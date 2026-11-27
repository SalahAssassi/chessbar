"""Logique métier des bars : carte publique."""

from datetime import datetime

from django.db.models import Count, Q
from django.utils import timezone

from apps.tournaments.models import Tournament

from .models import Venue


def map_venues(
    *, city: str = "", date_from: datetime | None = None, date_to: datetime | None = None
):
    """Bars actifs géolocalisés, avec le nombre de tournois ouverts à venir.

    Avec un filtre de dates, seuls les bars ayant un tournoi dans la période sont gardés.
    """
    start = max(date_from or timezone.now(), timezone.now())
    window = Q(tournaments__status=Tournament.Status.PUBLISHED, tournaments__starts_at__gte=start)
    if date_to:
        window &= Q(tournaments__starts_at__lte=date_to)
    qs = (
        Venue.objects.filter(
            status=Venue.Status.ACTIVE, latitude__isnull=False, longitude__isnull=False
        )
        .annotate(upcoming_tournaments=Count("tournaments", filter=window))
        .order_by("name")
    )
    if city:
        qs = qs.filter(city__iexact=city.strip())
    if date_from or date_to:
        qs = qs.filter(upcoming_tournaments__gt=0)
    return qs
