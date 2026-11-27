from django import template

register = template.Library()


@register.filter
def euros(cents) -> str:
    """1234 → « 12,34 € »."""
    try:
        return f"{int(cents) / 100:,.2f} €".replace(",", " ").replace(".", ",")
    except (TypeError, ValueError):
        return "—"
