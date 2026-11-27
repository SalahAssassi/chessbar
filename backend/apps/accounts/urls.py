from django.urls import path

from .views import (
    DataExportView,
    MeView,
    OrganizerApplicationView,
    PasswordChangeView,
    PlatformStatsView,
    RegisterView,
)

app_name = "accounts"

urlpatterns = [
    path("register/", RegisterView.as_view(), name="register"),
    path("me/", MeView.as_view(), name="me"),
    path("me/password/", PasswordChangeView.as_view(), name="password-change"),
    path("me/export/", DataExportView.as_view(), name="data-export"),
    path(
        "organizer-application/",
        OrganizerApplicationView.as_view(),
        name="organizer-application",
    ),
    path("admin/stats/", PlatformStatsView.as_view(), name="platform-stats"),
]
