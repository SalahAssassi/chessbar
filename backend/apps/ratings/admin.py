from django.contrib import admin, messages

from .models import PlayerRating, RatingChange, Season, TournamentWeather


@admin.register(Season)
class SeasonAdmin(admin.ModelAdmin):
    list_display = ("name", "starts_on", "ends_on")
    actions = ["crown_champions"]

    @admin.action(description="Clôturer : sacrer les champions de bar de la saison")
    def crown_champions(self, request, queryset):
        from apps.loyalty.services import crown_bar_champions

        total = sum(crown_bar_champions(season) for season in queryset)
        messages.success(request, f"{total} champion(s) de bar sacré(s).")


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


@admin.register(TournamentWeather)
class TournamentWeatherAdmin(admin.ModelAdmin):
    list_display = ("tournament", "category", "temperature_c", "fetched_at")
    list_filter = ("category",)
    readonly_fields = ("tournament", "weather_code", "category", "temperature_c", "fetched_at")

    def has_add_permission(self, request):
        return False
