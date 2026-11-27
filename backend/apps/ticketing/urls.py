from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import (
    RenewalView,
    SubscriptionPlanViewSet,
    SubscriptionView,
    TicketPackViewSet,
    WalletView,
)

app_name = "ticketing"

router = DefaultRouter()
router.register("packs", TicketPackViewSet, basename="pack")
router.register("plans", SubscriptionPlanViewSet, basename="plan")

urlpatterns = [
    path("wallet/", WalletView.as_view(), name="wallet"),
    path("subscription/", SubscriptionView.as_view(), name="subscription"),
    path("subscription/renewal/", RenewalView.as_view(), name="subscription-renewal"),
    *router.urls,
]
