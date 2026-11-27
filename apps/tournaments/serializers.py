from rest_framework import serializers

from apps.venues.models import Venue

from .models import Game, Round, Tournament


class VenueMiniSerializer(serializers.ModelSerializer):
    class Meta:
        model = Venue
        fields = ["id", "slug", "name", "city", "address", "latitude", "longitude"]


class TournamentSerializer(serializers.ModelSerializer):
    venue = VenueMiniSerializer(read_only=True)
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
        ]
        read_only_fields = ["slug"]


class GameSerializer(serializers.ModelSerializer):
    white_name = serializers.SerializerMethodField()
    black_name = serializers.SerializerMethodField()

    class Meta:
        model = Game
        fields = ["id", "board", "white", "white_name", "black", "black_name", "result"]
        read_only_fields = ["board", "white", "black"]

    def _name(self, user):
        return (user.get_full_name() or user.email) if user else None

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
