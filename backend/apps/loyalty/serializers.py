from rest_framework import serializers

from .models import Badge, UserBadge


class BadgeSerializer(serializers.ModelSerializer):
    class Meta:
        model = Badge
        fields = ["code", "name", "description", "icon"]
        read_only_fields = fields


class UserBadgeSerializer(serializers.ModelSerializer):
    badge = BadgeSerializer(read_only=True)
    venue = serializers.CharField(source="venue.name", read_only=True, default=None)
    season = serializers.CharField(source="season.name", read_only=True, default=None)

    class Meta:
        model = UserBadge
        fields = ["badge", "venue", "season", "awarded_at"]
        read_only_fields = fields


class ReferralSummarySerializer(serializers.Serializer):
    code = serializers.CharField()
    link = serializers.URLField()
    referrals = serializers.IntegerField()
    rewarded = serializers.IntegerField()
    total_reward_cents = serializers.IntegerField()
    reward_cents = serializers.IntegerField()


class PlayerCardSerializer(serializers.Serializer):
    public_id = serializers.UUIDField()
    name = serializers.CharField()
    rating = serializers.IntegerField()
    profile_url = serializers.URLField(help_text="À encoder dans le QR code de la carte")
    badges = UserBadgeSerializer(many=True)
