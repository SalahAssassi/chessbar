from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import ConnectOnboardingView, PaymentViewSet, StripeWebhookView

app_name = "payments"

router = DefaultRouter()
router.register("history", PaymentViewSet, basename="payment")

urlpatterns = [
    path("webhook/", StripeWebhookView.as_view(), name="webhook"),
    path("connect/", ConnectOnboardingView.as_view(), name="connect"),
    *router.urls,
]
