import json

from django.http import HttpResponse
from drf_spectacular.utils import extend_schema
from rest_framework import generics, permissions, status
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.serializers import TokenObtainPairSerializer
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from . import dashboard, gdpr, services
from .audit import audit
from .models import AuditLog, normalize_email_address
from .serializers import (
    AccountDeleteSerializer,
    MeSerializer,
    OrganizerApplicationSerializer,
    PasswordChangeSerializer,
    RegisterSerializer,
)


class EmailTokenObtainSerializer(TokenObtainPairSerializer):
    """Connexion insensible à la casse de l'email."""

    def validate(self, attrs):
        attrs[self.username_field] = normalize_email_address(attrs[self.username_field])
        return super().validate(attrs)


class ThrottledTokenObtainView(TokenObtainPairView):
    serializer_class = EmailTokenObtainSerializer
    throttle_scope = "auth"


class ThrottledTokenRefreshView(TokenRefreshView):
    throttle_scope = "auth"


class RegisterView(APIView):
    """Création d'un compte joueur ou bar partenaire (CGU obligatoires)."""

    permission_classes = [permissions.AllowAny]
    throttle_scope = "auth"

    @extend_schema(request=RegisterSerializer, responses={201: MeSerializer})
    def post(self, request):
        serializer = RegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        data.pop("accept_terms")
        try:
            user = services.register_user(**data)
        except services.AccountError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(MeSerializer(user).data, status=status.HTTP_201_CREATED)


class MeView(generics.RetrieveUpdateAPIView):
    """Profil de l'utilisateur connecté."""

    serializer_class = MeSerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_object(self):
        return self.request.user

    @extend_schema(request=AccountDeleteSerializer, responses={204: None})
    def delete(self, request):
        """Suppression du compte (RGPD) : confirmation par mot de passe."""
        serializer = AccountDeleteSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        audit(AuditLog.Action.ACCOUNT_DELETED, actor=request.user, request=request)
        services.delete_account(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class PasswordChangeView(APIView):
    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = "auth"

    @extend_schema(request=PasswordChangeSerializer, responses={204: None})
    def post(self, request):
        serializer = PasswordChangeSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        request.user.set_password(serializer.validated_data["new_password"])
        request.user.save(update_fields=["password"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class DataExportView(APIView):
    """RGPD : télécharger toutes ses données (JSON)."""

    permission_classes = [permissions.IsAuthenticated]
    throttle_scope = "auth"

    @extend_schema(responses={(200, "application/json"): dict})
    def get(self, request):
        audit(AuditLog.Action.GDPR_EXPORT, actor=request.user, request=request)
        content = json.dumps(gdpr.export_user_data(request.user), ensure_ascii=False, indent=2)
        response = HttpResponse(content, content_type="application/json; charset=utf-8")
        response["Content-Disposition"] = 'attachment; filename="mes-donnees-chessbar.json"'
        response["Cache-Control"] = "private, no-store"
        return response


class PlatformStatsView(APIView):
    """Administrateur : indicateurs de la plateforme (CA, activité, à traiter)."""

    permission_classes = [permissions.IsAdminUser]

    @extend_schema(responses={200: dict})
    def get(self, request):
        return Response(dashboard.platform_stats())


class OrganizerApplicationView(APIView):
    """Candidature franchise / ambassadeur (devenir organisateur de tournois)."""

    permission_classes = [permissions.IsAuthenticated]

    @extend_schema(responses={200: OrganizerApplicationSerializer(many=True)})
    def get(self, request):
        applications = request.user.organizer_applications.all()
        return Response(OrganizerApplicationSerializer(applications, many=True).data)

    @extend_schema(
        request=OrganizerApplicationSerializer, responses={201: OrganizerApplicationSerializer}
    )
    def post(self, request):
        serializer = OrganizerApplicationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            application = services.apply_as_organizer(request.user, **serializer.validated_data)
        except services.AccountError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(
            OrganizerApplicationSerializer(application).data, status=status.HTTP_201_CREATED
        )
