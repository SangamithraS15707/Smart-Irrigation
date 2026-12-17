from datetime import datetime
import re
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    HttpUrl,
    field_validator,
    model_validator,
)


class FarmerRegister(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    mobile: str = Field(pattern=r"^\+?[0-9]{10,13}$")
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Name must not be blank")
        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address")
        return value


class FarmerLogin(BaseModel):
    mobile: str = Field(pattern=r"^\+?[0-9]{10,13}$")
    password: str = Field(min_length=8, max_length=128)


class FarmerEmailUpdate(BaseModel):
    email: str = Field(min_length=3, max_length=254)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        value = value.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", value):
            raise ValueError("Enter a valid email address")
        return value


class FarmerResponse(BaseModel):
    id: int
    name: str
    mobile: str
    email: str | None = None

    model_config = ConfigDict(from_attributes=True)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str
    farmer: FarmerResponse


# Data received when registering a field
class FieldCreate(BaseModel):
    field_name: str = Field(min_length=1, max_length=100)
    location: str = Field(min_length=1, max_length=255)
    sensor_id: str | None = Field(default=None, max_length=100)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    area_acres: float = Field(gt=0)
    crop: str = Field(min_length=1, max_length=100)
    growth_stage: str = Field(min_length=1, max_length=100)
    photo_url: str | None = Field(default=None, max_length=500)

    @field_validator("field_name")
    @classmethod
    def normalize_field_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Field name must not be blank")
        return value

    @field_validator("sensor_id")
    @classmethod
    def normalize_field_sensor_id(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None

    @model_validator(mode="after")
    def coordinates_must_be_provided_together(self) -> "FieldCreate":
        if (self.latitude is None) != (self.longitude is None):
            raise ValueError("Latitude and longitude must be provided together")
        return self


# Data returned when fetching a field
class FieldResponse(FieldCreate):
    id: int
    farmer_name: str
    farmer_id: int | None

    model_config = ConfigDict(from_attributes=True)


class SensorReadingCreate(BaseModel):
    field_id: int = Field(gt=0)
    sensor_id: str = Field(min_length=1, max_length=100)
    moisture_percent: float = Field(ge=0, le=100)
    recorded_at: datetime | None = None

    @field_validator("sensor_id")
    @classmethod
    def normalize_sensor_id(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Sensor ID must not be blank")
        return value


class SensorReadingResponse(BaseModel):
    id: int
    field_id: int
    sensor_id: str
    moisture_percent: float
    recorded_at: datetime

    model_config = ConfigDict(from_attributes=True)


class IrrigationRecordCreate(BaseModel):
    volume_liters: float = Field(gt=0, le=10_000_000)
    recorded_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=500)

    @field_validator("notes")
    @classmethod
    def normalize_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class IrrigationRecordResponse(BaseModel):
    id: int
    field_id: int
    volume_liters: float
    recorded_at: datetime
    notes: str | None

    model_config = ConfigDict(from_attributes=True)


class SensorHealthEventResponse(BaseModel):
    id: int
    field_id: int
    field_name: str
    sensor_id: str
    reason: str
    delivery_status: dict[str, str]
    created_at: datetime
    resolved_at: datetime | None


class TranslationRequest(BaseModel):
    input: str = Field(min_length=1, max_length=1000)
    source_language_code: Literal["en-IN", "hi-IN", "kn-IN"] = "en-IN"
    target_language_code: Literal["en-IN", "hi-IN", "kn-IN"]


class TranslationResponse(BaseModel):
    translated_text: str


class TranslationBatchRequest(BaseModel):
    texts: dict[str, str] = Field(min_length=1, max_length=60)
    target_language_code: Literal["hi-IN", "kn-IN"]

    @field_validator("texts")
    @classmethod
    def validate_texts(cls, texts: dict[str, str]) -> dict[str, str]:
        if any(
            not key.strip() or not text.strip() or len(text) > 500
            for key, text in texts.items()
        ):
            raise ValueError(
                "Translation text keys and values must be non-empty and "
                "at most 500 characters"
            )
        if sum(len(text) for text in texts.values()) > 8000:
            raise ValueError("Translation batch is too large")
        return texts


class TranslationBatchResponse(BaseModel):
    translated_texts: dict[str, str]


class WeatherResponse(BaseModel):
    location: str
    time: str
    temperature_c: float
    humidity_percent: int
    precipitation_mm: float
    wind_speed_kmh: float
    weather_code: int
    forecast_rainfall_mm: float = 0
    is_stale: bool = False


class IrrigationModelMetrics(BaseModel):
    accuracy_percent: float
    macro_f1_percent: float


class IrrigationScheduleSlot(BaseModel):
    date: str
    time: str
    duration_minutes: int
    volume_liters: float
    reason: str


class IrrigationRecommendationResponse(BaseModel):
    field_id: int
    irrigation_need: Literal["Low", "Medium", "High"]
    model_score_percent: float = Field(ge=0, le=100)
    suggested_window: str
    suggested_action: str
    model_name: str
    dataset_rows: int
    dataset_source: str
    model_evaluations: dict[str, IrrigationModelMetrics]
    warnings: list[str]
    recommended_volume_liters: float
    liters_per_acre: float
    forecast_rainfall_mm: float
    previous_irrigation_mm: float
    schedule_slots: list[IrrigationScheduleSlot]


class IrrigationChatMessage(BaseModel):
    role: Literal["user", "model"]
    content: str = Field(min_length=1, max_length=1000)


class IrrigationAssistantRequest(BaseModel):
    field_id: int = Field(gt=0)
    messages: list[IrrigationChatMessage] = Field(min_length=1, max_length=12)


class IrrigationAssistantResponse(BaseModel):
    answer: str
    field_id: int
    irrigation_need: Literal["Low", "Medium", "High"] | None = None
    recommended_volume_liters: float | None = None


class FieldAlertSettingsUpdate(BaseModel):
    moisture_threshold_percent: float = Field(ge=0, le=100)
    minimum_model_confidence_percent: float = Field(ge=0, le=100)
    sensor_failure_after_hours: int = Field(ge=1, le=168, default=24)
    push_enabled: bool = False
    sms_enabled: bool = False
    email_enabled: bool = False
    supervisor_emails: list[str] = Field(default_factory=list, max_length=10)

    @field_validator("supervisor_emails")
    @classmethod
    def validate_supervisor_emails(cls, values: list[str]) -> list[str]:
        normalized = [value.strip().lower() for value in values if value.strip()]
        email_pattern = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
        if any(not email_pattern.fullmatch(value) for value in normalized):
            raise ValueError("Enter valid supervisor email addresses")
        if len(set(normalized)) != len(normalized):
            raise ValueError("Supervisor email addresses must be unique")
        return normalized

    @model_validator(mode="after")
    def require_supervisor_email_when_enabled(self) -> "FieldAlertSettingsUpdate":
        if self.email_enabled and not self.supervisor_emails:
            raise ValueError("Add a verified supervisor email to enable email alerts")
        return self


class FieldAlertSettingsResponse(FieldAlertSettingsUpdate):
    field_id: int


class BrowserPushKeys(BaseModel):
    p256dh: str = Field(min_length=1, max_length=512)
    auth: str = Field(min_length=1, max_length=512)


class BrowserPushSubscriptionCreate(BaseModel):
    endpoint: HttpUrl
    keys: BrowserPushKeys

    @field_validator("endpoint")
    @classmethod
    def require_https_endpoint(cls, value: HttpUrl) -> HttpUrl:
        if value.scheme != "https":
            raise ValueError("Push subscription endpoint must use HTTPS")
        return value


class BrowserPushSubscriptionDelete(BaseModel):
    endpoint: HttpUrl

    @field_validator("endpoint")
    @classmethod
    def require_https_endpoint(cls, value: HttpUrl) -> HttpUrl:
        if value.scheme != "https":
            raise ValueError("Push subscription endpoint must use HTTPS")
        return value


class IrrigationAlertEventResponse(BaseModel):
    id: int
    field_id: int
    field_name: str
    sensor_reading_id: int
    soil_moisture_percent: float
    irrigation_need: Literal["Low", "Medium", "High", "Unavailable"]
    model_score_percent: float
    trigger_reasons: list[str]
    delivery_status: dict[str, str]
    created_at: datetime
    