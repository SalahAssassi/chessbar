from django.contrib import admin

from .models import Venue, VenuePhoto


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
