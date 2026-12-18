import asyncio
import os
import unittest
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi import HTTPException

from main import fetch_weather, weather_cache


class WeatherServiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        weather_cache.clear()
        api_key_patcher = patch.dict(
            os.environ,
            {"OPENWEATHERMAP_API_KEY": "test-api-key"},
        )
        api_key_patcher.start()
        self.addCleanup(api_key_patcher.stop)

    async def test_weather_requires_openweathermap_api_key(self) -> None:
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(HTTPException) as raised:
                await fetch_weather("Field", 8.78, 77.61)

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.detail, "Weather service is not configured")

    async def test_upstream_http_error_is_logged_without_location_details(self) -> None:
        request = httpx.Request(
            "GET",
            "https://api.openweathermap.org/data/2.5/weather",
        )
        response = httpx.Response(503, request=request)
        client = MagicMock()
        client.get = AsyncMock(return_value=response)
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch("main.httpx.AsyncClient", return_value=async_client),
            self.assertLogs("main", level="WARNING") as captured,
        ):
            with self.assertRaises(HTTPException) as raised:
                await fetch_weather("Private field", 8.78, 77.61)

        self.assertEqual(raised.exception.status_code, 502)
        self.assertEqual(
            raised.exception.detail,
            "Weather service is currently unavailable",
        )
        self.assertIn("Weather current weather request returned HTTP 503", captured.output[0])
        self.assertNotIn("Private field", captured.output[0])
        self.assertNotIn("8.78", captured.output[0])

    async def test_reuses_weather_from_the_fifteen_minute_cache(self) -> None:
        current_timestamp = int(
            datetime(2026, 12, 17, 20, 0, tzinfo=timezone.utc).timestamp()
        )
        current_response = httpx.Response(
            200,
            request=httpx.Request(
                "GET",
                "https://api.openweathermap.org/data/2.5/weather",
            ),
            json={
                "dt": current_timestamp,
                "coord": {"lat": 8.78, "lon": 77.61},
                "name": "Field",
                "main": {"temp": 25, "humidity": 79},
                "rain": {"1h": 0.2},
                "wind": {"speed": 1.833333},
                "weather": [{"id": 500}],
            },
        )
        forecast_response = httpx.Response(
            200,
            request=httpx.Request(
                "GET",
                "https://api.openweathermap.org/data/2.5/forecast",
            ),
            json={
                "list": [
                    {
                        "dt": current_timestamp + 3 * 60 * 60,
                        "rain": {"3h": 2.5},
                    },
                    {"dt": current_timestamp + 6 * 60 * 60},
                    {
                        "dt": current_timestamp + 25 * 60 * 60,
                        "rain": {"3h": 8},
                    },
                ],
            },
        )
        client = MagicMock()
        client.get = AsyncMock(side_effect=[current_response, forecast_response])
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch("main.httpx.AsyncClient", return_value=async_client),
            patch("main.monotonic", return_value=100),
        ):
            first, second = await asyncio.gather(
                fetch_weather("Field", None, None),
                fetch_weather("Field", None, None),
            )

        self.assertEqual(first.temperature_c, 25)
        self.assertEqual(first.humidity_percent, 79)
        self.assertEqual(first.precipitation_mm, 0.2)
        self.assertAlmostEqual(first.wind_speed_kmh, 6.6, places=5)
        self.assertEqual(first.weather_code, 61)
        self.assertEqual(first.forecast_rainfall_mm, 2.5)
        self.assertFalse(first.is_stale)
        self.assertEqual(second.temperature_c, 25)
        self.assertEqual(len(client.get.await_args_list), 2)
        self.assertEqual(client.get.await_args_list[0].kwargs["params"]["q"], "Field")
        forecast_params = client.get.await_args_list[1].kwargs["params"]
        self.assertEqual(forecast_params["lat"], 8.78)
        self.assertEqual(forecast_params["lon"], 77.61)

    async def test_429_uses_cached_weather_and_marks_it_stale(self) -> None:
        current_timestamp = int(
            datetime(2026, 12, 17, 20, 0, tzinfo=timezone.utc).timestamp()
        )
        current_request = httpx.Request(
            "GET",
            "https://api.openweathermap.org/data/2.5/weather",
        )
        current_response = httpx.Response(
            200,
            request=current_request,
            json={
                "dt": current_timestamp,
                "coord": {"lat": 8.78, "lon": 77.61},
                "name": "Field",
                "main": {"temp": 25, "humidity": 79},
                "wind": {"speed": 1.833333},
                "weather": [{"id": 800}],
            },
        )
        forecast_request = httpx.Request(
            "GET",
            "https://api.openweathermap.org/data/2.5/forecast",
        )
        forecast_response = httpx.Response(
            200,
            request=forecast_request,
            json={
                "list": [
                    {"dt": current_timestamp + 3 * 60 * 60, "rain": {"3h": 0}},
                ],
            },
        )
        rate_limited = httpx.Response(
            429,
            request=forecast_request,
            json={
                "cod": "429",
                "message": "Request quota exceeded for test-api-key",
            },
        )
        client = MagicMock()
        client.get = AsyncMock(
            side_effect=[
                current_response,
                forecast_response,
                current_response,
                rate_limited,
            ],
        )
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)
        now = [100]

        with (
            patch("main.httpx.AsyncClient", return_value=async_client),
            patch("main.monotonic", side_effect=lambda: now[0]),
            self.assertLogs("main", level="WARNING") as captured,
        ):
            first = await fetch_weather("Field", None, None)
            now[0] = 1001
            second = await fetch_weather("Field", None, None)

        self.assertFalse(first.is_stale)
        self.assertTrue(second.is_stale)
        self.assertEqual(second.temperature_c, 25)
        self.assertTrue(
            any("serving cached forecast" in message for message in captured.output)
        )
        self.assertTrue(
            any("provider code 429" in message for message in captured.output)
        )
        self.assertTrue(
            any("[redacted]" in message for message in captured.output)
        )
        self.assertNotIn("test-api-key", "\n".join(captured.output))
