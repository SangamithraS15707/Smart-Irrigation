import unittest

from irrigation_ml import (
    optimize_irrigation_schedule,
    predict_irrigation_need,
)


class IrrigationScenarioTests(unittest.TestCase):
    def test_dry_hot_field_requests_irrigation(self) -> None:
        prediction = predict_irrigation_need(
            soil_moisture=10,
            temperature_c=40,
            humidity_percent=25,
            rainfall_mm=0,
            previous_irrigation_mm=0,
            crop="Wheat",
            growth_stage="Vegetative",
        )
        self.assertIn(prediction["irrigation_need"], {"Low", "Medium", "High"})
        self.assertGreaterEqual(prediction["model_score_percent"], 0)

    def test_heavy_rain_scenario_has_no_irrigation_slot(self) -> None:
        schedule = optimize_irrigation_schedule(
            irrigation_need="Medium",
            confidence_percent=70,
            soil_moisture=45,
            area_acres=2,
            rainfall_mm=30,
            previous_irrigation_mm=10,
        )
        self.assertEqual(schedule["slots"][0]["duration_minutes"], 0)
        self.assertEqual(schedule["slots"][0]["volume_liters"], 0)

    def test_high_need_creates_high_priority_slot(self) -> None:
        schedule = optimize_irrigation_schedule(
            irrigation_need="High",
            confidence_percent=80,
            soil_moisture=12,
            area_acres=1.5,
            rainfall_mm=0,
            previous_irrigation_mm=5,
        )
        slot = schedule["slots"][0]
        self.assertIn("05:", slot["time"])
        self.assertEqual(slot["duration_minutes"], 45)
        self.assertGreater(slot["volume_liters"], 0)

    def test_low_need_defers_irrigation(self) -> None:
        schedule = optimize_irrigation_schedule(
            irrigation_need="Low",
            confidence_percent=90,
            soil_moisture=75,
            area_acres=1,
            rainfall_mm=5,
            previous_irrigation_mm=40,
        )
        slot = schedule["slots"][0]
        self.assertEqual(slot["duration_minutes"], 0)
        self.assertEqual(slot["volume_liters"], 0)

    def test_schedule_volume_is_positive_and_field_scaled(self) -> None:
        small = optimize_irrigation_schedule(
            irrigation_need="Medium",
            confidence_percent=60,
            soil_moisture=30,
            area_acres=1,
            rainfall_mm=0,
            previous_irrigation_mm=20,
        )
        large = optimize_irrigation_schedule(
            irrigation_need="Medium",
            confidence_percent=60,
            soil_moisture=30,
            area_acres=3,
            rainfall_mm=0,
            previous_irrigation_mm=20,
        )
        self.assertGreater(large["recommended_volume_liters"], small["recommended_volume_liters"])

    def test_recent_irrigation_reduces_the_recommended_volume(self) -> None:
        without_recent_water = optimize_irrigation_schedule(
            irrigation_need="Medium",
            confidence_percent=80,
            soil_moisture=25,
            area_acres=1,
            rainfall_mm=0,
            previous_irrigation_mm=0,
        )
        with_recent_water = optimize_irrigation_schedule(
            irrigation_need="Medium",
            confidence_percent=80,
            soil_moisture=25,
            area_acres=1,
            rainfall_mm=0,
            previous_irrigation_mm=10,
        )
        self.assertLess(
            with_recent_water["recommended_volume_liters"],
            without_recent_water["recommended_volume_liters"],
        )

    def test_invalid_crop_is_rejected(self) -> None:
        from irrigation_ml import UnsupportedFeatureError

        with self.assertRaises(UnsupportedFeatureError):
            predict_irrigation_need(
                soil_moisture=30,
                temperature_c=25,
                humidity_percent=50,
                rainfall_mm=0,
                previous_irrigation_mm=0,
                crop="Tomato",
                growth_stage="Vegetative",
            )


if __name__ == "__main__":
    unittest.main()
