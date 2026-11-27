from celery import shared_task

from . import subscriptions


@shared_task
def expire_gift_subscriptions() -> int:
    return subscriptions.expire_gift_subscriptions()
