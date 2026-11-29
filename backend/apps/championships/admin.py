from django import forms
from django.contrib import admin
from django.contrib.admin.widgets import AdminSplitDateTime

from apps.venues.models import Venue

from . import services
from .models import Qualification, SeasonFinal


class OpenFinalForm(forms.ModelForm):
    """Création d'une phase finale : l'admin choisit le bar, la date et le prix."""

    venue = forms.ModelChoiceField(
        label="bar", queryset=Venue.objects.filter(status=Venue.Status.ACTIVE)
    )
    starts_at = forms.SplitDateTimeField(label="début", widget=AdminSplitDateTime)
    ticket_price_cents = forms.IntegerField(
        label="prix du ticket (centimes)", min_value=0, initial=500, help_text="500 = 5,00 €"
    )
    time_control = forms.CharField(label="cadence", max_length=20, initial="5+3")

    class Meta:
        model = SeasonFinal
        fields = ["kind", "season", "city"]
        help_texts = {"city": "Uniquement pour un championnat de ville."}

    def clean(self):
        data = super().clean()
        if self.errors:
            return data
        kind = data["kind"]
        city = data.get("city", "").strip() if kind == SeasonFinal.Kind.CITY_CHAMPIONSHIP else ""
        data["city"] = city
        try:
            services.check_final(
                kind=kind,
                season=data["season"],
                city=city,
                venue=data["venue"],
                starts_at=data["starts_at"],
            )
        except services.ChampionshipError as exc:
            raise forms.ValidationError(str(exc)) from exc
        return data


class QualificationInline(admin.TabularInline):
    model = Qualification
    extra = 0
    fields = ("player", "reason", "rank", "rating", "venue", "free_entry")
    readonly_fields = fields
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(SeasonFinal)
class SeasonFinalAdmin(admin.ModelAdmin):
    list_display = ("__str__", "kind", "season", "city", "tournament", "winner")
    list_filter = ("kind", "season")
    search_fields = ("city", "tournament__title")
    readonly_fields = ("kind", "season", "city", "tournament", "winner", "created_at")
    add_fields = [
        "kind",
        "season",
        "city",
        "venue",
        "starts_at",
        "ticket_price_cents",
        "time_control",
    ]
    inlines = [QualificationInline]

    def get_form(self, request, obj=None, **kwargs):
        if obj is None:
            kwargs["form"] = OpenFinalForm
        return super().get_form(request, obj, **kwargs)

    def get_fields(self, request, obj=None):
        return self.readonly_fields if obj else self.add_fields

    def get_readonly_fields(self, request, obj=None):
        return self.readonly_fields if obj else ()

    def get_inlines(self, request, obj):
        return self.inlines if obj else []

    def save_model(self, request, obj, form, change):
        if change:
            return  # rien n'est modifiable après l'ouverture
        data = form.cleaned_data
        services.open_final(
            obj,
            venue=data["venue"],
            starts_at=data["starts_at"],
            organizer=request.user,
            ticket_price_cents=data["ticket_price_cents"],
            time_control=data["time_control"],
        )

    def has_delete_permission(self, request, obj=None):
        return False  # on annule le tournoi associé, on ne supprime pas la phase finale
