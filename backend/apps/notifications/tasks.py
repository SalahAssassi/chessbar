from celery import shared_task

from . import services


@shared_task(autoretry_for=(OSError,), retry_backoff=True, max_retries=5)
def deliver(notification_id: int, email_too: bool = True, push_too: bool = True) -> None:
    """Email + push d'une notification ; réessaie si le serveur mail est injoignable."""
    services.deliver(notification_id, email_too, push_too)


@shared_task
def send_reminders() -> int:
    return services.send_reminders()


@shared_task
def send_due_campaigns() -> int:
    return services.send_due_campaigns()


@shared_task
def send_campaign(campaign_id: int) -> int:
    return services.send_campaign(campaign_id)
