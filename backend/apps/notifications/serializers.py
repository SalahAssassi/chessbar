from rest_framework import serializers

from .models import DeviceToken, Notification


class DeviceTokenSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeviceToken
        fields = ["token", "platform"]
        extra_kwargs = {"token": {"validators": []}}  # le jeton peut changer de compte


class NotificationSerializer(serializers.ModelSerializer):
    is_read = serializers.SerializerMethodField()

    class Meta:
        model = Notification
        fields = ["id", "kind", "title", "body", "url", "is_read", "created_at"]
        read_only_fields = fields

    def get_is_read(self, obj) -> bool:
        return obj.read_at is not None


class UnreadSerializer(serializers.Serializer):
    unread = serializers.IntegerField()


class UnsubscribeSerializer(serializers.Serializer):
    token = serializers.CharField()
