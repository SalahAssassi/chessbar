FROM python:3.13-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    DJANGO_SETTINGS_MODULE=config.settings.prod

WORKDIR /app
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# Utilisateur sans privilèges ; dossiers de fichiers (publics et privés) en volumes
RUN useradd --create-home --uid 1000 chessbar \
    && mkdir -p /app/staticfiles /app/media /app/private_media \
    && chown -R chessbar:chessbar /app
USER chessbar

EXPOSE 8000
CMD ["gunicorn", "config.wsgi:application", "--bind", "0.0.0.0:8000", "--workers", "3", "--access-logfile", "-"]
