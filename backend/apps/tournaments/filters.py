"""Filtres du calendrier public des tournois."""

from django_filters import rest_framework as filters

from .models import Tournament, upcoming_q


class TournamentFilter(filters.FilterSet):
    upcoming = filters.BooleanFilter(
        method="filter_upcoming",
        label="À venir : publiés et pas encore commencés, ou en cours (triés par date)",
    )

    class Meta:
        model = Tournament
        fields = {
            "venue__city": ["exact", "iexact"],
            "venue__slug": ["exact"],
            "status": ["exact", "in"],
            "venue_approved": ["exact"],
            "starts_at": ["gte", "lte"],
        }

    def filter_upcoming(self, queryset, name, value):
        return queryset.filter(upcoming_q()) if value else queryset.exclude(upcoming_q())
