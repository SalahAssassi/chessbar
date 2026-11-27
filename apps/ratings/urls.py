from django.urls import path

from .views import LeaderboardView, PlayerStatsView, SeasonListView

app_name = "ratings"

urlpatterns = [
    path("seasons/", SeasonListView.as_view(), name="seasons"),
    path("leaderboard/", LeaderboardView.as_view(), name="leaderboard"),
    path("players/<uuid:public_id>/", PlayerStatsView.as_view(), name="player"),
]
