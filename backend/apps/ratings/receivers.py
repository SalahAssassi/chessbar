from django.db import transaction
from django.dispatch import receiver

from apps.tournaments.signals import game_result_recorded, tournament_finished

from . import services


@receiver(game_result_recorded, dispatch_uid="ratings_apply_game")
def on_result(sender, game, previous_result, **kwargs):
    services.apply_game(game)


@receiver(tournament_finished, dispatch_uid="ratings_tournament_weather")
def on_tournament_finished(sender, tournament, **kwargs):
    from .tasks import record_tournament_weather

    transaction.on_commit(lambda: record_tournament_weather.delay(tournament.pk))
