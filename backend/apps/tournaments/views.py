from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied
from rest_framework.response import Response

from apps.accounts.models import User
from apps.payments import services as payment_services
from apps.payments.serializers import CheckoutResponseSerializer
from apps.ticketing import services as ticket_services
from apps.ticketing import subscriptions
from apps.venues import billing
from apps.venues.serializers import OrganizerReportSerializer
from apps.venues.views import REPORT_PARAMS, download, report_month

from . import services
from .models import Game, Registration, Tournament
from .serializers import (
    MyRegistrationSerializer,
    RegistrationWithTournamentSerializer,
    ResultSerializer,
    RoundSerializer,
    TournamentSerializer,
)

ORGANIZER_ROLES = {User.Role.ORGANIZER, User.Role.VENUE_OWNER, User.Role.ADMIN}


def _is_manager(user, tournament) -> bool:
    return user.is_staff or tournament.organizer_id == user.id


class TournamentViewSet(viewsets.ModelViewSet):
    """
    Public : calendrier des tournois publiés (filtre par ville, bar, statut).
    Organisateur : crée, modifie, lance le tournoi, génère les rondes, saisit les résultats.
    Joueur : s'inscrit / se désinscrit.
    """

    serializer_class = TournamentSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly]
    lookup_field = "slug"
    filterset_fields = {
        "venue__city": ["exact", "iexact"],
        "venue__slug": ["exact"],
        "status": ["exact", "in"],
        "venue_approved": ["exact"],
        "starts_at": ["gte", "lte"],
    }

    def get_queryset(self):
        qs = Tournament.objects.select_related("venue", "organizer", "season_final")
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return qs
        visible = qs.exclude(status__in=[Tournament.Status.DRAFT, Tournament.Status.CANCELLED])
        if user.is_authenticated:
            return visible | qs.filter(organizer=user) | qs.filter(venue__owner=user)
        return visible

    def perform_create(self, serializer):
        if self.request.user.role not in ORGANIZER_ROLES and not self.request.user.is_staff:
            raise PermissionDenied("Seuls les organisateurs peuvent créer un tournoi.")
        serializer.save(organizer=self.request.user)

    def perform_update(self, serializer):
        if not _is_manager(self.request.user, serializer.instance):
            raise PermissionDenied("Tu n'es pas l'organisateur de ce tournoi.")
        serializer.save()

    def destroy(self, request, *args, **kwargs):
        """Annule le tournoi (on ne supprime pas) et rend leurs places aux inscrits."""
        instance = self.get_object()
        if not _is_manager(request.user, instance):
            raise PermissionDenied("Tu n'es pas l'organisateur de ce tournoi.")
        try:
            services.cancel_tournament(instance)
        except services.TournamentError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def _run(self, fn, *args, ok_status=status.HTTP_200_OK, payload=None):
        try:
            result = fn(*args)
        except services.TournamentError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response(payload(result) if payload else {"detail": "ok"}, status=ok_status)

    # --- Joueur ---------------------------------------------------------------
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def register(self, request, slug=None):
        return self._run(
            services.register_player,
            self.get_object(),
            request.user,
            ok_status=status.HTTP_201_CREATED,
            payload=lambda r: {"status": r.status},
        )

    @extend_schema(request=None, responses={201: CheckoutResponseSerializer})
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def checkout(self, request, slug=None):
        """Tournoi payant : réserve la place et renvoie l'URL Stripe Checkout."""
        try:
            start = payment_services.start_tournament_ticket_checkout(
                self.get_object(), request.user
            )
        except payment_services.PaymentError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response(
            {"payment_id": start.payment.pk, "checkout_url": start.checkout_url},
            status=status.HTTP_201_CREATED if start.created else status.HTTP_200_OK,
        )

    @extend_schema(request=None)
    @action(
        detail=True,
        methods=["post"],
        url_path="register-with-ticket",
        permission_classes=[permissions.IsAuthenticated],
    )
    def register_with_ticket(self, request, slug=None):
        """Tournoi payant : inscription confirmée en utilisant un ticket du solde."""
        try:
            registration = ticket_services.register_with_ticket(self.get_object(), request.user)
        except ticket_services.TicketError as exc:
            return Response({"detail": str(exc)}, status=status.HTTP_400_BAD_REQUEST)
        return Response({"status": registration.status}, status=status.HTTP_201_CREATED)

    @extend_schema(request=None)
    @action(
        detail=True,
        methods=["post"],
        url_path="register-with-subscription",
        permission_classes=[permissions.IsAuthenticated],
    )
    def register_with_subscription(self, request, slug=None):
        """Tournoi payant : inscription incluse dans l'abonnement (quota mensuel)."""
        try:
            registration = subscriptions.register_with_subscription(self.get_object(), request.user)
        except subscriptions.SubscriptionError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response({"status": registration.status}, status=status.HTTP_201_CREATED)

    @extend_schema(responses={200: MyRegistrationSerializer})
    @action(
        detail=True,
        methods=["get"],
        url_path="my-registration",
        permission_classes=[permissions.IsAuthenticated],
    )
    def my_registration(self, request, slug=None):
        """Inscription du joueur connecté à ce tournoi (404 s'il n'est pas inscrit)."""
        registration = get_object_or_404(
            Registration.objects.exclude(status=Registration.Status.CANCELLED),
            tournament=self.get_object(),
            player=request.user,
        )
        return Response(MyRegistrationSerializer(registration).data)

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def unregister(self, request, slug=None):
        return self._run(services.cancel_registration, self.get_object(), request.user)

    # --- Espaces personnels ---------------------------------------------------
    @extend_schema(responses={200: RegistrationWithTournamentSerializer(many=True)})
    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated],
        filterset_fields=[],
    )
    def registrations(self, request):
        """Mes inscriptions (hors annulées), les plus récentes d'abord."""
        qs = (
            Registration.objects.filter(player=request.user)
            .exclude(status=Registration.Status.CANCELLED)
            .select_related("tournament__venue", "tournament__season_final")
            .order_by("-tournament__starts_at")
        )
        page = self.paginate_queryset(qs)
        data = RegistrationWithTournamentSerializer(
            page, many=True, context=self.get_serializer_context()
        ).data
        return self.get_paginated_response(data)

    @extend_schema(responses={200: TournamentSerializer(many=True)})
    @action(
        detail=False,
        methods=["get"],
        permission_classes=[permissions.IsAuthenticated],
        filterset_fields=[],
    )
    def organized(self, request):
        """Organisateur : mes tournois, tous statuts, les plus récents d'abord."""
        qs = (
            Tournament.objects.filter(organizer=request.user)
            .select_related("venue", "season_final")
            .order_by("-starts_at")
        )
        page = self.paginate_queryset(qs)
        data = self.get_serializer(page, many=True).data
        return self.get_paginated_response(data)

    # --- Public ---------------------------------------------------------------
    @action(detail=True, methods=["get"], permission_classes=[permissions.AllowAny])
    def rounds(self, request, slug=None):
        rounds = self.get_object().rounds.prefetch_related("games__white", "games__black")
        return Response(RoundSerializer(rounds, many=True).data)

    @action(detail=True, methods=["get"], permission_classes=[permissions.AllowAny])
    def standings(self, request, slug=None):
        return Response(services.standings(self.get_object()))

    # --- Organisateur ---------------------------------------------------------
    @extend_schema(parameters=REPORT_PARAMS, responses={200: OrganizerReportSerializer})
    @action(
        detail=False,
        methods=["get"],
        url_path="organizer-report",
        permission_classes=[permissions.IsAuthenticated],
    )
    def organizer_report(self, request):
        """Organisateur : CA, participants et taux de remplissage du mois (export CSV / PDF)."""
        if request.user.role not in ORGANIZER_ROLES and not request.user.is_staff:
            raise PermissionDenied("Réservé aux organisateurs.")
        month = report_month(request)
        report = billing.organizer_report(request.user, month)
        export = request.query_params.get("export")
        name = f"chessbar-revenus-{month:%Y-%m}"
        if export == "csv":
            return download(billing.to_csv(report["tournaments"]), f"{name}.csv", "text/csv")
        if export == "pdf":
            pdf = billing.organizer_report_pdf(report, request.user.public_name)
            return download(pdf, f"{name}.pdf", "application/pdf")
        return Response(OrganizerReportSerializer(report).data)

    def _manager_object(self):
        tournament = self.get_object()
        if not _is_manager(self.request.user, tournament):
            raise PermissionDenied("Tu n'es pas l'organisateur de ce tournoi.")
        return tournament

    # --- Bar partenaire -------------------------------------------------------
    @extend_schema(request=None)
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def approve(self, request, slug=None):
        """Bar : accepte d'accueillir ce tournoi (l'organisateur peut ensuite le publier)."""
        return self._run(
            services.approve_by_venue,
            self.get_object(),
            request.user,
            payload=lambda t: {"venue_approved": t.venue_approved},
        )

    @extend_schema(request=None)
    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def reject(self, request, slug=None):
        """Bar : refuse ce tournoi (il est annulé)."""
        return self._run(
            services.reject_by_venue,
            self.get_object(),
            request.user,
            payload=lambda t: {"status": t.status},
        )

    @action(detail=True, methods=["post"], permission_classes=[permissions.IsAuthenticated])
    def start(self, request, slug=None):
        return self._run(
            services.start_tournament,
            self._manager_object(),
            payload=lambda rounds: {"rounds": len(rounds)},
        )

    @action(
        detail=True,
        methods=["post"],
        url_path="next-round",
        permission_classes=[permissions.IsAuthenticated],
    )
    def next_round(self, request, slug=None):
        return self._run(
            services.next_swiss_round,
            self._manager_object(),
            ok_status=status.HTTP_201_CREATED,
            payload=lambda r: RoundSerializer(r).data,
        )

    @action(
        detail=True,
        methods=["post"],
        url_path=r"games/(?P<game_id>\d+)/result",
        permission_classes=[permissions.IsAuthenticated],
    )
    def result(self, request, slug=None, game_id=None):
        tournament = self._manager_object()
        game = get_object_or_404(Game, pk=game_id, round__tournament=tournament)
        data = ResultSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return self._run(
            services.record_result,
            game,
            data.validated_data["result"],
            payload=lambda g: {
                "game": g.id,
                "result": g.result,
                "tournament_status": g.round.tournament.status,
            },
        )
