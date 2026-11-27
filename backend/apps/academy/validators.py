"""Validation des contenus de cours : positions FEN et fichiers PDF."""

import re

from django.core.exceptions import ValidationError

PDF_MAX_BYTES = 20 * 1024 * 1024
FEN_MAX_POSITIONS = 50
_RANK = re.compile(r"^[prnbqkPRNBQK1-8]+$")
_ACTIVE = {"w", "b"}
_CASTLING = re.compile(r"^(-|K?Q?k?q?)$")
_EN_PASSANT = re.compile(r"^(-|[a-h][36])$")


def validate_fen(fen: str) -> None:
    """Vérifie la structure d'une FEN (6 champs, 8 rangées de 8 cases, un roi de chaque camp)."""
    parts = fen.strip().split()
    if len(parts) != 6:
        raise ValidationError("FEN invalide : 6 champs attendus.")
    board, active, castling, en_passant, halfmove, fullmove = parts
    ranks = board.split("/")
    if len(ranks) != 8:
        raise ValidationError("FEN invalide : 8 rangées attendues.")
    for rank in ranks:
        if not _RANK.match(rank):
            raise ValidationError("FEN invalide : caractère inconnu dans l'échiquier.")
        width = sum(int(c) if c.isdigit() else 1 for c in rank)
        if width != 8:
            raise ValidationError("FEN invalide : chaque rangée doit compter 8 cases.")
    if board.count("K") != 1 or board.count("k") != 1:
        raise ValidationError("FEN invalide : il faut exactement un roi de chaque couleur.")
    if active not in _ACTIVE or not _CASTLING.match(castling) or castling == "":
        raise ValidationError("FEN invalide : trait ou roque incorrect.")
    if not _EN_PASSANT.match(en_passant):
        raise ValidationError("FEN invalide : case de prise en passant incorrecte.")
    if not (halfmove.isdigit() and fullmove.isdigit() and int(fullmove) >= 1):
        raise ValidationError("FEN invalide : compteurs de coups incorrects.")


def validate_fen_positions(value) -> None:
    """Liste de {"fen": "...", "comment": "..."} (commentaire facultatif)."""
    if not isinstance(value, list):
        raise ValidationError("Les positions doivent être une liste.")
    if len(value) > FEN_MAX_POSITIONS:
        raise ValidationError(f"{FEN_MAX_POSITIONS} positions maximum par leçon.")
    for item in value:
        if not isinstance(item, dict) or not isinstance(item.get("fen"), str):
            raise ValidationError(
                'Chaque position doit avoir la forme {"fen": "...", "comment": "..."}.'
            )
        if set(item) - {"fen", "comment"}:
            raise ValidationError("Champs autorisés pour une position : fen, comment.")
        if not isinstance(item.get("comment", ""), str) or len(item.get("comment", "")) > 2000:
            raise ValidationError("Commentaire de position : texte de 2000 caractères maximum.")
        validate_fen(item["fen"])


def validate_pdf(upload) -> None:
    if upload.size > PDF_MAX_BYTES:
        raise ValidationError("Le PDF ne doit pas dépasser 20 Mo.")
    head = upload.read(5)
    upload.seek(0)
    if head != b"%PDF-":
        raise ValidationError("Le fichier doit être un PDF.")
