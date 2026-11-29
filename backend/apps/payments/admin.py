from django.contrib import admin, messages

from .models import Payment, RevenueSplitRule, SaleType, StripeEvent, Transfer
from .services import RefundError, compute_split, refund_payment, retry_transfers


@admin.register(RevenueSplitRule)
class RevenueSplitRuleAdmin(admin.ModelAdmin):
    list_display = (
        "sale_type",
        "coach_percent",
        "venue_percent",
        "platform_percent",
        "example_20_eur",
        "updated_at",
    )
    readonly_fields = ("example_20_eur", "updated_at")
    fields = (
        "sale_type",
        "coach_percent",
        "venue_percent",
        "platform_percent",
        "example_20_eur",
        "updated_at",
    )

    @admin.display(description="Exemple sur 20 €")
    def example_20_eur(self, obj):
        if not obj or not obj.pk:
            return "—"
        s = compute_split(2000, obj.sale_type)
        parts = []
        if obj.sale_type == SaleType.COURSE:
            parts.append(f"formateur {s.coach / 100:.2f} €")
        parts += [f"bar {s.venue / 100:.2f} €", f"plateforme {s.platform / 100:.2f} €"]
        return " · ".join(parts)

    def get_readonly_fields(self, request, obj=None):
        # Le type de vente ne change pas une fois la règle créée
        return self.readonly_fields + (("sale_type",) if obj else ())

    def has_delete_permission(self, request, obj=None):
        # Sans règle, aucun paiement ne peut être réparti : on interdit la suppression
        return False


class ReadOnlyAdmin(admin.ModelAdmin):
    """Les écritures viennent de Stripe : l'admin consulte, il ne modifie pas à la main."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


class TransferInline(admin.TabularInline):
    model = Transfer
    extra = 0
    can_delete = False
    fields = (
        "beneficiary",
        "recipient",
        "registration",
        "amount_cents",
        "status",
        "stripe_transfer_id",
        "sent_at",
    )
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Payment)
class PaymentAdmin(ReadOnlyAdmin):
    list_display = ("id", "user", "sale_type", "tournament", "euros", "status", "created_at")
    list_filter = ("status", "disputed", "sale_type", "created_at")
    search_fields = ("user__email", "stripe_checkout_session_id", "stripe_payment_intent_id")
    date_hierarchy = "created_at"
    inlines = [TransferInline]
    actions = ["refund"]

    @admin.action(description="Rembourser les paiements sélectionnés")
    def refund(self, request, queryset):
        from apps.accounts.audit import audit
        from apps.accounts.models import AuditLog

        done = 0
        for payment in queryset:
            try:
                refund_payment(payment)
            except RefundError as exc:
                messages.error(request, f"Paiement #{payment.pk} : {exc}")
                continue
            audit(
                AuditLog.Action.REFUND,
                actor=request.user,
                target=f"Paiement #{payment.pk}",
                request=request,
                amount_cents=payment.amount_cents,
            )
            done += 1
        if done:
            messages.success(request, f"{done} paiement(s) remboursé(s).")

    def has_change_permission(self, request, obj=None):
        # nécessaire pour proposer l'action ; les champs restent en lecture seule
        return request.user.is_superuser

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in self.model._meta.fields]

    @admin.display(description="montant", ordering="amount_cents")
    def euros(self, obj):
        return f"{obj.amount_cents / 100:.2f} €"


@admin.register(Transfer)
class TransferAdmin(ReadOnlyAdmin):
    list_display = (
        "id",
        "payment",
        "registration",
        "beneficiary",
        "recipient",
        "amount_cents",
        "status",
    )
    list_filter = ("status", "beneficiary")
    search_fields = ("recipient__email", "stripe_transfer_id")
    actions = ["retry"]

    @admin.action(description="Relancer les reversements sélectionnés")
    def retry(self, request, queryset):
        sent = retry_transfers(queryset)
        messages.info(request, f"{sent} reversement(s) envoyé(s).")

    def has_change_permission(self, request, obj=None):
        # nécessaire pour que l'action soit proposée ; les champs restent en lecture seule
        return request.user.is_superuser

    def get_readonly_fields(self, request, obj=None):
        return [f.name for f in self.model._meta.fields]


@admin.register(StripeEvent)
class StripeEventAdmin(ReadOnlyAdmin):
    list_display = ("event_id", "type", "received_at")
    list_filter = ("type",)
    search_fields = ("event_id",)
