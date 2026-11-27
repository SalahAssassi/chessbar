from django.contrib import admin

from .models import RevenueSplitRule, SaleType
from .services import compute_split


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
