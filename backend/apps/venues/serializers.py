from rest_framework import serializers

from apps.accounts.serializers import validate_avatar as validate_image

from .models import Venue, VenueInvoice, VenuePhoto


class VenuePhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenuePhoto
        fields = ["id", "image", "position"]


class VenueSerializer(serializers.ModelSerializer):
    photos = VenuePhotoSerializer(many=True, read_only=True)
    cover = serializers.ImageField(required=False, allow_null=True, validators=[validate_image])
    upcoming_tournaments = serializers.SerializerMethodField(
        help_text="Tournois à venir (publiés ou en cours) : renseigné dans la liste uniquement."
    )

    def validate_siret(self, value):
        value = value.replace(" ", "")
        if value and (len(value) != 14 or not value.isdigit()):
            raise serializers.ValidationError("Le SIRET doit comporter 14 chiffres.")
        return value

    class Meta:
        model = Venue
        fields = [
            "id",
            "slug",
            "name",
            "description",
            "cover",
            "photos",
            "address",
            "city",
            "postal_code",
            "latitude",
            "longitude",
            "capacity",
            "website",
            "siret",
            "avg_spend_per_player_cents",
            "status",
            "upcoming_tournaments",
        ]
        read_only_fields = ["slug", "status"]

    def get_upcoming_tournaments(self, obj) -> int | None:
        return getattr(obj, "upcoming_tournaments", None)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        is_owner = (
            request
            and request.user.is_authenticated
            and (request.user.id == instance.owner_id or request.user.is_staff)
        )
        if not is_owner:  # données de gestion : visibles du seul propriétaire
            data.pop("siret", None)
            data.pop("avg_spend_per_player_cents", None)
        return data


class ReportRowSerializer(serializers.Serializer):
    tournament = serializers.CharField()
    slug = serializers.CharField()
    venue = serializers.CharField()
    starts_at = serializers.DateTimeField()
    players = serializers.IntegerField()
    capacity = serializers.IntegerField()
    fill_rate = serializers.FloatField()
    gross_cents = serializers.IntegerField()
    venue_share_cents = serializers.IntegerField()
    platform_share_cents = serializers.IntegerField()


class VenueReportSerializer(serializers.Serializer):
    venue = serializers.CharField()
    month = serializers.DateField()
    month_label = serializers.CharField()
    tournaments = ReportRowSerializer(many=True)
    tournaments_count = serializers.IntegerField()
    players = serializers.IntegerField()
    fill_rate = serializers.FloatField()
    ticket_revenue_cents = serializers.IntegerField()
    indirect_revenue_cents = serializers.IntegerField()
    unit_price_cents = serializers.IntegerField()
    invoice_amount_cents = serializers.IntegerField()


class OrganizerReportSerializer(serializers.Serializer):
    month = serializers.DateField()
    month_label = serializers.CharField()
    tournaments = ReportRowSerializer(many=True)
    tournaments_count = serializers.IntegerField()
    players = serializers.IntegerField()
    fill_rate = serializers.FloatField()
    gross_revenue_cents = serializers.IntegerField()
    venue_share_cents = serializers.IntegerField()
    platform_share_cents = serializers.IntegerField()


class VenueInvoiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = VenueInvoice
        fields = [
            "number",
            "month",
            "players_count",
            "tournaments_count",
            "unit_price_cents",
            "amount_cents",
            "status",
            "issued_at",
            "paid_at",
        ]
        read_only_fields = fields


class VenueMapSerializer(serializers.ModelSerializer):
    latitude = serializers.FloatField()
    longitude = serializers.FloatField()
    upcoming_tournaments = serializers.IntegerField()

    class Meta:
        model = Venue
        fields = [
            "id",
            "slug",
            "name",
            "city",
            "address",
            "latitude",
            "longitude",
            "upcoming_tournaments",
        ]
        read_only_fields = fields


class VenueMapQuerySerializer(serializers.Serializer):
    city = serializers.CharField(required=False, allow_blank=True, max_length=100)
    date_from = serializers.DateTimeField(required=False)
    date_to = serializers.DateTimeField(required=False)

    def validate(self, attrs):
        if (
            attrs.get("date_from")
            and attrs.get("date_to")
            and attrs["date_to"] < attrs["date_from"]
        ):
            raise serializers.ValidationError("La date de fin précède la date de début.")
        return attrs
