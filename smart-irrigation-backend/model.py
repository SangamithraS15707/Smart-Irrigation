from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    JSON,
    String,
    Text,
)
from sqlalchemy.sql import func
from database import Base


class Farmer(Base):
    __tablename__ = "farmers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(100), nullable=False)
    mobile = Column(String(20), unique=True, nullable=False, index=True)
    email = Column(String(254), nullable=True)
    password_hash = Column(String(255), nullable=False)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class BrowserPushSubscription(Base):
    __tablename__ = "browser_push_subscriptions"

    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(
        Integer,
        ForeignKey("farmers.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    endpoint = Column(Text, nullable=False, unique=True)
    subscription_keys = Column(JSON, nullable=False)


# Field Registration Table
class Field(Base):
    __tablename__ = "fields"

    id = Column(Integer, primary_key=True, index=True)
    farmer_id = Column(Integer, ForeignKey("farmers.id"), nullable=True, index=True)
    farmer_name = Column(String(100), nullable=False)
    field_name = Column(String(100), nullable=False)
    location = Column(String(255), nullable=False)
    sensor_id = Column(String(100), nullable=True)
    latitude = Column(Float, nullable=True)
    longitude = Column(Float, nullable=True)
    area_acres = Column(Float, nullable=False)
    crop = Column(String(100), nullable=False)
    growth_stage = Column(String(100), nullable=False)
    photo_url = Column(String(500), nullable=True)


# Sensor Readings Table
class SensorReading(Base):
    __tablename__ = "sensor_readings"

    id = Column(Integer, primary_key=True, index=True)
    field_id = Column(Integer, ForeignKey("fields.id"), nullable=False)
    sensor_id = Column(String(100), nullable=False)
    moisture_percent = Column(Float, nullable=False)
    recorded_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False
    )


class IrrigationRecord(Base):
    __tablename__ = "irrigation_records"

    id = Column(Integer, primary_key=True, index=True)
    field_id = Column(
        Integer,
        ForeignKey("fields.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    volume_liters = Column(Float, nullable=False)
    recorded_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
        index=True,
    )
    notes = Column(String(500), nullable=True)


class FieldAlertPreference(Base):
    __tablename__ = "field_alert_preferences"

    id = Column(Integer, primary_key=True, index=True)
    field_id = Column(
        Integer,
        ForeignKey("fields.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    moisture_threshold_percent = Column(Float, nullable=False, default=25.0)
    minimum_model_confidence_percent = Column(Float, nullable=False, default=60.0)
    push_enabled = Column(
        Boolean,
        nullable=False,
        default=False,
        server_default="false",
    )
    sms_enabled = Column(Boolean, nullable=False, default=False)
    email_enabled = Column(Boolean, nullable=False, default=False)
    sensor_failure_after_hours = Column(Integer, nullable=False, default=24)
    supervisor_emails = Column(JSON, nullable=False, default=list)


class IrrigationAlertEvent(Base):
    __tablename__ = "irrigation_alert_events"

    id = Column(Integer, primary_key=True, index=True)
    field_id = Column(
        Integer,
        ForeignKey("fields.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sensor_reading_id = Column(
        Integer,
        ForeignKey("sensor_readings.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    soil_moisture_percent = Column(Float, nullable=False)
    irrigation_need = Column(String(20), nullable=False)
    model_score_percent = Column(Float, nullable=False)
    trigger_reasons = Column(JSON, nullable=False, default=list)
    delivery_status = Column(JSON, nullable=False, default=dict)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class SensorHealthEvent(Base):
    __tablename__ = "sensor_health_events"

    id = Column(Integer, primary_key=True, index=True)
    field_id = Column(
        Integer,
        ForeignKey("fields.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    sensor_id = Column(String(100), nullable=False)
    last_reading_id = Column(
        Integer,
        ForeignKey("sensor_readings.id", ondelete="SET NULL"),
        nullable=True,
    )
    reason = Column(String(255), nullable=False)
    delivery_status = Column(JSON, nullable=False, default=dict)
    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    resolved_at = Column(DateTime(timezone=True), nullable=True)