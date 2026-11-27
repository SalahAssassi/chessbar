from celery import shared_task

from . import services


@shared_task
def reward_referral(referral_id: int) -> str:
    return services.reward_referral(referral_id).status
