from django.contrib import admin

from .models import PlayerRating, RatingChange, Season


@admin.register(Season)
class SeasonAdmin(admin.ModelAdmin):
    list_display = ("name", "starts_on", "ends_on")


@admin.register(PlayerRating)
class PlayerRatingAdmin(admin.ModelAdmin):
    list_display = ("user", "rating", "peak_rating", "games_played", "updated_at")
    search_fields = ("user__email", "user__last_name")
    readonly_fields = ("user", "rating", "peak_rating", "games_played", "updated_at")

    def has_add_permission(self, request):
        return False


@admin.register(RatingChange)
class RatingChangeAdmin(admin.ModelAdmin):
    list_display = ("user", "opponent", "score", "rating_before", "rating_after", "played_at")
    list_filter = ("season", "venue__city")
    search_fields = ("user__email",)

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
