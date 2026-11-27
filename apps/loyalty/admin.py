from django.contrib import admin, messages
from django.db.models import Count, Q

from . import services
from .models import Badge, LoyaltySettings, Referral, ReferralCode, UserBadge


@admin.register(LoyaltySettings)
class LoyaltySettingsAdmin(admin.ModelAdmin):
    list_display = ("__str__", "referral_reward_cents")

    def has_add_permission(self, request):
        return not LoyaltySettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ReferralCode)
class ReferralCodeAdmin(admin.ModelAdmin):
    """Tableau de bord du parrainage : performances par parrain."""

    list_display = ("code", "user", "referrals", "rewarded")
    search_fields = ("code", "user__email")
    readonly_fields = ("user", "code", "created_at")

    def get_queryset(self, request):
        return (
            super()
            .get_queryset(request)
            .select_related("user")
            .annotate(
                n_referrals=Count("user__referrals_made"),
                n_rewarded=Count(
                    "user__referrals_made",
                    filter=Q(user__referrals_made__status=Referral.Status.REWARDED),
                ),
            )
        )

    @admin.display(description="filleuls", ordering="n_referrals")
    def referrals(self, obj):
        return obj.n_referrals

    @admin.display(description="récompensés", ordering="n_rewarded")
    def rewarded(self, obj):
        return obj.n_rewarded

    def has_add_permission(self, request):
        return False


@admin.register(Referral)
class ReferralAdmin(admin.ModelAdmin):
    list_display = ("referrer", "referee", "status", "reward_cents", "created_at", "rewarded_at")
    list_filter = ("status",)
    search_fields = ("referrer__email", "referee__email")
    readonly_fields = [f.name for f in Referral._meta.fields]
    actions = ["retry"]

    @admin.action(description="Relancer l'attribution des réductions en échec")
    def retry(self, request, queryset):
        done = sum(
            services.reward_referral(r.pk).status == Referral.Status.REWARDED
            for r in queryset.filter(status=Referral.Status.FAILED)
        )
        messages.info(request, f"{done} réduction(s) attribuée(s).")

    def has_add_permission(self, request):
        return False


@admin.register(Badge)
class BadgeAdmin(admin.ModelAdmin):
    list_display = ("name", "code", "icon", "position")
    readonly_fields = ("code",)

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(UserBadge)
class UserBadgeAdmin(admin.ModelAdmin):
    """Ajout manuel possible (ex. « Joueur légendaire » après le Tournoi des Légendes)."""

    list_display = ("user", "badge", "venue", "season", "awarded_at")
    list_filter = ("badge", "season")
    search_fields = ("user__email",)
    autocomplete_fields = ["user"]
