from django.conf import settings
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.models import User
from apps.ratings.models import DEFAULT_RATING, PlayerRating

from . import services
from .models import Badge
from .serializers import (
    BadgeSerializer,
    PlayerCardSerializer,
    ReferralSummarySerializer,
    UserBadgeSerializer,
)


class BadgeCatalogView(generics.ListAPIView):
    """Tous les badges qu'un joueur peut obtenir."""

    serializer_class = BadgeSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None
    queryset = Badge.objects.all()


class PlayerBadgesView(generics.ListAPIView):
    """Badges publics d'un joueur (profil public)."""

    serializer_class = UserBadgeSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return services.player_badges(None).none()
        user = get_object_or_404(User, public_id=self.kwargs["public_id"], is_active=True)
        return services.player_badges(user)


class ReferralView(APIView):
    """Code et lien de parrainage du joueur connecté, et suivi de ses filleuls."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: ReferralSummarySerializer})
    def get(self, request):
        return Response(ReferralSummarySerializer(services.referral_summary(request.user)).data)


class PlayerCardView(APIView):
    """Carte joueur virtuelle : le QR code pointe vers le profil public."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: PlayerCardSerializer})
    def get(self, request):
        user = request.user
        rating = PlayerRating.objects.filter(user=user).values_list("rating", flat=True).first()
        data = {
            "public_id": user.public_id,
            "name": user.public_name,
            "rating": rating or DEFAULT_RATING,
            "profile_url": f"{settings.FRONTEND_URL.rstrip('/')}/joueurs/{user.public_id}",
            "badges": services.player_badges(user),
        }
        return Response(PlayerCardSerializer(data).data)
