"""Signaux des tournois, écoutés par les autres modules (tickets, paiements…)."""

from django.dispatch import Signal

# Envoyé dans la transaction de désinscription. Arguments : registration, previous_status,
# tournament_cancelled (True quand c'est le tournoi entier qui est annulé).
registration_cancelled = Signal()

# Envoyé dans la transaction de saisie d'un résultat. Arguments : game, previous_result.
game_result_recorded = Signal()

# Envoyé quand la dernière partie d'un tournoi est saisie. Argument : tournament.
tournament_finished = Signal()

# Envoyé quand une inscription devient confirmée (gratuit, ticket, abonnement ou carte).
# Argument : registration.
registration_confirmed = Signal()
