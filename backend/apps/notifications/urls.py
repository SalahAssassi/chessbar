from django.urls import path
from rest_framework.routers import DefaultRouter

from .views import DeviceTokenView, NotificationViewSet, UnsubscribeView

app_name = "notifications"

router = DefaultRouter()
router.register("inbox", NotificationViewSet, basename="notification")

urlpatterns = [
    path("devices/", DeviceTokenView.as_view(), name="devices"),
    path("unsubscribe/", UnsubscribeView.as_view(), name="unsubscribe"),
    *router.urls,
]
