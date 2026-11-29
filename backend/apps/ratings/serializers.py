from rest_framework import serializers

from .models import PlayerRating, Season, TournamentWeather


class SeasonSerializer(serializers.ModelSerializer):
    class Meta:
        model = Season
        fields = ["id", "name", "starts_on", "ends_on"]
        read_only_fields = fields


class LeaderboardRowSerializer(serializers.ModelSerializer):
    rank = serializers.IntegerField(read_only=True)
    public_id = serializers.UUIDField(source="user.public_id", read_only=True)
    name = serializers.CharField(source="user.public_name", read_only=True)
    games = serializers.IntegerField(source="scope_games", read_only=True)

    class Meta:
        model = PlayerRating
        fields = ["rank", "public_id", "name", "rating", "games"]
        read_only_fields = fields


class _Summary(serializers.Serializer):
    games = serializers.IntegerField()
    wins = serializers.IntegerField()
    draws = serializers.IntegerField()
    losses = serializers.IntegerField()
    win_rate = serializers.FloatField()


class _WeatherSummary(_Summary):
    category = serializers.ChoiceField(choices=TournamentWeather.Category.choices)
    label = serializers.CharField()


class _Opponent(serializers.Serializer):
    name = serializers.CharField()
    rating = serializers.IntegerField(required=False)
    games = serializers.IntegerField(required=False)


class _HistoryPoint(serializers.Serializer):
    played_at = serializers.DateTimeField()
    rating = serializers.IntegerField()


class PlayerStatsSerializer(serializers.Serializer):
    name = serializers.CharField()
    public_id = serializers.UUIDField()
    rating = serializers.IntegerField()
    peak_rating = serializers.IntegerField()
    overall = _Summary()
    as_white = _Summary()
    as_black = _Summary()
    tournaments = serializers.IntegerField()
    strongest_win = _Opponent(allow_null=True)
    most_frequent_opponent = _Opponent(allow_null=True)
    by_weather = _WeatherSummary(many=True)
    history = _HistoryPoint(many=True)
