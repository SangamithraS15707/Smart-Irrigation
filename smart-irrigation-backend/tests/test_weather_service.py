import asyncio
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi import HTTPException

from main import fetch_weather, weather_cache


class WeatherServiceTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        weather_cache.clear()

    async def test_upstream_http_error_is_logged_without_location_details(self) -> None:
        request = httpx.Request(
            "GET",
            "https://api.open-meteo.com/v1/forecast",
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
        self.assertIn("Weather forecast request returned HTTP 503", captured.output[0])
        self.assertNotIn("Private field", captured.output[0])
        self.assertNotIn("8.78", captured.output[0])

    async def test_reuses_weather_from_the_fifteen_minute_cache(self) -> None:
        request = httpx.Request(
            "GET",
            "https://api.open-meteo.com/v1/forecast",
        )
        response = httpx.Response(
            200,
            request=request,
            json={
                "current": {
                    "time": "2026-12-17T20:00",
                    "temperature_2m": 25,
                    "relative_humidity_2m": 79,
                    "precipitation": 0,
                    "wind_speed_10m": 6.6,
                    "weather_code": 3,
                },
                "hourly": {
                    "time": ["2026-12-17T20:00"],
                    "precipitation": [0],
                },
            },
        )
        client = MagicMock()
        client.get = AsyncMock(return_value=response)
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch("main.httpx.AsyncClient", return_value=async_client),
            patch("main.monotonic", return_value=100),
        ):
            first, second = await asyncio.gather(
                fetch_weather("Field", 8.78, 77.61),
                fetch_weather("Field", 8.78, 77.61),
            )

        self.assertEqual(first.temperature_c, 25)
        self.assertFalse(first.is_stale)
        self.assertEqual(second.temperature_c, 25)
        client.get.assert_awaited_once()

    async def test_429_uses_cached_weather_and_marks_it_stale(self) -> None:
        request = httpx.Request(
            "GET",
            "https://api.open-meteo.com/v1/forecast",
        )
        success = httpx.Response(
            200,
            request=request,
            json={
                "current": {
                    "time": "2026-12-17T20:00",
                    "temperature_2m": 25,
                    "relative_humidity_2m": 79,
                    "precipitation": 0,
                    "wind_speed_10m": 6.6,
                    "weather_code": 3,
                },
                "hourly": {
                    "time": ["2026-12-17T20:00"],
                    "precipitation": [0],
                },
            },
        )
        rate_limited = httpx.Response(429, request=request, text="rate limited")
        client = MagicMock()
        client.get = AsyncMock(side_effect=[success, rate_limited])
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch("main.httpx.AsyncClient", return_value=async_client),
            patch("main.monotonic", side_effect=[100, 1001, 1001, 1001]),
            self.assertLogs("main", level="WARNING") as captured,
        ):
            first = await fetch_weather("Field", 8.78, 77.61)
            second = await fetch_weather("Field", 8.78, 77.61)

        self.assertFalse(first.is_stale)
        self.assertTrue(second.is_stale)
        self.assertEqual(second.temperature_c, 25)
        self.assertTrue(
            any("serving cached forecast" in message for message in captured.output)
        )
