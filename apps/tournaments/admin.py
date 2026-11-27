from django.contrib import admin, messages

from . import services
from .models import Game, Registration, Round, Tournament


class RegistrationInline(admin.TabularInline):
    model = Registration
    extra = 0
    autocomplete_fields = ["player"]


@admin.register(Tournament)
class TournamentAdmin(admin.ModelAdmin):
    list_display = (
        "title",
        "venue",
        "starts_at",
        "format",
        "max_players",
        "spots_left",
        "ticket_price_cents",
        "status",
    )
    list_filter = ("status", "format", "venue__city", "venue")
    search_fields = ("title", "venue__name", "venue__city")
    date_hierarchy = "starts_at"
    prepopulated_fields = {"slug": ("title",)}
    autocomplete_fields = ["venue", "organizer"]
    inlines = [RegistrationInline]
    actions = ["publish", "start", "next_round"]

    @admin.action(description="Publier (ouvrir les inscriptions)")
    def publish(self, request, queryset):
        n = queryset.filter(status=Tournament.Status.DRAFT).update(
            status=Tournament.Status.PUBLISHED
        )
        self.message_user(request, f"{n} tournoi(s) publié(s).")

    @admin.action(description="Lancer le tournoi (générer les appariements)")
    def start(self, request, queryset):
        self._apply(request, queryset, services.start_tournament, "lancé")

    @admin.action(description="Générer la ronde suivante (suisse)")
    def next_round(self, request, queryset):
        self._apply(request, queryset, services.next_swiss_round, "ronde générée")

    def _apply(self, request, queryset, fn, label):
        for t in queryset:
            try:
                fn(t)
                self.message_user(request, f"{t.title} : {label}.")
            except services.TournamentError as exc:
                self.message_user(request, f"{t.title} : {exc}", level=messages.ERROR)


class GameInline(admin.TabularInline):
    model = Game
    extra = 0
    fields = ("board", "white", "black", "result")
    readonly_fields = ("board", "white", "black")
    can_delete = False


@admin.register(Round)
class RoundAdmin(admin.ModelAdmin):
    list_display = ("tournament", "number", "is_complete")
    list_filter = ("tournament",)
    inlines = [GameInline]


@admin.register(Registration)
class RegistrationAdmin(admin.ModelAdmin):
    list_display = ("player", "tournament", "status", "created_at")
    list_filter = ("status", "tournament")
    search_fields = ("player__email", "tournament__title")
