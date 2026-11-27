"""Badges du cahier des charges (attribution automatique, sauf « Joueur légendaire »)."""

from django.db import migrations

BADGES = [
    ("tournaments-5", "5 tournois", "A terminé 5 tournois ChessBar.", "medal", 1),
    ("tournaments-10", "10 tournois", "A terminé 10 tournois ChessBar.", "medal", 2),
    ("tournaments-20", "20 tournois", "A terminé 20 tournois ChessBar.", "trophy", 3),
    ("elo-plus-100", "+100 Elo", "A gagné 100 points d'Elo depuis ses débuts.", "trending-up", 4),
    ("bar-champion", "Champion de bar", "Meilleur Elo d'un bar sur une saison.", "crown", 5),
    (
        "legendary-player",
        "Joueur légendaire",
        "Vainqueur du Tournoi des Légendes.",
        "sparkles",
        6,
    ),
]


def create(apps, schema_editor):
    Badge = apps.get_model("loyalty", "Badge")
    for code, name, description, icon, position in BADGES:
        Badge.objects.get_or_create(
            code=code,
            defaults={"name": name, "description": description, "icon": icon, "position": position},
        )


def remove(apps, schema_editor):
    apps.get_model("loyalty", "Badge").objects.filter(code__in=[b[0] for b in BADGES]).delete()


class Migration(migrations.Migration):
    dependencies = [("loyalty", "0001_initial")]

    operations = [migrations.RunPython(create, remove)]
