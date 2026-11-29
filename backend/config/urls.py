from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.accounts.admin_views import dashboard_view, otp_view
from apps.accounts.views import ThrottledTokenObtainView, ThrottledTokenRefreshView
from apps.venues.widget import venue_calendar

api_v1 = [
    path("auth/token/", ThrottledTokenObtainView.as_view(), name="token_obtain"),
    path("auth/token/refresh/", ThrottledTokenRefreshView.as_view(), name="token_refresh"),
    path("accounts/", include("apps.accounts.urls")),
    path("venues/", include("apps.venues.urls")),
    path("tournaments/", include("apps.tournaments.urls")),
    path("ticketing/", include("apps.ticketing.urls")),
    path("academy/", include("apps.academy.urls")),
    path("payments/", include("apps.payments.urls")),
    path("ratings/", include("apps.ratings.urls")),
    path("loyalty/", include("apps.loyalty.urls")),
    path("notifications/", include("apps.notifications.urls")),
    path("championships/", include("apps.championships.urls")),
]

urlpatterns = [
    path("admin/2fa/", otp_view, name="admin-2fa"),
    path("admin/dashboard/", dashboard_view, name="admin-dashboard"),
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_v1)),
    path("widget/bars/<slug:slug>/", venue_calendar, name="venue-widget"),
    path("api/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
]
