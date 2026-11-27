from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User

from . import services
from .models import Season
from .serializers import LeaderboardRowSerializer, PlayerStatsSerializer, SeasonSerializer


class SeasonListView(generics.ListAPIView):
    serializer_class = SeasonSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None
    queryset = Season.objects.all()


@extend_schema(
    parameters=[
        OpenApiParameter("season", str, description="Identifiant de saison ou « current »"),
        OpenApiParameter("city", str, description="Ville des bars où le joueur a joué"),
        OpenApiParameter("venue", str, description="Slug du bar"),
    ]
)
class LeaderboardView(generics.ListAPIView):
    """Classement Elo : général, ou limité à une saison / une ville / un bar."""

    serializer_class = LeaderboardRowSerializer
    permission_classes = [permissions.AllowAny]

    def get_queryset(self):
        params = self.request.query_params
        season = None
        if params.get("season") == "current":
            season = services.season_for(timezone.localdate())
        elif params.get("season"):
            season = get_object_or_404(Season, pk=params["season"])
        return services.leaderboard(
            season=season, city=params.get("city", ""), venue_slug=params.get("venue", "")
        )

    def list(self, request, *args, **kwargs):
        page = self.paginate_queryset(self.get_queryset())
        offset = self.paginator.page.start_index() - 1 if page is not None else 0
        rows = page if page is not None else list(self.get_queryset())
        for i, row in enumerate(rows, start=offset + 1):
            row.rank = i
        data = self.get_serializer(rows, many=True).data
        return self.get_paginated_response(data) if page is not None else Response(data)


class PlayerStatsView(APIView):
    """Profil public d'un joueur (QR code de la carte) : Elo, résultats, adversaires."""

    permission_classes = [permissions.AllowAny]

    @extend_schema(responses={200: PlayerStatsSerializer})
    def get(self, request, public_id):
        user = get_object_or_404(User, public_id=public_id, is_active=True)
        return Response(PlayerStatsSerializer(services.player_stats(user)).data)
