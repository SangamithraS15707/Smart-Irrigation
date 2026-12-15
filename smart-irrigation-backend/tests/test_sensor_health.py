import unittest
from datetime import datetime, timedelta, timezone

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base
from model import Farmer, Field, FieldAlertPreference, SensorHealthEvent, SensorReading
from sensor_health import evaluate_sensor_health


class SensorHealthTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        with self.session_factory() as db:
            farmer = Farmer(
                name="Test Farmer",
                mobile="+911234567890",
                password_hash="test-hash",
            )
            db.add(farmer)
            db.flush()
            field = Field(
                farmer_id=farmer.id,
                farmer_name=farmer.name,
                field_name="North plot",
                location="Test town",
                sensor_id="sensor-1",
                area_acres=1,
                crop="Wheat",
                growth_stage="Vegetative",
            )
            db.add(field)
            db.flush()
            self.field_id = field.id
            db.add(
                FieldAlertPreference(
                    field_id=field.id,
                    sensor_failure_after_hours=24,
                )
            )
            db.add(
                SensorReading(
                    field_id=field.id,
                    sensor_id="sensor-1",
                    moisture_percent=40,
                    recorded_at=datetime.now(timezone.utc) - timedelta(days=2),
                )
            )
            db.commit()

    def tearDown(self) -> None:
        self.engine.dispose()

    def test_stale_event_is_deduplicated_and_resolves_after_recovery(self) -> None:
        with self.session_factory() as db:
            evaluate_sensor_health(db)
            evaluate_sensor_health(db)
            events = db.query(SensorHealthEvent).filter_by(field_id=self.field_id).all()
            self.assertEqual(len(events), 1)
            self.assertIsNone(events[0].resolved_at)
            self.assertEqual(events[0].last_reading_id, 1)
            self.assertEqual(events[0].delivery_status, {})

            reading = db.query(SensorReading).filter_by(field_id=self.field_id).one()
            reading.recorded_at = datetime.now(timezone.utc)
            db.commit()
            evaluate_sensor_health(db)

            db.refresh(events[0])
            self.assertIsNotNone(events[0].resolved_at)

    def test_unregistered_sensor_resolves_active_outage(self) -> None:
        with self.session_factory() as db:
            evaluate_sensor_health(db)
            event = db.query(SensorHealthEvent).filter_by(field_id=self.field_id).one()
            field = db.get(Field, self.field_id)
            assert field is not None
            field.sensor_id = None
            db.commit()
            evaluate_sensor_health(db)

            db.refresh(event)
            self.assertIsNotNone(event.resolved_at)
