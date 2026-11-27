"""Données de démonstration : bars en Europe, tournois, joueurs, un cours. Rejouable."""

from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.academy.models import Course, Lesson, Section
from apps.accounts.models import User
from apps.tournaments.models import Registration, Tournament
from apps.venues.models import Venue

PASSWORD = "Demo-ChessBar-2026"
BARS = [
    ("Le Fou du Roi", "Paris", "12 rue Oberkampf", "75011", 48.8649, 2.3800),
    ("La Tour Prend", "Paris", "4 rue de Lappe", "75011", 48.8533, 2.3725),
    ("Café Gambit", "Lyon", "8 place Sathonay", "69001", 45.7695, 4.8295),
    ("Le Roque", "Marseille", "21 cours Julien", "13006", 43.2930, 5.3840),
    ("Échec & Mat", "Lille", "3 rue Royale", "59000", 50.6400, 3.0590),
    ("De Paard", "Bruxelles", "15 rue du Marché", "1000", 50.8490, 4.3550),
    ("Schachcafé", "Berlin", "Oranienstraße 20", "10999", 52.5020, 13.4180),
    ("Café Peón", "Madrid", "Calle de Ponzano 12", "28010", 40.4400, -3.7020),
]
TITLES = ["Blitz du mardi", "Rapide du jeudi", "Tournoi du week-end", "Nuit du blitz"]
VENUE_TEXT = "Bar partenaire ChessBar : échiquiers, pendules et bonne ambiance."
TOURNAMENT_TEXT = "Ouvert à tous les niveaux, accueil à partir de 18h30."
START = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"


class Command(BaseCommand):
    help = "Crée des données de démonstration (développement uniquement)."

    def add_arguments(self, parser):
        parser.add_argument("--force", action="store_true", help="Autoriser hors DEBUG")

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.DEBUG and not options["force"]:
            raise CommandError("Refusé hors développement (DEBUG=False). Utilise --force.")
        owner = self.user("demo-bar@chessbar.test", "Bar", "Démo", User.Role.VENUE_OWNER)
        organizer = self.user("demo-orga@chessbar.test", "Orga", "Démo", User.Role.ORGANIZER)
        coach = self.user("demo-coach@chessbar.test", "Magnus", "Formateur", User.Role.COACH)
        players = [
            self.user(f"demo-joueur{i}@chessbar.test", f"Joueur{i}", "Démo", User.Role.PLAYER)
            for i in range(1, 7)
        ]
        now = timezone.now().replace(minute=0, second=0, microsecond=0)
        venues = []
        for i, (name, city, address, postal, lat, lng) in enumerate(BARS):
            venue, _ = Venue.objects.update_or_create(
                name=name,
                city=city,
                defaults={
                    "owner": owner,
                    "address": address,
                    "postal_code": postal,
                    "latitude": Decimal(str(lat)),
                    "longitude": Decimal(str(lng)),
                    "status": Venue.Status.ACTIVE,
                    "avg_spend_per_player_cents": 900,
                    "description": VENUE_TEXT,
                },
            )
            venues.append(venue)
            for j in range(2):
                starts = (now + timedelta(days=3 + i + 7 * j)).replace(hour=19 + j)
                tournament, _ = Tournament.objects.update_or_create(
                    venue=venue,
                    title=TITLES[(i + j) % len(TITLES)],
                    defaults={
                        "organizer": organizer,
                        "starts_at": starts,
                        "max_players": 12,
                        "ticket_price_cents": 0 if (i + j) % 3 == 0 else 500,
                        "time_control": "5+3" if j == 0 else "15+5",
                        "status": Tournament.Status.PUBLISHED,
                        "venue_approved": True,
                        "description": TOURNAMENT_TEXT,
                    },
                )
                for player in players[: 3 + i % 4]:
                    Registration.objects.get_or_create(
                        tournament=tournament,
                        player=player,
                        defaults={"status": Registration.Status.CONFIRMED},
                    )
        course, _ = Course.objects.update_or_create(
            title="Les finales de tours essentielles",
            defaults={
                "coach": coach,
                "venue": venues[0],
                "summary": "Lucena, Philidor et les positions à connaître absolument.",
                "level": Course.Level.INTERMEDIATE,
                "price_cents": 1900,
                "status": Course.Status.PUBLISHED,
            },
        )
        section, _ = Section.objects.get_or_create(course=course, title="Les bases", position=1)
        Lesson.objects.get_or_create(
            section=section,
            title="Introduction",
            defaults={"is_preview": True, "fen_positions": [{"fen": START, "comment": "Départ"}]},
        )
        self.stdout.write(
            self.style.SUCCESS(
                f"{len(venues)} bars, {Tournament.objects.count()} tournois. "
                f"Comptes démo (mot de passe « {PASSWORD} ») : demo-joueur1@chessbar.test, "
                "demo-bar@chessbar.test, demo-orga@chessbar.test, demo-coach@chessbar.test"
            )
        )

    def user(self, email, first, last, role):
        user = User.objects.filter(email=email).first()
        if user is None:
            user = User.objects.create_user(
                email=email,
                password=PASSWORD,
                first_name=first,
                last_name=last,
                role=role,
                accepted_terms_at=timezone.now(),
            )
        return user
