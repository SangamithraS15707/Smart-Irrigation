import os
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from database import Base, get_db
from main import app, get_current_farmer, recent_irrigation_depth_mm
from model import (
    BrowserPushSubscription,
    Farmer,
    Field,
    FieldAlertPreference,
    IrrigationRecord,
    SensorHealthEvent,
    SensorReading,
)
from schemas import WeatherResponse


class FieldManagementTests(unittest.TestCase):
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
            self.farmer_id = farmer.id
            field = Field(
                farmer_id=farmer.id,
                farmer_name=farmer.name,
                field_name="North plot",
                location="Test town",
                area_acres=1.5,
                crop="Wheat",
                growth_stage="Vegetative",
            )
            db.add(field)
            db.flush()
            self.field_id = field.id
            db.add(
                SensorReading(
                    field_id=field.id,
                    sensor_id="sensor-1",
                    moisture_percent=42,
                )
            )
            db.commit()

        def override_get_db():
            with self.session_factory() as db:
                yield db

        def override_current_farmer():
            return Farmer(
                id=self.farmer_id,
                name="Test Farmer",
                mobile="+911234567890",
                email="test@example.com",
                password_hash="test-hash",
            )

        app.dependency_overrides[get_db] = override_get_db
        app.dependency_overrides[get_current_farmer] = override_current_farmer
        self.client = TestClient(app)

    def tearDown(self) -> None:
        self.client.close()
        app.dependency_overrides.clear()
        self.engine.dispose()

    def test_registration_requires_and_saves_email_for_alerts(self) -> None:
        payload = {
            "name": "New Farmer",
            "mobile": "9876543210",
            "email": "  Farmer.Alert@Example.com ",
            "password": "safe-test-password",
        }
        response = self.client.post("/auth/register", json=payload)
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["email"], "farmer.alert@example.com")

        payload["name"] = "Second Farmer"
        payload["mobile"] = "9876543211"
        duplicate_email = self.client.post("/auth/register", json=payload)
        self.assertEqual(duplicate_email.status_code, 409)
        self.assertEqual(
            duplicate_email.json()["detail"],
            "Email address already registered",
        )

    def test_registration_requires_an_email_address(self) -> None:
        response = self.client.post(
            "/auth/register",
            json={
                "name": "New Farmer",
                "mobile": "9876543210",
                "password": "safe-test-password",
            },
        )
        self.assertEqual(response.status_code, 422)

    def test_existing_farmer_can_add_email_for_alerts(self) -> None:
        response = self.client.put(
            "/auth/me/email",
            json={"email": "  field.owner@example.com "},
        )
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["email"], "field.owner@example.com")

    def test_existing_farmer_cannot_claim_another_account_email(self) -> None:
        with self.session_factory() as db:
            db.add(
                Farmer(
                    name="Other Farmer",
                    mobile="+911234567891",
                    email="taken@example.com",
                    password_hash="test-hash",
                )
            )
            db.commit()

        with self.session_factory() as db:
            farmer = db.get(Farmer, self.farmer_id)
            assert farmer is not None
            farmer.email = "old@example.com"
            db.commit()

        response = self.client.put(
            "/auth/me/email",
            json={"email": "taken@example.com"},
        )
        self.assertEqual(response.status_code, 409)

    def test_update_field_and_reject_unsupported_crop(self) -> None:
        payload = {
            "field_name": "South plot",
            "location": "New town",
            "latitude": None,
            "longitude": None,
            "area_acres": 2.0,
            "crop": "Rice",
            "growth_stage": "Flowering",
            "photo_url": None,
        }
        response = self.client.put(f"/fields/{self.field_id}", json=payload)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["field_name"], "South plot")
        self.assertEqual(response.json()["crop"], "Rice")

        payload["crop"] = "Tomato"
        response = self.client.put(f"/fields/{self.field_id}", json=payload)
        self.assertEqual(response.status_code, 422)

    def test_create_field_rejects_duplicate_name_ignoring_case_and_whitespace(self) -> None:
        response = self.client.post(
            "/fields",
            json={
                "field_name": "  NORTH PLOT ",
                "location": "Another town",
                "area_acres": 2.0,
                "crop": "Rice",
                "growth_stage": "Seedling",
            },
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            response.json()["detail"],
            "A field with this name already exists.",
        )

    def test_update_field_rejects_another_field_name_but_allows_its_own_name(self) -> None:
        unchanged_name = {
            "field_name": "North plot",
            "location": "Test town",
            "area_acres": 1.5,
            "crop": "Wheat",
            "growth_stage": "Vegetative",
        }
        same_field_response = self.client.put(
            f"/fields/{self.field_id}",
            json=unchanged_name,
        )
        self.assertEqual(same_field_response.status_code, 200)

        second_field = self.client.post(
            "/fields",
            json={
                **unchanged_name,
                "field_name": "South plot",
            },
        )
        self.assertEqual(second_field.status_code, 201)
        duplicate_response = self.client.put(
            f"/fields/{second_field.json()['id']}",
            json={
                **unchanged_name,
                "field_name": " NORTH PLOT ",
            },
        )

        self.assertEqual(duplicate_response.status_code, 409)

    def test_irrigation_records_are_saved_and_listed_for_owned_fields(self) -> None:
        response = self.client.post(
            f"/fields/{self.field_id}/irrigations",
            json={"volume_liters": 1200, "notes": "Drip irrigation"},
        )
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()["volume_liters"], 1200)
        self.assertEqual(response.json()["notes"], "Drip irrigation")

        history = self.client.get(f"/irrigations?field_id={self.field_id}")
        self.assertEqual(history.status_code, 200)
        self.assertEqual(len(history.json()), 1)

    def test_field_csv_report_includes_sensor_and_irrigation_history(self) -> None:
        self.client.post(
            f"/fields/{self.field_id}/irrigations",
            json={"volume_liters": 800, "notes": "Morning watering"},
        )

        response = self.client.get(f"/fields/{self.field_id}/report.csv")

        self.assertEqual(response.status_code, 200)
        self.assertIn("text/csv", response.headers["content-type"])
        self.assertIn("sensor-1", response.text)
        self.assertIn("Morning watering", response.text)

    def test_recent_irrigation_records_are_converted_to_millimeters(self) -> None:
        liters_for_one_mm = 1.5 * 4046.8564224
        with self.session_factory() as db:
            db.add(
                IrrigationRecord(
                    field_id=self.field_id,
                    volume_liters=liters_for_one_mm,
                    recorded_at=datetime.now(timezone.utc),
                )
            )
            db.commit()
            field = db.get(Field, self.field_id)
            assert field is not None
            irrigation_depth = recent_irrigation_depth_mm(db, field)

        self.assertAlmostEqual(irrigation_depth, 1.0, places=5)

    def test_delete_field_removes_its_sensor_readings(self) -> None:
        response = self.client.delete(f"/fields/{self.field_id}")
        self.assertEqual(response.status_code, 204)

        with self.session_factory() as db:
            self.assertIsNone(db.get(Field, self.field_id))
            self.assertEqual(
                db.query(SensorReading)
                .filter(SensorReading.field_id == self.field_id)
                .count(),
                0,
            )

    def test_field_cannot_be_edited_by_another_farmer(self) -> None:
        with self.session_factory() as db:
            field = db.get(Field, self.field_id)
            assert field is not None
            field.farmer_id = self.farmer_id + 1
            db.commit()

        response = self.client.put(
            f"/fields/{self.field_id}",
            json={
                "field_name": "Changed",
                "location": "Changed",
                "area_acres": 1,
                "crop": "Wheat",
                "growth_stage": "Vegetative",
            },
        )
        self.assertEqual(response.status_code, 404)

    def test_alert_settings_are_per_field_and_validate_thresholds(self) -> None:
        defaults = self.client.get(
            f"/fields/{self.field_id}/alert-settings"
        )
        self.assertEqual(defaults.status_code, 200)
        self.assertEqual(defaults.json()["moisture_threshold_percent"], 25)
        self.assertEqual(defaults.json()["sensor_failure_after_hours"], 24)
        self.assertFalse(defaults.json()["sms_enabled"])
        self.assertFalse(defaults.json()["push_enabled"])
        self.assertNotIn("web_push_enabled", defaults.json())

        payload = {
            "moisture_threshold_percent": 31.5,
            "minimum_model_confidence_percent": 72,
            "sensor_failure_after_hours": 48,
            "push_enabled": True,
            "sms_enabled": True,
            "email_enabled": True,
            "supervisor_emails": ["Supervisor@example.com"],
        }
        saved = self.client.put(
            f"/fields/{self.field_id}/alert-settings",
            json=payload,
        )
        self.assertEqual(saved.status_code, 200)
        self.assertEqual(saved.json()["supervisor_emails"], ["supervisor@example.com"])
        self.assertEqual(saved.json()["sensor_failure_after_hours"], 48)
        self.assertTrue(saved.json()["push_enabled"])
        self.assertTrue(saved.json()["sms_enabled"])
        self.assertNotIn("web_push_enabled", saved.json())
        with self.session_factory() as db:
            settings = (
                db.query(FieldAlertPreference)
                .filter(FieldAlertPreference.field_id == self.field_id)
                .one()
            )
            self.assertTrue(settings.push_enabled)

    def test_browser_push_subscription_is_owned_by_authenticated_farmer(self) -> None:
        rejected = self.client.post(
            "/push/subscriptions",
            json={
                "endpoint": "http://push.example.test/subscription",
                "keys": {"p256dh": "public-key", "auth": "auth-key"},
            },
        )
        self.assertEqual(rejected.status_code, 422)

        payload = {
            "endpoint": "https://push.example.test/subscription",
            "keys": {"p256dh": "public-key", "auth": "auth-key"},
        }
        created = self.client.post("/push/subscriptions", json=payload)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json()["status"], "subscribed")
        with self.session_factory() as db:
            subscription = db.query(BrowserPushSubscription).one()
            self.assertEqual(subscription.farmer_id, self.farmer_id)
            self.assertEqual(subscription.subscription_keys, payload["keys"])

        removed = self.client.request(
            "DELETE",
            "/push/subscriptions",
            json={"endpoint": payload["endpoint"]},
        )
        self.assertEqual(removed.status_code, 200)
        with self.session_factory() as db:
            self.assertEqual(db.query(BrowserPushSubscription).count(), 0)

        payload["moisture_threshold_percent"] = 101
        invalid = self.client.put(
            f"/fields/{self.field_id}/alert-settings",
            json=payload,
        )
        self.assertEqual(invalid.status_code, 422)

    def test_email_alerts_require_a_supervisor_address(self) -> None:
        response = self.client.put(
            f"/fields/{self.field_id}/alert-settings",
            json={
                "moisture_threshold_percent": 25,
                "minimum_model_confidence_percent": 60,
                "sms_enabled": False,
                "email_enabled": True,
                "supervisor_emails": [],
            },
        )
        self.assertEqual(response.status_code, 422)

    def test_sarvam_batch_endpoint_translates_dashboard_copy(self) -> None:
        client = MagicMock()

        async def translate(url, headers, json):
            response = MagicMock()
            response.raise_for_status.return_value = None
            response.json.return_value = {
                "translated_text": f"translated:{json['input']}",
            }
            return response

        client.post = AsyncMock(side_effect=translate)
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}),
            patch("main.httpx.AsyncClient", return_value=client),
        ):
            response = self.client.post(
                "/translate/batch",
                json={
                    "texts": {"dashboard": "Dashboard", "fields": "My fields"},
                    "target_language_code": "hi-IN",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["translated_texts"],
            {
                "dashboard": "translated:Dashboard",
                "fields": "translated:My fields",
            },
        )
        self.assertEqual(client.post.await_count, 2)
        self.assertTrue(
            all(
                call.kwargs["headers"]["api-subscription-key"] == "test-key"
                for call in client.post.await_args_list
            )
        )

    def test_sensor_health_history_returns_owned_field_events(self) -> None:
        with self.session_factory() as db:
            db.add(
                SensorHealthEvent(
                    field_id=self.field_id,
                    sensor_id="sensor-1",
                    reason="No readings received",
                    delivery_status={},
                )
            )
            db.commit()

        response = self.client.get("/alerts/sensor-health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.json()), 1)
        self.assertEqual(response.json()[0]["field_name"], "North plot")
        self.assertIsNone(response.json()[0]["resolved_at"])

    def test_push_subscription_routes_are_registered(self) -> None:
        paths = self.client.get("/openapi.json").json()["paths"]

        self.assertIn("/push/subscriptions", paths)
        self.assertIn("post", paths["/push/subscriptions"])
        self.assertIn("delete", paths["/push/subscriptions"])

    def test_sarvam_batch_endpoint_reports_upstream_status_safely(self) -> None:
        client = MagicMock()
        response = MagicMock()
        response.raise_for_status.side_effect = httpx.HTTPStatusError(
            "Unauthorized",
            request=httpx.Request("POST", "https://api.sarvam.ai/translate"),
            response=httpx.Response(401),
        )
        client.post = AsyncMock(return_value=response)
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}),
            patch("main.httpx.AsyncClient", return_value=client),
        ):
            result = self.client.post(
                "/translate/batch",
                json={
                    "texts": {"dashboard": "Dashboard"},
                    "target_language_code": "hi-IN",
                },
            )

        self.assertEqual(result.status_code, 502)
        self.assertEqual(
            result.json()["detail"],
            "Sarvam translation service returned HTTP 401",
        )

    def test_sarvam_batch_endpoint_retries_rate_limited_translation(self) -> None:
        client = MagicMock()
        request = httpx.Request("POST", "https://api.sarvam.ai/translate")
        rate_limited = httpx.Response(
            429,
            headers={"Retry-After": "0"},
            request=request,
        )
        translated = httpx.Response(
            200,
            json={"translated_text": "translated:Dashboard"},
            request=request,
        )
        client.post = AsyncMock(side_effect=[rate_limited, translated])
        client.__aenter__ = AsyncMock(return_value=client)
        client.__aexit__ = AsyncMock(return_value=None)
        with (
            patch.dict(os.environ, {"SARVAM_API_KEY": "test-key"}),
            patch("main.httpx.AsyncClient", return_value=client),
        ):
            result = self.client.post(
                "/translate/batch",
                json={
                    "texts": {"dashboard": "Dashboard"},
                    "target_language_code": "hi-IN",
                },
            )

        self.assertEqual(result.status_code, 200)
        self.assertEqual(
            result.json()["translated_texts"],
            {"dashboard": "translated:Dashboard"},
        )
        self.assertEqual(client.post.await_count, 2)

    def test_sensor_reading_queues_alert_check_when_a_channel_is_enabled(self) -> None:
        with self.session_factory() as db:
            db.add(
                FieldAlertPreference(
                    field_id=self.field_id,
                    moisture_threshold_percent=25,
                    minimum_model_confidence_percent=60,
                    sms_enabled=True,
                )
            )
            db.commit()

        with patch("main.run_alert_evaluation", new_callable=AsyncMock) as evaluate:
            response = self.client.post(
                "/sensors/readings",
                json={
                    "field_id": self.field_id,
                    "sensor_id": "sensor-2",
                    "moisture_percent": 20,
                },
            )

        self.assertEqual(response.status_code, 201)
        evaluate.assert_awaited_once_with(self.field_id, response.json()["id"])

    def test_irrigation_recommendation_uses_sensor_and_weather_data(self) -> None:
        weather = WeatherResponse(
            location="Test town",
            time="2026-11-19T12:00",
            temperature_c=28,
            humidity_percent=60,
            precipitation_mm=0,
            wind_speed_kmh=4,
            weather_code=0,
        )
        with patch("main.fetch_weather", new_callable=AsyncMock) as fetch_weather:
            fetch_weather.return_value = weather
            response = self.client.get(
                f"/fields/{self.field_id}/irrigation-recommendation"
            )

        self.assertEqual(response.status_code, 200)
        recommendation = response.json()
        self.assertIn(recommendation["irrigation_need"], {"Low", "Medium", "High"})
        self.assertEqual(recommendation["dataset_rows"], 10_000)
        self.assertIn(recommendation["model_name"], recommendation["model_evaluations"])
        self.assertGreaterEqual(recommendation["recommended_volume_liters"], 0)
        self.assertGreaterEqual(len(recommendation["schedule_slots"]), 1)
        fetch_weather.assert_awaited_once()

    def test_irrigation_assistant_answers_multiple_field_questions(self) -> None:
        weather = WeatherResponse(
            location="Test town",
            time="2026-11-19T12:00",
            temperature_c=28,
            humidity_percent=60,
            precipitation_mm=0,
            wind_speed_kmh=4,
            weather_code=0,
        )
        questions = (
            "How much water should I use?",
            "When should irrigation happen?",
            "What is the soil moisture situation?",
            "How is the rain forecast?",
        )

        with (
            patch("main.fetch_weather", new_callable=AsyncMock) as fetch_weather,
            patch(
                "main.generate_gemini_field_answer",
                new_callable=AsyncMock,
                return_value="The field is currently moderately dry.",
            ) as generate_answer,
        ):
            fetch_weather.return_value = weather
            for question in questions:
                response = self.client.post(
                    "/irrigation-assistant",
                    json={
                        "field_id": self.field_id,
                        "messages": [{"role": "user", "content": question}],
                    },
                )
                self.assertEqual(response.status_code, 200)
                payload = response.json()
                self.assertEqual(payload["answer"], "The field is currently moderately dry.")
                self.assertIn(payload["irrigation_need"], {"Low", "Medium", "High"})
            self.assertEqual(generate_answer.await_count, len(questions))

    def test_irrigation_assistant_requires_a_reading(self) -> None:
        with self.session_factory() as db:
            db.query(SensorReading).filter(
                SensorReading.field_id == self.field_id
            ).delete(synchronize_session=False)
            db.commit()

        with (
            patch("main.fetch_weather", new_callable=AsyncMock) as fetch_weather,
            patch(
                "main.generate_gemini_field_answer",
                new_callable=AsyncMock,
                return_value="There is no soil moisture reading for this field yet.",
            ),
        ):
            fetch_weather.return_value = WeatherResponse(
                location="Test town",
                time="2026-11-19T12:00",
                temperature_c=28,
                humidity_percent=60,
                precipitation_mm=0,
                wind_speed_kmh=4,
                weather_code=0,
            )
            response = self.client.post(
                "/irrigation-assistant",
                json={
                    "field_id": self.field_id,
                    "messages": [
                        {"role": "user", "content": "How much water should I use?"}
                    ],
                },
            )
        self.assertEqual(response.status_code, 200)
        self.assertIn("no soil moisture reading", response.json()["answer"].lower())


if __name__ == "__main__":
    unittest.main()
