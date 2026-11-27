from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.payments import services as payments
from apps.payments.serializers import CheckoutResponseSerializer

from . import services, subscriptions
from .models import SubscriptionPlan, TicketMovement, TicketPack, TicketWallet
from .serializers import (
    RenewalSerializer,
    SubscriptionCheckoutSerializer,
    SubscriptionPlanSerializer,
    SubscriptionSerializer,
    SubscriptionStatusSerializer,
    TicketPackSerializer,
    WalletSerializer,
)

RECENT_MOVEMENTS = 20


class TicketPackViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Packs de tickets en vente (public). Achat : POST /packs/{id}/checkout/."""

    serializer_class = TicketPackSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None
    queryset = TicketPack.objects.filter(is_active=True)

    @extend_schema(request=None, responses={201: CheckoutResponseSerializer})
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def checkout(self, request, pk=None):
        try:
            start = services.start_pack_checkout(self.get_object(), request.user)
        except services.TicketError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        except payments.PaymentError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response(
            {"payment_id": start.payment.pk, "checkout_url": start.checkout_url},
            status=status.HTTP_201_CREATED,
        )


class WalletView(APIView):
    """Solde de tickets du joueur connecté, fidélité et derniers mouvements."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: WalletSerializer})
    def get(self, request):
        wallet, _ = TicketWallet.objects.get_or_create(user=request.user)
        movements = TicketMovement.objects.filter(wallet=wallet).select_related(
            "registration__tournament"
        )[:RECENT_MOVEMENTS]
        data = {
            "balance": wallet.balance,
            "purchased_total": wallet.purchased_total,
            "tickets_until_free": services.tickets_until_free(wallet),
            "movements": movements,
        }
        return Response(WalletSerializer(data).data)


class SubscriptionPlanViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """Formules d'abonnement en vente (public). Souscription : POST /plans/{id}/checkout/."""

    serializer_class = SubscriptionPlanSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None
    queryset = SubscriptionPlan.objects.filter(is_active=True)

    @extend_schema(request=None, responses={201: SubscriptionCheckoutSerializer})
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def checkout(self, request, pk=None):
        try:
            url = subscriptions.start_subscription_checkout(self.get_object(), request.user)
        except (subscriptions.SubscriptionError, payments.PaymentError) as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response({"checkout_url": url}, status=status.HTTP_201_CREATED)


class SubscriptionView(APIView):
    """Abonnement en cours du joueur et tournois inclus restants ce mois-ci."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: SubscriptionStatusSerializer})
    def get(self, request):
        subscription = subscriptions.current_subscription(request.user)
        used = subscriptions.used_this_month(request.user, timezone.now())
        quota = subscription.plan.tournaments_per_month if subscription else 0
        data = {
            "subscription": subscription,
            "used_this_month": used,
            "remaining_this_month": max(quota - used, 0),
        }
        return Response(SubscriptionStatusSerializer(data).data)


class RenewalView(APIView):
    """Résilier en fin de période (`renew: false`) ou reprendre le renouvellement."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(request=RenewalSerializer, responses={200: SubscriptionSerializer})
    def post(self, request):
        serializer = RenewalSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            subscription = subscriptions.set_auto_renew(
                request.user, serializer.validated_data["renew"]
            )
        except (subscriptions.SubscriptionError, payments.PaymentError) as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response(SubscriptionSerializer(subscription).data)
