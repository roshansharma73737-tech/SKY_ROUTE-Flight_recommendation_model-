import logging

from apscheduler.schedulers.background import BackgroundScheduler

from app.core.config import settings
from app.task import update_delays, update_prices

log = logging.getLogger("skyroute.scheduler")
scheduler = BackgroundScheduler(timezone="UTC", job_defaults={"coalesce": True, "max_instances": 1, "misfire_grace_time": 60})


def start() -> None:
    scheduler.add_job(update_prices.run, "interval", minutes=settings.price_update_minutes, id="update_prices")
    scheduler.add_job(update_delays.run, "interval", minutes=settings.delay_update_minutes, id="update_delays")
    scheduler.add_job(update_prices.purge_old_history, "cron", hour=21, minute=30, id="purge_price_history")
    scheduler.start()
    log.info("Scheduler started: prices every %d min, flight status every %d min",
             settings.price_update_minutes, settings.delay_update_minutes)


def shutdown() -> None:
    if scheduler.running:
        scheduler.shutdown(wait=False)