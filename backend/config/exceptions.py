"""Format d'erreur uniforme de l'API : toujours une clé « detail » lisible.

Les erreurs de validation gardent le détail par champ dans « errors »,
pour que le front puisse les afficher sous chaque champ du formulaire.
"""

from django.core.exceptions import ValidationError as DjangoValidationError
from django.http import Http404
from rest_framework import exceptions
from rest_framework.views import exception_handler


def _first_message(errors) -> str:
    if isinstance(errors, dict):
        for value in errors.values():
            return _first_message(value)
    if isinstance(errors, list) and errors:
        return _first_message(errors[0])
    return str(errors)


def api_exception_handler(exc, context):
    # Le message de get_object_or_404 (« No X matches the given query. ») n'est pas traduit
    if isinstance(exc, Http404):
        exc = exceptions.NotFound("Élément introuvable.")
    if isinstance(exc, DjangoValidationError):
        exc = exceptions.ValidationError(
            exc.message_dict if hasattr(exc, "error_dict") else exc.messages
        )
    response = exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, exceptions.ValidationError):
        data = response.data
        if isinstance(data, dict) and set(data) == {"detail"}:
            response.data = {"detail": _first_message(data["detail"])}
        else:
            response.data = {"detail": _first_message(data), "errors": data}
    return response
