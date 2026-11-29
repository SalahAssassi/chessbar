from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.venues.models import Venue

from .models import Game, Registration, Round, Tournament
from .services import venue_approves


class VenueMiniSerializer(serializers.ModelSerializer):
    class Meta:
        model = Venue
        fields = ["id", "slug", "name", "city", "address", "latitude", "longitude"]


class FinalInfoSerializer(serializers.Serializer):
    """Phase finale de saison (app championships) : tournoi réservé aux qualifiés."""

    id = serializers.IntegerField()
    kind = serializers.CharField()
    kind_label = serializers.CharField(source="get_kind_display")
    city = serializers.CharField()


class TournamentSerializer(serializers.ModelSerializer):
    venue = VenueMiniSerializer(read_only=True)
    final = serializers.SerializerMethodField()
    venue_id = serializers.PrimaryKeyRelatedField(
        source="venue",
        queryset=Venue.objects.filter(status=Venue.Status.ACTIVE),
        write_only=True,
    )
    spots_left = serializers.IntegerField(read_only=True)
    registration_open = serializers.BooleanField(read_only=True)

    class Meta:
        model = Tournament
        fields = [
            "id",
            "slug",
            "title",
            "description",
            "cover",
            "venue",
            "venue_id",
            "starts_at",
            "registration_deadline",
            "max_players",
            "spots_left",
            "registration_open",
            "ticket_price_cents",
            "time_control",
            "format",
            "swiss_rounds",
            "status",
            "venue_approved",
            "final",
        ]
        read_only_fields = ["slug", "venue_approved"]

    @extend_schema_field(FinalInfoSerializer(allow_null=True))
    def get_final(self, obj):
        final = getattr(obj, "season_final", None)
        return FinalInfoSerializer(final).data if final else None

    # Les autres statuts passent par les actions (lancer, annuler) ou la fin du tournoi
    EDITABLE_STATUSES = {Tournament.Status.DRAFT, Tournament.Status.PUBLISHED}

    def validate(self, attrs):
        instance = self.instance
        status = attrs.get("status")
        if status and status != getattr(instance, "status", None):
            if status not in self.EDITABLE_STATUSES:
                raise serializers.ValidationError(
                    {"status": "Statut modifiable : brouillon ou inscriptions ouvertes."}
                )
            if instance and instance.status not in self.EDITABLE_STATUSES:
                raise serializers.ValidationError(
                    {"status": "Ce tournoi a commencé, est terminé ou annulé."}
                )
        venue = attrs.get("venue", getattr(instance, "venue", None))
        approved = venue_approves(self.context["request"].user, venue) or (
            instance is not None and instance.venue_id == venue.pk and instance.venue_approved
        )
        attrs["venue_approved"] = approved
        final_status = status or getattr(instance, "status", Tournament.Status.DRAFT)
        if final_status == Tournament.Status.PUBLISHED and not approved:
            raise serializers.ValidationError(
                {"status": "Le bar doit d'abord valider ce tournoi avant sa publication."}
            )
        return attrs


class GameSerializer(serializers.ModelSerializer):
    white_name = serializers.SerializerMethodField()
    black_name = serializers.SerializerMethodField()

    class Meta:
        model = Game
        fields = ["id", "board", "white", "white_name", "black", "black_name", "result"]
        read_only_fields = ["board", "white", "black"]

    def _name(self, user):
        return user.public_name if user else None

    def get_white_name(self, obj):
        return self._name(obj.white)

    def get_black_name(self, obj):
        return self._name(obj.black)


class RoundSerializer(serializers.ModelSerializer):
    games = GameSerializer(many=True, read_only=True)

    class Meta:
        model = Round
        fields = ["number", "is_complete", "games"]


class ResultSerializer(serializers.Serializer):
    result = serializers.ChoiceField(choices=["1-0", "0-1", "1/2-1/2"])


class MyRegistrationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Registration
        fields = ["status", "payment_method", "created_at"]
        read_only_fields = fields


class RegistrationWithTournamentSerializer(serializers.ModelSerializer):
    tournament = TournamentSerializer(read_only=True)

    class Meta:
        model = Registration
        fields = ["status", "payment_method", "created_at", "tournament"]
        read_only_fields = fields
