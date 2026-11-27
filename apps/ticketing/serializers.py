from rest_framework import serializers

from .models import TicketMovement, TicketPack


class TicketPackSerializer(serializers.ModelSerializer):
    unit_price_cents = serializers.SerializerMethodField()

    class Meta:
        model = TicketPack
        fields = ["id", "name", "tickets", "price_cents", "unit_price_cents"]
        read_only_fields = fields

    def get_unit_price_cents(self, obj) -> int:
        return obj.price_cents // obj.tickets


class TicketMovementSerializer(serializers.ModelSerializer):
    tournament_slug = serializers.CharField(
        source="registration.tournament.slug", read_only=True, default=None
    )

    class Meta:
        model = TicketMovement
        fields = ["id", "delta", "reason", "tournament_slug", "created_at"]
        read_only_fields = fields


class WalletSerializer(serializers.Serializer):
    balance = serializers.IntegerField()
    purchased_total = serializers.IntegerField()
    tickets_until_free = serializers.IntegerField()
    movements = TicketMovementSerializer(many=True)
