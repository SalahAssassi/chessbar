from drf_spectacular.utils import extend_schema
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.payments import services as payments
from apps.payments.serializers import CheckoutResponseSerializer

from . import services
from .models import TicketMovement, TicketPack, TicketWallet
from .serializers import TicketPackSerializer, WalletSerializer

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
