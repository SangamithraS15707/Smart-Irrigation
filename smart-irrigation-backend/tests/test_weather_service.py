import unittest
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi import HTTPException

from main import fetch_weather


class WeatherServiceTests(unittest.IsolatedAsyncioTestCase):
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
        self.assertIn("forecast request returned HTTP 503", captured.output[0])
        self.assertNotIn("Private field", captured.output[0])
        self.assertNotIn("8.78", captured.output[0])
