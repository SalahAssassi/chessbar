from django import forms
from django.contrib import admin, messages
from django.shortcuts import render

from . import services, subscriptions
from .models import Subscription, SubscriptionPlan, TicketMovement, TicketPack, TicketWallet


@admin.register(TicketPack)
class TicketPackAdmin(admin.ModelAdmin):
    list_display = ("name", "tickets", "euros", "is_active", "position")
    list_editable = ("is_active", "position")

    @admin.display(description="prix", ordering="price_cents")
    def euros(self, obj):
        return f"{obj.price_cents / 100:.2f} €"

    def has_delete_permission(self, request, obj=None):
        # Un pack déjà vendu reste lié à ses paiements : on le retire de la vente à la place
        return False


class MovementInline(admin.TabularInline):
    model = TicketMovement
    extra = 0
    can_delete = False
    fields = ("created_at", "delta", "reason", "registration", "payment", "note")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False


class GrantForm(forms.Form):
    count = forms.IntegerField(label="Tickets à offrir", min_value=1, max_value=100)
    note = forms.CharField(label="Motif", max_length=255, required=False)


@admin.register(TicketWallet)
class TicketWalletAdmin(admin.ModelAdmin):
    list_display = ("user", "balance", "purchased_total", "updated_at")
    search_fields = ("user__email", "user__last_name")
    readonly_fields = ("user", "balance", "purchased_total", "updated_at")
    inlines = [MovementInline]
    actions = ["grant"]

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    @admin.action(description="Offrir des tickets aux joueurs sélectionnés")
    def grant(self, request, queryset):
        if "apply" in request.POST:
            form = GrantForm(request.POST)
            if form.is_valid():
                for wallet in queryset.select_related("user"):
                    services.grant_tickets(
                        wallet.user, form.cleaned_data["count"], form.cleaned_data["note"]
                    )
                messages.success(request, f"Tickets offerts à {queryset.count()} joueur(s).")
                return None
        else:
            form = GrantForm()
        return render(
            request,
            "admin/ticketing/grant.html",
            {"form": form, "wallets": queryset, "title": "Offrir des tickets"},
        )


@admin.register(SubscriptionPlan)
class SubscriptionPlanAdmin(admin.ModelAdmin):
    list_display = ("name", "months", "price_cents", "tournaments_per_month", "is_active")
    list_editable = ("is_active",)

    def has_delete_permission(self, request, obj=None):
        return False


class GiftSubscriptionForm(forms.ModelForm):
    """Ajout depuis l'admin = abonnement offert (sans paiement)."""

    months = forms.IntegerField(
        label="Mois offerts",
        min_value=1,
        max_value=12,
        initial=1,
        help_text="Jusqu'à la fin du mois en cours + (mois − 1).",
    )

    class Meta:
        model = Subscription
        fields = ["user", "plan", "note"]


@admin.register(Subscription)
class SubscriptionAdmin(admin.ModelAdmin):
    list_display = (
        "user",
        "plan",
        "status",
        "current_period_end",
        "cancel_at_period_end",
        "is_gift",
    )
    list_filter = ("status", "plan", "is_gift", "cancel_at_period_end")
    search_fields = ("user__email", "stripe_subscription_id")
    autocomplete_fields = ["user"]

    def get_form(self, request, obj=None, change=False, **kwargs):
        if obj is None:
            kwargs["form"] = GiftSubscriptionForm
        return super().get_form(request, obj, change=change, **kwargs)

    def get_readonly_fields(self, request, obj=None):
        if obj is None:
            return ()
        return [f.name for f in self.model._meta.fields]

    def save_model(self, request, obj, form, change):
        if change:
            return
        gift = subscriptions.gift_subscription(
            form.cleaned_data["user"],
            form.cleaned_data["plan"],
            form.cleaned_data["months"],
            form.cleaned_data.get("note", ""),
        )
        obj.pk = gift.pk

    def has_delete_permission(self, request, obj=None):
        return False
