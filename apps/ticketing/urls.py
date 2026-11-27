from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import TicketPackViewSet, WalletView

app_name = "ticketing"

router = DefaultRouter()
router.register("packs", TicketPackViewSet, basename="pack")

urlpatterns = [
    path("wallet/", WalletView.as_view(), name="wallet"),
    *router.urls,
]
