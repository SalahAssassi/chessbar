from django.dispatch import receiver

from apps.tournaments.signals import tournament_finished

from . import services


@receiver(tournament_finished, dispatch_uid="championships_final_winner")
def on_tournament_finished(sender, tournament, **kwargs):
    services.on_tournament_finished(tournament)
