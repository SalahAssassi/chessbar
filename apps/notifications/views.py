from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from . import services
from .models import DeviceToken, Notification
from .serializers import (
    DeviceTokenSerializer,
    NotificationSerializer,
    UnreadSerializer,
    UnsubscribeSerializer,
)


class NotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Boîte de réception de l'utilisateur connecté."""

    serializer_class = NotificationSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Notification.objects.none()
        return Notification.objects.filter(user=self.request.user)

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        self.get_queryset().filter(pk=pk, read_at__isnull=True).update(read_at=timezone.now())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(request=None, responses={204: None})
    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        self.get_queryset().filter(read_at__isnull=True).update(read_at=timezone.now())
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(responses={200: UnreadSerializer})
    @action(detail=False, methods=["get"])
    def unread(self, request):
        return Response({"unread": self.get_queryset().filter(read_at__isnull=True).count()})


class DeviceTokenView(APIView):
    """Enregistre (POST) ou oublie (DELETE) le jeton push de l'appareil."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=DeviceTokenSerializer, responses={201: DeviceTokenSerializer})
    def post(self, request):
        serializer = DeviceTokenSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Un jeton appartient à un seul appareil : il suit le dernier compte connecté
        DeviceToken.objects.update_or_create(
            token=serializer.validated_data["token"],
            defaults={"user": request.user, "platform": serializer.validated_data["platform"]},
        )
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @extend_schema(request=DeviceTokenSerializer, responses={204: None})
    def delete(self, request):
        DeviceToken.objects.filter(user=request.user, token=request.data.get("token", "")).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class UnsubscribeView(APIView):
    """Lien de désinscription des actualités (signé, sans connexion)."""

    authentication_classes: list = []
    permission_classes = [permissions.AllowAny]

    @extend_schema(request=UnsubscribeSerializer, responses={200: None})
    def post(self, request):
        serializer = UnsubscribeSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        if not services.unsubscribe(serializer.validated_data["token"]):
            return Response(
                {"detail": "Lien de désinscription invalide."}, status=status.HTTP_400_BAD_REQUEST
            )
        return Response({"detail": "Tu ne recevras plus nos actualités."})
