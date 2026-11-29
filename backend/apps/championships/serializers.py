from rest_framework import serializers

from .models import Qualification, SeasonFinal


class FinalTournamentSerializer(serializers.Serializer):
    slug = serializers.SlugField()
    title = serializers.CharField()
    starts_at = serializers.DateTimeField()
    status = serializers.CharField()
    ticket_price_cents = serializers.IntegerField()
    venue_name = serializers.CharField(source="venue.name")
    venue_city = serializers.CharField(source="venue.city")


class PublicPlayerSerializer(serializers.Serializer):
    name = serializers.CharField(source="public_name")
    public_id = serializers.UUIDField()


class SeasonFinalSerializer(serializers.ModelSerializer):
    kind_label = serializers.CharField(source="get_kind_display")
    season_name = serializers.CharField(source="season.name")
    tournament = FinalTournamentSerializer()
    winner = PublicPlayerSerializer(allow_null=True)
    qualifiers_count = serializers.IntegerField()

    class Meta:
        model = SeasonFinal
        fields = [
            "id",
            "kind",
            "kind_label",
            "city",
            "season",
            "season_name",
            "tournament",
            "winner",
            "qualifiers_count",
        ]
        read_only_fields = fields


class QualificationSerializer(serializers.ModelSerializer):
    player = PublicPlayerSerializer()
    reason_label = serializers.CharField(source="get_reason_display")
    venue_name = serializers.CharField(source="venue.name", default=None)

    class Meta:
        model = Qualification
        fields = ["player", "reason", "reason_label", "rank", "rating", "venue_name"]
        read_only_fields = fields


class SeasonFinalDetailSerializer(SeasonFinalSerializer):
    qualifications = QualificationSerializer(many=True)

    class Meta(SeasonFinalSerializer.Meta):
        fields = [*SeasonFinalSerializer.Meta.fields, "qualifications"]
        read_only_fields = fields


class MyQualificationSerializer(serializers.ModelSerializer):
    final = SeasonFinalSerializer()
    reason_label = serializers.CharField(source="get_reason_display")

    class Meta:
        model = Qualification
        fields = ["final", "reason", "reason_label", "rank", "free_entry"]
        read_only_fields = fields
