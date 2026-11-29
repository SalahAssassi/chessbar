"""Filtres de la liste publique des bars."""

from datetime import datetime, time

from django.db.models import Exists, OuterRef
from django.utils import timezone
from django_filters import rest_framework as filters
from rest_framework.exceptions import ValidationError

from apps.tournaments.models import Tournament

from .models import Venue

PERIOD = "has_tournament_between"


class VenueFilter(filters.FilterSet):
    """`has_tournament_between_from` / `_to` (AAAA-MM-JJ, bornes incluses) : bars ayant un
    tournoi publié ou en cours dans la période. Une seule borne suffit."""

    city = filters.CharFilter(field_name="city", lookup_expr="iexact")
    has_tournament_between_from = filters.DateFilter(
        method="keep", label="Tournoi publié ou en cours à partir du (inclus)"
    )
    has_tournament_between_to = filters.DateFilter(
        method="keep", label="Tournoi publié ou en cours jusqu'au (inclus)"
    )

    class Meta:
        model = Venue
        fields = ["city"]

    def keep(self, queryset, name, value):
        # Les deux bornes sont appliquées ensemble dans filter_queryset
        return queryset

    def filter_queryset(self, queryset):
        queryset = super().filter_queryset(queryset)
        start = self.form.cleaned_data.get(f"{PERIOD}_from")
        stop = self.form.cleaned_data.get(f"{PERIOD}_to")
        if not start and not stop:
            return queryset
        if start and stop and stop < start:
            raise ValidationError({PERIOD: ["La date de fin précède la date de début."]})
        tournaments = Tournament.objects.filter(
            venue=OuterRef("pk"),
            status__in=[Tournament.Status.PUBLISHED, Tournament.Status.ONGOING],
        )
        if start:
            tournaments = tournaments.filter(
                starts_at__gte=timezone.make_aware(datetime.combine(start, time.min))
            )
        if stop:
            tournaments = tournaments.filter(
                starts_at__lte=timezone.make_aware(datetime.combine(stop, time.max))
            )
        return queryset.filter(Exists(tournaments))
