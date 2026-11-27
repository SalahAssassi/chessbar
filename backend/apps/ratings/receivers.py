from django.dispatch import receiver

from apps.tournaments.signals import game_result_recorded

from . import services


@receiver(game_result_recorded, dispatch_uid="ratings_apply_game")
def on_result(sender, game, previous_result, **kwargs):
    services.apply_game(game)
