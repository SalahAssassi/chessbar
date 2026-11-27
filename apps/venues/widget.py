"""Widget iframe : calendrier des tournois d'un bar, à intégrer sur son propre site."""

from django.conf import settings
from django.shortcuts import get_object_or_404, render
from django.utils import timezone
from django.views.decorators.cache import cache_page
from django.views.decorators.clickjacking import xframe_options_exempt
from django.views.decorators.http import require_GET

from apps.tournaments.models import Tournament

from .models import Venue

WIDGET_LIMIT = 10


@require_GET
@xframe_options_exempt  # conçu pour être affiché dans une iframe sur le site du bar
@cache_page(5 * 60)
def venue_calendar(request, slug):
    venue = get_object_or_404(Venue, slug=slug, status=Venue.Status.ACTIVE)
    tournaments = Tournament.objects.filter(
        venue=venue, status=Tournament.Status.PUBLISHED, starts_at__gte=timezone.now()
    ).order_by("starts_at")[:WIDGET_LIMIT]
    theme = "light" if request.GET.get("theme") == "light" else "dark"
    return render(
        request,
        "venues/widget.html",
        {
            "venue": venue,
            "tournaments": tournaments,
            "theme": theme,
            "site": settings.FRONTEND_URL.rstrip("/"),
        },
    )
