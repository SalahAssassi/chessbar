from django.contrib import admin
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import User


@admin.register(User)
class UserAdmin(BaseUserAdmin):
    list_display = ("email", "first_name", "last_name", "role", "city", "is_active")
    list_filter = ("role", "is_active", "city")
    search_fields = ("email", "first_name", "last_name")
    ordering = ("email",)
    fieldsets = (
        *BaseUserAdmin.fieldsets,
        ("Plateforme", {"fields": ("role", "city", "phone", "avatar")}),
        (
            "Stripe",
            {"fields": ("stripe_customer_id", "stripe_account_id", "stripe_payouts_enabled")},
        ),
        ("RGPD", {"fields": ("accepted_terms_at", "marketing_opt_in", "deleted_at")}),
    )
