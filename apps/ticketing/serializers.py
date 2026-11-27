from rest_framework import serializers

from .models import Subscription, SubscriptionPlan, TicketMovement, TicketPack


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


class SubscriptionPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = SubscriptionPlan
        fields = [
            "id",
            "name",
            "months",
            "price_cents",
            "monthly_price_cents",
            "tournaments_per_month",
        ]
        read_only_fields = fields


class SubscriptionSerializer(serializers.ModelSerializer):
    plan = SubscriptionPlanSerializer(read_only=True)
    renews = serializers.BooleanField(read_only=True)

    class Meta:
        model = Subscription
        fields = [
            "id",
            "plan",
            "status",
            "current_period_start",
            "current_period_end",
            "cancel_at_period_end",
            "renews",
            "is_gift",
        ]
        read_only_fields = fields


class SubscriptionStatusSerializer(serializers.Serializer):
    subscription = SubscriptionSerializer(allow_null=True)
    used_this_month = serializers.IntegerField()
    remaining_this_month = serializers.IntegerField()


class RenewalSerializer(serializers.Serializer):
    renew = serializers.BooleanField()


class SubscriptionCheckoutSerializer(serializers.Serializer):
    checkout_url = serializers.URLField()
