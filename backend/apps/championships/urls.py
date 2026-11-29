from rest_framework.routers import DefaultRouter

from .views import SeasonFinalViewSet

app_name = "championships"

router = DefaultRouter()
router.register("finals", SeasonFinalViewSet, basename="final")

urlpatterns = router.urls
