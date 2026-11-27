from rest_framework.routers import DefaultRouter

from .views import VenueViewSet

app_name = "venues"

router = DefaultRouter()
router.register("", VenueViewSet, basename="venue")

urlpatterns = router.urls
