from django.contrib.auth import password_validation
from rest_framework import serializers

from .models import OrganizerApplication, User, normalize_email_address
from .services import SELF_SERVICE_ROLES

AVATAR_MAX_BYTES = 2 * 1024 * 1024
AVATAR_TYPES = {"image/jpeg", "image/png", "image/webp"}


def validate_avatar(image):
    if image.size > AVATAR_MAX_BYTES:
        raise serializers.ValidationError("L'image ne doit pas dépasser 2 Mo.")
    content_type = getattr(image, "content_type", None)
    if content_type and content_type not in AVATAR_TYPES:
        raise serializers.ValidationError("Formats acceptés : JPEG, PNG ou WebP.")
    return image


class RegisterSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, style={"input_type": "password"})
    first_name = serializers.CharField(max_length=150)
    last_name = serializers.CharField(max_length=150)
    city = serializers.CharField(max_length=100, required=False, allow_blank=True)
    phone = serializers.CharField(max_length=30, required=False, allow_blank=True)
    role = serializers.ChoiceField(
        choices=[(r.value, r.label) for r in SELF_SERVICE_ROLES], default=User.Role.PLAYER
    )
    accept_terms = serializers.BooleanField(write_only=True)
    marketing_opt_in = serializers.BooleanField(default=False)
    referral_code = serializers.CharField(max_length=12, required=False, allow_blank=True)

    def validate_email(self, value):
        email = normalize_email_address(value)
        if User.objects.filter(email__iexact=email).exists():
            raise serializers.ValidationError("Un compte existe déjà avec cet email.")
        return email

    def validate_accept_terms(self, value):
        if not value:
            raise serializers.ValidationError("Tu dois accepter les CGU pour créer un compte.")
        return value

    def validate(self, attrs):
        user = User(
            email=attrs["email"], first_name=attrs["first_name"], last_name=attrs["last_name"]
        )
        password_validation.validate_password(attrs["password"], user)
        return attrs


class MeSerializer(serializers.ModelSerializer):
    avatar = serializers.ImageField(required=False, allow_null=True, validators=[validate_avatar])

    class Meta:
        model = User
        fields = [
            "id",
            "public_id",
            "email",
            "first_name",
            "last_name",
            "city",
            "phone",
            "avatar",
            "role",
            "marketing_opt_in",
            "accepted_terms_at",
            "date_joined",
        ]
        read_only_fields = ["id", "public_id", "email", "role", "accepted_terms_at", "date_joined"]


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(write_only=True)
    new_password = serializers.CharField(write_only=True)

    def validate_current_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Mot de passe actuel incorrect.")
        return value

    def validate_new_password(self, value):
        password_validation.validate_password(value, self.context["request"].user)
        return value


class AccountDeleteSerializer(serializers.Serializer):
    password = serializers.CharField(write_only=True)

    def validate_password(self, value):
        if not self.context["request"].user.check_password(value):
            raise serializers.ValidationError("Mot de passe incorrect.")
        return value


class OrganizerApplicationSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrganizerApplication
        fields = [
            "id",
            "kind",
            "legal_status",
            "company_name",
            "siret",
            "city",
            "motivation",
            "status",
            "created_at",
        ]
        read_only_fields = ["id", "status", "created_at"]

    def validate_siret(self, value):
        value = value.replace(" ", "")
        if value and (not value.isdigit() or len(value) not in (9, 14)):
            raise serializers.ValidationError("SIREN (9 chiffres) ou SIRET (14 chiffres) attendu.")
        return value

    def validate(self, attrs):
        if attrs.get(
            "legal_status"
        ) != OrganizerApplication.LegalStatus.INDIVIDUAL and not attrs.get("siret"):
            raise serializers.ValidationError(
                {"siret": "Le SIRET / SIREN est obligatoire pour une structure."}
            )
        return attrs
