import logging

from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from . import gateway, services
from .models import Payment
from .serializers import (
    ConnectStatusSerializer,
    OnboardingResponseSerializer,
    PaymentSerializer,
)

logger = logging.getLogger(__name__)


class PaymentViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """Historique des paiements de l'utilisateur connecté."""

    serializer_class = PaymentSerializer
    permission_classes = [permissions.IsAuthenticated]
    filterset_fields = ["status", "sale_type"]

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Payment.objects.none()
        return Payment.objects.filter(user=self.request.user).select_related("tournament")


class StripeWebhookView(APIView):
    """Réception des événements Stripe : signature vérifiée, traitement unique."""

    authentication_classes: list = []
    permission_classes = [permissions.AllowAny]
    throttle_classes: list = []

    @extend_schema(exclude=True)
    def post(self, request):
        try:
            event = gateway.parse_webhook_event(
                request.body, request.headers.get("Stripe-Signature")
            )
        except gateway.WebhookConfigurationError:
            logger.error("Webhook Stripe reçu mais STRIPE_WEBHOOK_SECRET n'est pas configuré.")
            return Response(
                {"detail": "Webhook non configuré."}, status=status.HTTP_503_SERVICE_UNAVAILABLE
            )
        except gateway.WebhookSignatureError:
            return Response({"detail": "Signature invalide."}, status=status.HTTP_400_BAD_REQUEST)
        services.process_stripe_event(event)
        return Response({"detail": "ok"})


class ConnectOnboardingView(APIView):
    """Bar ou formateur : ouvre (ou reprend) l'onboarding Stripe Connect Express."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=None, responses={200: OnboardingResponseSerializer})
    def post(self, request):
        try:
            url = services.start_connect_onboarding(request.user)
        except services.PaymentError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response({"onboarding_url": url})

    @extend_schema(responses={200: ConnectStatusSerializer})
    def get(self, request):
        user = request.user
        return Response(
            {
                "has_account": bool(user.stripe_account_id),
                "payouts_enabled": user.can_receive_payouts,
            }
        )
