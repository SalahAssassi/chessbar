from django.contrib import admin, messages
from django.http import HttpResponse
from django.urls import path, reverse
from django.utils import timezone
from django.utils.html import format_html

from . import billing
from .models import BillingSettings, Venue, VenueInvoice, VenuePhoto


class VenuePhotoInline(admin.TabularInline):
    model = VenuePhoto
    extra = 1


@admin.register(Venue)
class VenueAdmin(admin.ModelAdmin):
    list_display = ("name", "city", "owner", "capacity", "status")
    list_filter = ("status", "city")
    search_fields = ("name", "city", "owner__email")
    prepopulated_fields = {"slug": ("name",)}
    inlines = [VenuePhotoInline]
    actions = ["approve"]

    @admin.action(description="Valider les bars sélectionnés")
    def approve(self, request, queryset):
        queryset.update(status=Venue.Status.ACTIVE)


@admin.register(BillingSettings)
class BillingSettingsAdmin(admin.ModelAdmin):
    list_display = ("__str__", "price_per_player_cents")

    def has_add_permission(self, request):
        return not BillingSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(VenueInvoice)
class VenueInvoiceAdmin(admin.ModelAdmin):
    list_display = ("number", "venue", "month", "players_count", "euros", "status", "pdf_link")
    list_filter = ("status", "month", "venue__city")
    search_fields = ("number", "venue__name")
    readonly_fields = [f.name for f in VenueInvoice._meta.fields]
    actions = ["mark_paid"]

    @admin.display(description="montant", ordering="amount_cents")
    def euros(self, obj):
        return billing.euros(obj.amount_cents)

    @admin.display(description="PDF")
    def pdf_link(self, obj):
        url = reverse("admin:venues_venueinvoice_pdf", args=[obj.pk])
        return format_html('<a href="{}">Télécharger</a>', url)

    def get_urls(self):
        extra = [
            path(
                "<int:pk>/pdf/",
                self.admin_site.admin_view(self.pdf_view),
                name="venues_venueinvoice_pdf",
            )
        ]
        return extra + super().get_urls()

    def pdf_view(self, request, pk):
        invoice = VenueInvoice.objects.select_related("venue").get(pk=pk)
        response = HttpResponse(billing.invoice_pdf(invoice), content_type="application/pdf")
        response["Content-Disposition"] = f'attachment; filename="{invoice.number}.pdf"'
        return response

    @admin.action(description="Marquer comme payées")
    def mark_paid(self, request, queryset):
        count = queryset.filter(status=VenueInvoice.Status.ISSUED).update(
            status=VenueInvoice.Status.PAID, paid_at=timezone.now()
        )
        messages.success(request, f"{count} facture(s) marquée(s) payée(s).")

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
