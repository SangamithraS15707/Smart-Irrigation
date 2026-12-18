import os
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi import HTTPException
from pywebpush import WebPushException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from alert_service import (
    _deliver_resend_alert_email,
    _send_push,
    _send_sms,
    _send_email,
    evaluate_field_alert,
)
from database import Base
from model import (
    BrowserPushSubscription,
    Farmer,
    Field,
    FieldAlertPreference,
    IrrigationAlertEvent,
    SensorReading,
)
from schemas import WeatherResponse


class AlertServiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(bind=self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.db = self.session_factory()
        farmer = Farmer(
            name="Test Farmer",
            mobile="+911234567890",
            email="farmer@example.com",
            password_hash="test-hash",
        )
        self.db.add(farmer)
        self.db.flush()
        self.farmer = farmer
        field = Field(
            farmer_id=farmer.id,
            farmer_name=farmer.name,
            field_name="North plot",
            location="Test town",
            area_acres=1,
            crop="Wheat",
            growth_stage="Vegetative",
        )
        self.db.add(field)
        self.db.flush()
        self.field = field
        self.reading = SensorReading(
            field_id=field.id,
            sensor_id="sensor-1",
            moisture_percent=42,
        )
        self.db.add(self.reading)
        self.event = IrrigationAlertEvent(
            field_id=field.id,
            sensor_reading_id=self.reading.id,
            soil_moisture_percent=22.5,
            irrigation_need="High",
            model_score_percent=82.5,
            trigger_reasons=["soil moisture threshold reached"],
        )
        self.db.add(
            FieldAlertPreference(
                field_id=field.id,
                moisture_threshold_percent=25,
                minimum_model_confidence_percent=70,
                sms_enabled=True,
                email_enabled=False,
                supervisor_emails=[],
            )
        )
        self.db.commit()

    def tearDown(self) -> None:
        self.db.close()
        self.engine.dispose()

    async def test_supervisor_email_sends_irrigation_alert_through_resend(self) -> None:
        settings = (
            self.db.query(FieldAlertPreference)
            .filter(FieldAlertPreference.field_id == self.field.id)
            .one()
        )
        settings.supervisor_emails = ["supervisor@example.com"]
        response = MagicMock()
        response.raise_for_status.return_value = None
        client = MagicMock()
        client.post = AsyncMock(return_value=response)
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch.dict(
                os.environ,
                {
                    "RESEND_API_KEY": "test-api-key",
                    "RESEND_FROM_EMAIL": "alerts@example.com",
                },
                clear=True,
            ),
            patch("alert_service.httpx.AsyncClient", return_value=client),
        ):
            result = await _send_email(settings, self.field, self.event)

        self.assertEqual(result, "accepted by Resend (1 recipient(s))")
        client.post.assert_awaited_once()
        call = client.post.await_args
        assert call is not None
        self.assertEqual(call.args[0], "https://api.resend.com/emails")
        self.assertEqual(
            call.kwargs["headers"],
            {"Authorization": "Bearer test-api-key"},
        )
        self.assertEqual(call.kwargs["json"]["from"], "alerts@example.com")
        self.assertEqual(call.kwargs["json"]["to"], ["supervisor@example.com"])
        self.assertEqual(
            call.kwargs["json"]["subject"],
            "Irrigation alert: North plot",
        )
        self.assertIn("Soil moisture: 22.5%", call.kwargs["json"]["text"])
        self.assertIn("Estimated irrigation need: High", call.kwargs["json"]["text"])
        self.assertIn(
            "soil moisture threshold reached",
            call.kwargs["json"]["html"],
        )

    async def test_twilio_sends_approved_body_to_registered_mobile(self) -> None:
        client = MagicMock()
        response = MagicMock()
        response.raise_for_status.return_value = None
        client.post = AsyncMock(return_value=response)
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        with (
            patch.dict(
                os.environ,
                {
                    "TWILIO_ACCOUNT_SID": "test-account",
                    "TWILIO_AUTH_TOKEN": "test-token",
                    "TWILIO_FROM_NUMBER": "+15550000000",
                },
                clear=True,
            ),
            patch("alert_service.httpx.AsyncClient", return_value=client),
        ):
            result = await _send_sms(self.farmer)

        self.assertEqual(result, "sent (1)")
        client.post.assert_awaited_once_with(
            "https://api.twilio.com/2010-04-01/Accounts/"
            "test-account/Messages.json",
            auth=("test-account", "test-token"),
            data={
                "To": "+911234567890",
                "From": "+15550000000",
                "Body": "sms_appointment_reminders",
            },
        )

    async def test_twilio_sms_requires_credentials(self) -> None:
        with (
            patch.dict(os.environ, {}, clear=True),
        ):
            result = await _send_sms(self.farmer)

        self.assertEqual(result, "not_configured")

    async def test_resend_email_error_redacts_recipient_and_api_key(self) -> None:
        request = httpx.Request("POST", "https://api.resend.com/emails")
        response = httpx.Response(
            400,
            json={"message": "Delivery failed for supervisor@example.com"},
            request=request,
        )
        error = httpx.HTTPStatusError(
            "Bad Request",
            request=request,
            response=response,
        )
        client = MagicMock()
        client.post = AsyncMock(side_effect=error)
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        with (
            patch.dict(
                os.environ,
                {
                    "RESEND_API_KEY": "test-api-key",
                },
                clear=True,
            ),
            patch("alert_service.httpx.AsyncClient", return_value=client),
        ):
            result = await _deliver_resend_alert_email(
                ["supervisor@example.com"],
                self.field,
                self.event,
            )

        self.assertIn("HTTP 400", result)
        self.assertIn("Resend", result)
        self.assertIn("[redacted]", result)
        self.assertNotIn("supervisor@example.com", result)
        self.assertNotIn("test-api-key", result)

    async def test_web_push_sends_to_farmer_subscription(self) -> None:
        subscription = BrowserPushSubscription(
            farmer_id=self.farmer.id,
            endpoint="https://push.example.test/subscription",
            subscription_keys={"p256dh": "public-key", "auth": "auth-key"},
        )
        self.db.add(subscription)
        self.db.commit()
        settings = (
            self.db.query(FieldAlertPreference)
            .filter(FieldAlertPreference.field_id == self.field.id)
            .one()
        )
        settings.push_enabled = True
        with (
            patch.dict(
                os.environ,
                {
                    "VAPID_PRIVATE_KEY": "test-private-key",
                    "VAPID_SUBJECT": "mailto:test@example.com",
                },
                clear=True,
            ),
            patch("alert_service.webpush") as send_push,
        ):
            result = await _send_push(
                self.db,
                self.farmer,
                self.field,
                self.event,
            )

        self.assertEqual(result, "accepted by Web Push (1 subscription(s))")
        send_push.assert_called_once()
        call = send_push.call_args.kwargs
        self.assertEqual(
            call["subscription_info"],
            {
                "endpoint": "https://push.example.test/subscription",
                "keys": {"p256dh": "public-key", "auth": "auth-key"},
            },
        )
        self.assertEqual(call["vapid_private_key"], "test-private-key")
        self.assertIn("Irrigation alert: North plot", call["data"])

    async def test_web_push_logs_sanitized_provider_error_details(self) -> None:
        subscription = BrowserPushSubscription(
            farmer_id=self.farmer.id,
            endpoint="https://push.example.test/subscription",
            subscription_keys={"p256dh": "public-key", "auth": "auth-key"},
        )
        self.db.add(subscription)
        self.db.commit()
        response = MagicMock()
        response.status_code = 400
        response.text = (
            '{"error":{"code":400,"status":"INVALID_ARGUMENT",'
            '"message":"Invalid request for https://private.example/token"}}'
        )
        with (
            patch.dict(
                os.environ,
                {"VAPID_PRIVATE_KEY": "test-private-key"},
                clear=True,
            ),
            patch(
                "alert_service.webpush",
                side_effect=WebPushException("Bad Request", response=response),
            ),
            self.assertLogs("alert_service", level="WARNING") as captured,
        ):
            result = await _send_push(
                self.db,
                self.farmer,
                self.field,
                self.event,
            )

        self.assertEqual(result, "failed")
        log_message = "\n".join(captured.output)
        self.assertIn("HTTP 400", log_message)
        self.assertIn("INVALID_ARGUMENT", log_message)
        self.assertIn("[url]", log_message)
        self.assertNotIn("https://private.example/token", log_message)

    async def test_resend_alert_email_requires_api_key(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            result = await _deliver_resend_alert_email(
                ["supervisor@example.com"],
                self.field,
                self.event,
            )

        self.assertEqual(result, "not_configured")

    async def test_high_confidence_ml_prediction_triggers_once(self) -> None:
        weather = WeatherResponse(
            location="Test town",
            time="2026-12-04T10:00",
            temperature_c=28,
            humidity_percent=45,
            precipitation_mm=0,
            wind_speed_kmh=4,
            weather_code=0,
        )
        weather_loader = AsyncMock(return_value=weather)
        with (
            patch(
                "alert_service.predict_irrigation_need",
                return_value={
                    "irrigation_need": "High",
                    "model_score_percent": 82.5,
                },
            ),
            patch(
                "alert_service._deliver_channels",
                new_callable=AsyncMock,
                return_value={"sms": "disabled", "email": "disabled"},
            ) as deliver,
        ):
            event = await evaluate_field_alert(
                self.db,
                self.field.id,
                self.reading.id,
                weather_loader,
            )
            duplicate = await evaluate_field_alert(
                self.db,
                self.field.id,
                self.reading.id,
                weather_loader,
            )

        self.assertIsNotNone(event)
        assert event is not None
        self.assertEqual(event.irrigation_need, "High")
        self.assertEqual(event.trigger_reasons, ["high ML irrigation need"])
        self.assertEqual(event.delivery_status["sms"], "disabled")
        self.assertIsNone(duplicate)
        self.assertEqual(deliver.await_count, 1)

    async def test_critically_high_moisture_records_overwatering_alert(self) -> None:
        self.reading.moisture_percent = 95
        self.db.commit()
        weather = WeatherResponse(
            location="Test town",
            time="2026-12-04T10:00",
            temperature_c=28,
            humidity_percent=45,
            precipitation_mm=0,
            wind_speed_kmh=4,
            weather_code=0,
        )
        with (
            patch(
                "alert_service.predict_irrigation_need",
                return_value={
                    "irrigation_need": "Medium",
                    "model_score_percent": 82.5,
                },
            ),
            patch(
                "alert_service._deliver_channels",
                new_callable=AsyncMock,
                return_value={"sms": "disabled", "email": "disabled"},
            ),
        ):
            event = await evaluate_field_alert(
                self.db,
                self.field.id,
                self.reading.id,
                AsyncMock(return_value=weather),
            )

        self.assertIsNotNone(event)
        assert event is not None
        self.assertIn(
            "soil moisture is critically high; check for overwatering",
            event.trigger_reasons,
        )

    async def test_moisture_threshold_triggers_even_when_weather_is_unavailable(self) -> None:
        self.reading.moisture_percent = 20
        self.db.commit()
        with (
            patch(
                "alert_service.predict_irrigation_need",
                side_effect=AssertionError("model should not run after weather failure"),
            ),
            patch(
                "alert_service._deliver_channels",
                new_callable=AsyncMock,
                return_value={"sms": "disabled", "email": "disabled"},
            ),
        ):
            event = await evaluate_field_alert(
                self.db,
                self.field.id,
                self.reading.id,
                AsyncMock(
                    side_effect=HTTPException(
                        status_code=502,
                        detail="Weather service is currently unavailable",
                    )
                ),
            )

        self.assertIsNotNone(event)
        assert event is not None
        self.assertEqual(event.irrigation_need, "Unavailable")
        self.assertIn("soil moisture threshold reached", event.trigger_reasons)
        self.assertEqual(
            event.delivery_status["ml_evaluation"],
            "unavailable: Weather service is currently unavailable",
        )

    async def test_non_alerting_prediction_does_not_send_notifications(self) -> None:
        weather_loader = AsyncMock(
            return_value=WeatherResponse(
                location="Test town",
                time="2026-12-04T10:00",
                temperature_c=28,
                humidity_percent=45,
                precipitation_mm=0,
                wind_speed_kmh=4,
                weather_code=0,
            )
        )
        with (
            patch(
                "alert_service.predict_irrigation_need",
                return_value={
                    "irrigation_need": "Medium",
                    "model_score_percent": 82.5,
                },
            ),
            patch(
                "alert_service._deliver_channels",
                new_callable=AsyncMock,
            ) as deliver,
        ):
            event = await evaluate_field_alert(
                self.db,
                self.field.id,
                self.reading.id,
                weather_loader,
            )

        self.assertIsNone(event)
        deliver.assert_not_awaited()
        self.assertEqual(self.db.query(IrrigationAlertEvent).count(), 0)


if __name__ == "__main__":
    unittest.main()
