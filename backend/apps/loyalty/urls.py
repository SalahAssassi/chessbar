from django.urls import path

from .views import BadgeCatalogView, PlayerBadgesView, PlayerCardView, ReferralView

app_name = "loyalty"

urlpatterns = [
    path("badges/", BadgeCatalogView.as_view(), name="badges"),
    path("players/<uuid:public_id>/badges/", PlayerBadgesView.as_view(), name="player-badges"),
    path("referral/", ReferralView.as_view(), name="referral"),
    path("card/", PlayerCardView.as_view(), name="card"),
]
