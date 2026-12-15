import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from database import SessionLocal
from model import Field, FieldAlertPreference, SensorHealthEvent, SensorReading

logger = logging.getLogger(__name__)
SENSOR_HEALTH_POLL_SECONDS = 300


def _as_utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value


def evaluate_sensor_health(db: Session) -> None:
    configured_fields = (
        db.query(Field, FieldAlertPreference)
        .join(FieldAlertPreference, FieldAlertPreference.field_id == Field.id)
        .all()
    )
    now = datetime.now(timezone.utc)
    for field, preferences in configured_fields:
        active_event = (
            db.query(SensorHealthEvent)
            .filter(
                SensorHealthEvent.field_id == field.id,
                SensorHealthEvent.resolved_at.is_(None),
            )
            .order_by(SensorHealthEvent.created_at.desc())
            .first()
        )
        if field.sensor_id is None:
            if active_event is not None:
                active_event.resolved_at = now
                db.commit()
            continue

        latest_reading = (
            db.query(SensorReading)
            .filter(
                SensorReading.field_id == field.id,
                SensorReading.sensor_id == field.sensor_id,
            )
            .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
            .first()
        )
        stale_after = timedelta(hours=preferences.sensor_failure_after_hours)
        stale = (
            latest_reading is None
            or now - _as_utc(latest_reading.recorded_at) > stale_after
        )

        if stale and active_event is None:
            reason = (
                "No readings received from the registered sensor"
                if latest_reading is None
                else (
                    "No sensor reading received in the past "
                    f"{preferences.sensor_failure_after_hours} hours"
                )
            )
            event = SensorHealthEvent(
                field_id=field.id,
                sensor_id=field.sensor_id,
                last_reading_id=latest_reading.id if latest_reading else None,
                reason=reason,
                delivery_status={},
            )
            db.add(event)
            db.commit()
        elif not stale and active_event is not None:
            active_event.resolved_at = now
            db.commit()


async def run_sensor_health_monitor() -> None:
    while True:
        await asyncio.sleep(SENSOR_HEALTH_POLL_SECONDS)
        db = SessionLocal()
        try:
            evaluate_sensor_health(db)
        except SQLAlchemyError:
            logger.exception("Sensor-health monitoring failed during a database operation")
            db.rollback()
        finally:
            db.close()
