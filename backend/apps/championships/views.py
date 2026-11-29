from django.db.models import Count, Prefetch
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, viewsets
from rest_framework.decorators import action

from apps.tournaments.models import Tournament

from .models import Qualification, SeasonFinal
from .serializers import (
    MyQualificationSerializer,
    SeasonFinalDetailSerializer,
    SeasonFinalSerializer,
)


class SeasonFinalViewSet(viewsets.ReadOnlyModelViewSet):
    """Phases finales de saison (championnats de ville, Tournoi des Légendes) et qualifiés."""

    permission_classes = [permissions.AllowAny]
    filterset_fields = {"season": ["exact"], "kind": ["exact"], "city": ["iexact"]}

    def get_queryset(self):
        qs = (
            SeasonFinal.objects.exclude(tournament__status=Tournament.Status.CANCELLED)
            .select_related("season", "tournament__venue", "winner")
            .annotate(qualifiers_count=Count("qualifications"))
            .order_by("-season__starts_on", "kind", "city", "pk")
        )
        if self.action == "retrieve":
            qs = qs.prefetch_related(
                Prefetch(
                    "qualifications",
                    queryset=Qualification.objects.select_related("player", "venue"),
                )
            )
        return qs

    def get_serializer_class(self):
        return SeasonFinalDetailSerializer if self.action == "retrieve" else SeasonFinalSerializer

    @extend_schema(
        parameters=[OpenApiParameter("tournament", str, description="Slug du tournoi")],
        responses={200: MyQualificationSerializer(many=True)},
    )
    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated],
        filterset_fields=[],
    )
    def mine(self, request):
        """Mes qualifications (filtrables par tournoi), les plus récentes d'abord."""
        qs = (
            Qualification.objects.filter(player=request.user)
            .exclude(final__tournament__status=Tournament.Status.CANCELLED)
            .select_related("final__season", "final__tournament__venue", "final__winner")
            .annotate(qualifiers_count=Count("final__qualifications"))
            .order_by("-final__tournament__starts_at")
        )
        slug = request.query_params.get("tournament")
        if slug:
            qs = qs.filter(final__tournament__slug=slug)
        page = self.paginate_queryset(qs)
        for qualification in page:
            qualification.final.qualifiers_count = qualification.qualifiers_count
        return self.get_paginated_response(MyQualificationSerializer(page, many=True).data)
