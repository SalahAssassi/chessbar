from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin

from .models import AdminOTPDevice, AuditLog, OrganizerApplication, User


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


@admin.register(AuditLog)
class AuditLogAdmin(admin.ModelAdmin):
    list_display = ("created_at", "action", "actor_label", "target", "ip_address")
    list_filter = ("action",)
    search_fields = ("actor_label", "target")
    date_hierarchy = "created_at"

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(AdminOTPDevice)
class AdminOTPDeviceAdmin(admin.ModelAdmin):
    """Supprimer = réinitialiser la 2FA (téléphone perdu) : à reconfigurer au prochain accès."""

    list_display = ("user", "confirmed_at", "created_at")
    fields = ("user", "confirmed_at", "created_at")
    readonly_fields = fields

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return request.user.is_superuser


@admin.register(OrganizerApplication)
class OrganizerApplicationAdmin(admin.ModelAdmin):
    list_display = ("user", "kind", "legal_status", "city", "siret", "status", "created_at")
    list_filter = ("status", "kind", "legal_status")
    search_fields = ("user__email", "company_name", "siret", "city")
    readonly_fields = [f.name for f in OrganizerApplication._meta.fields]
    actions = ["approve", "reject"]

    def _review(self, request, queryset, approved: bool):
        from .audit import audit
        from .services import review_application

        for application in queryset.filter(status=OrganizerApplication.Status.PENDING):
            review_application(application, approved=approved, reviewer=request.user)
            audit(
                AuditLog.Action.APPLICATION_REVIEWED,
                actor=request.user,
                target=str(application.user),
                request=request,
                approved=approved,
            )
        messages.success(request, "Candidatures traitées.")

    @admin.action(description="Accepter (le candidat devient organisateur)")
    def approve(self, request, queryset):
        self._review(request, queryset, True)

    @admin.action(description="Refuser")
    def reject(self, request, queryset):
        self._review(request, queryset, False)

    def has_add_permission(self, request):
        return False
