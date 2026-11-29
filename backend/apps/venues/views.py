from django.db.models import Count, Q
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from apps.accounts.models import User
from apps.tournaments.models import upcoming_q

from . import billing, services
from .filters import VenueFilter
from .models import Venue, VenueInvoice
from .serializers import (
    VenueInvoiceSerializer,
    VenueMapQuerySerializer,
    VenueMapSerializer,
    VenueReportSerializer,
    VenueSerializer,
)

REPORT_PARAMS = [
    OpenApiParameter("month", str, description="Mois AAAA-MM (par défaut : mois en cours)"),
    OpenApiParameter("export", str, enum=["csv", "pdf"], description="Télécharger le rapport"),
]


class IsOwnerOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.owner_id == request.user.id


def download(content, filename: str, content_type: str) -> HttpResponse:
    response = HttpResponse(content, content_type=content_type)
    response["Content-Disposition"] = f'attachment; filename="{filename}"'
    response["Cache-Control"] = "private, no-store"
    return response


def report_month(request):
    """Mois demandé (?month=AAAA-MM), le mois en cours par défaut."""
    try:
        return billing.parse_month(
            request.query_params.get("month"), default=timezone.localdate().replace(day=1)
        )
    except billing.ReportError as exc:
        raise ValidationError(str(exc)) from exc


class VenueViewSet(viewsets.ModelViewSet):
    """Public : liste des bars actifs. Propriétaire : crée / modifie sa fiche, suit son activité."""

    serializer_class = VenueSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsOwnerOrReadOnly]
    lookup_field = "slug"
    filterset_class = VenueFilter

    def get_queryset(self):
        qs = Venue.objects.prefetch_related("photos")
        if self.action == "list":
            upcoming = Count("tournaments", filter=upcoming_q("tournaments__"))
            return (
                qs.filter(status=Venue.Status.ACTIVE)
                .annotate(upcoming_tournaments=upcoming)
                .order_by("name", "pk")
            )
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return qs
        # Bars en attente ou suspendus : visibles de leur seul propriétaire
        mine = Q(owner=user) if user.is_authenticated else Q(pk__in=[])
        return qs.filter(Q(status=Venue.Status.ACTIVE) | mine)

    def perform_create(self, serializer):
        user = self.request.user
        if user.role != User.Role.VENUE_OWNER and not user.is_staff:
            raise PermissionDenied("Seuls les comptes « bar partenaire » peuvent créer une fiche.")
        serializer.save(owner=user)

    def _owned(self) -> Venue:
        venue = self.get_object()
        if venue.owner_id != self.request.user.id and not self.request.user.is_staff:
            raise PermissionDenied("Ce bar ne t'appartient pas.")
        return venue

    @extend_schema(responses={200: VenueSerializer(many=True)})
    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated],
        pagination_class=None,
        filterset_class=None,
    )
    def mine(self, request):
        """Bar partenaire : mes fiches, tous statuts (y compris en attente de validation)."""
        venues = Venue.objects.filter(owner=request.user).prefetch_related("photos")
        return Response(self.get_serializer(venues, many=True).data)

    @extend_schema(
        parameters=[VenueMapQuerySerializer], responses={200: VenueMapSerializer(many=True)}
    )
    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.AllowAny],
        pagination_class=None,
        filterset_class=None,
    )
    def map(self, request):
        """Carte publique : tous les bars actifs géolocalisés (sans pagination)."""
        query = VenueMapQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        venues = services.map_venues(**query.validated_data)
        return Response(VenueMapSerializer(venues, many=True).data)

    @extend_schema(parameters=REPORT_PARAMS, responses={200: VenueReportSerializer})
    @action(detail=True, methods=["get"], permission_classes=[permissions.IsAuthenticated])
    def report(self, request, slug=None):
        """Activité du mois : joueurs, remplissage, revenus, CA indirect, montant facturé."""
        venue = self._owned()
        month = report_month(request)
        report = billing.venue_report(venue, month)
        export = request.query_params.get("export")
        name = f"chessbar-{venue.slug}-{month:%Y-%m}"
        if export == "csv":
            return download(billing.to_csv(report["tournaments"]), f"{name}.csv", "text/csv")
        if export == "pdf":
            return download(billing.venue_report_pdf(report), f"{name}.pdf", "application/pdf")
        return Response(VenueReportSerializer(report).data)

    @extend_schema(responses={200: VenueInvoiceSerializer(many=True)})
    @action(
        detail=True,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated],
        filterset_class=None,
    )
    def invoices(self, request, slug=None):
        venue = self._owned()
        invoices = VenueInvoice.objects.filter(venue=venue)
        page = self.paginate_queryset(invoices)
        data = VenueInvoiceSerializer(page, many=True).data
        return self.get_paginated_response(data)

    @extend_schema(responses={(200, "application/pdf"): bytes})
    @action(
        detail=True,
        methods=["get"],
        url_path=r"invoices/(?P<number>[A-Z0-9-]+)/pdf",
        permission_classes=[permissions.IsAuthenticated],
    )
    def invoice_pdf(self, request, slug=None, number=None):
        venue = self._owned()
        invoice = get_object_or_404(VenueInvoice, venue=venue, number=number)
        return download(billing.invoice_pdf(invoice), f"{invoice.number}.pdf", "application/pdf")
