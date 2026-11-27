from rest_framework import serializers

from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    tournament_slug = serializers.SlugRelatedField(
        source="tournament", slug_field="slug", read_only=True
    )

    class Meta:
        model = Payment
        fields = [
            "id",
            "sale_type",
            "tournament_slug",
            "amount_cents",
            "currency",
            "status",
            "created_at",
            "paid_at",
        ]
        read_only_fields = fields


class CheckoutResponseSerializer(serializers.Serializer):
    payment_id = serializers.IntegerField()
    checkout_url = serializers.URLField()


class OnboardingResponseSerializer(serializers.Serializer):
    onboarding_url = serializers.URLField()


class ConnectStatusSerializer(serializers.Serializer):
    has_account = serializers.BooleanField()
    payouts_enabled = serializers.BooleanField()
