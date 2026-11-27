from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

api_v1 = [
    path("auth/token/", TokenObtainPairView.as_view(), name="token_obtain"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="token_refresh"),
    path("accounts/", include("apps.accounts.urls")),
    path("venues/", include("apps.venues.urls")),
    path("tournaments/", include("apps.tournaments.urls")),
    path("ticketing/", include("apps.ticketing.urls")),
    path("academy/", include("apps.academy.urls")),
    path("payments/", include("apps.payments.urls")),
    path("ratings/", include("apps.ratings.urls")),
    path("loyalty/", include("apps.loyalty.urls")),
    path("notifications/", include("apps.notifications.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_v1)),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
