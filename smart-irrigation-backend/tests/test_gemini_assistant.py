import os
import unittest
from unittest.mock import AsyncMock, MagicMock, patch

from fastapi import HTTPException
import httpx

from main import generate_gemini_field_answer
from schemas import IrrigationChatMessage


class GeminiAssistantTests(unittest.IsolatedAsyncioTestCase):
    async def test_sends_field_context_and_conversation_to_gemini(self) -> None:
        response = MagicMock()
        response.json.return_value = {
            "status": "completed",
            "steps": [
                {
                    "type": "model_output",
                    "content": [
                        {
                            "type": "text",
                            "text": "Check the moisture again tomorrow.",
                        }
                    ],
                }
            ]
        }
        client = MagicMock()
        client.post = AsyncMock(return_value=response)
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch.dict(
                os.environ,
                {"GEMINI_API_KEY": "test-key", "GEMINI_MODEL": ""},
            ),
            patch("main.httpx.AsyncClient", return_value=async_client),
        ):
            answer = await generate_gemini_field_answer(
                [
                    IrrigationChatMessage(
                        role="user",
                        content="Should I irrigate?",
                    )
                ],
                {"field": {"name": "North plot"}, "soil_moisture_percent": 24},
            )

        self.assertEqual(answer, "Check the moisture again tomorrow.")
        request = client.post.await_args
        self.assertEqual(
            request.args[0],
            "https://generativelanguage.googleapis.com/v1beta/interactions",
        )
        self.assertEqual(request.kwargs["headers"]["x-goog-api-key"], "test-key")
        self.assertEqual(
            request.kwargs["json"]["model"],
            "gemini-3.1-flash-lite",
        )
        self.assertFalse(request.kwargs["json"]["store"])
        first_message = request.kwargs["json"]["input"][0]["content"][0]["text"]
        self.assertIn("North plot", first_message)
        self.assertIn("Should I irrigate?", first_message)

    async def test_missing_api_key_returns_configuration_error(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}):
            with self.assertRaises(HTTPException) as raised:
                await generate_gemini_field_answer(
                    [IrrigationChatMessage(role="user", content="How is my field?")],
                    {},
                )

        self.assertEqual(raised.exception.status_code, 503)

    async def test_gemini_error_details_are_returned_without_api_key(self) -> None:
        response = httpx.Response(
            400,
            json={"error": {"message": "Invalid key test-key"}},
            request=httpx.Request("POST", "https://example.test"),
        )
        client = MagicMock()
        client.post = AsyncMock(
            side_effect=httpx.HTTPStatusError(
                "provider error",
                request=response.request,
                response=response,
            )
        )
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}),
            patch("main.httpx.AsyncClient", return_value=async_client),
        ):
            with self.assertRaises(HTTPException) as raised:
                await generate_gemini_field_answer(
                    [IrrigationChatMessage(role="user", content="How is my field?")],
                    {},
                )

        self.assertEqual(raised.exception.status_code, 502)
        self.assertIn("HTTP 400", raised.exception.detail)
        self.assertNotIn("test-key", raised.exception.detail)
        self.assertIn("[redacted]", raised.exception.detail)

    async def test_gemini_timeout_has_a_retryable_gateway_error(self) -> None:
        client = MagicMock()
        client.post = AsyncMock(side_effect=httpx.ReadTimeout("request timed out"))
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}),
            patch("main.httpx.AsyncClient", return_value=async_client),
        ):
            with self.assertRaises(HTTPException) as raised:
                await generate_gemini_field_answer(
                    [IrrigationChatMessage(role="user", content="How is my field?")],
                    {},
                )

        self.assertEqual(raised.exception.status_code, 504)
        self.assertIn("too long", raised.exception.detail)

    async def test_gemini_overload_is_reported_as_retryable_service_unavailable(self) -> None:
        response = httpx.Response(
            503,
            json={"error": {"message": "Service is temporarily busy"}},
            request=httpx.Request("POST", "https://example.test"),
        )
        client = MagicMock()
        client.post = AsyncMock(
            side_effect=httpx.HTTPStatusError(
                "provider unavailable",
                request=response.request,
                response=response,
            )
        )
        async_client = MagicMock()
        async_client.__aenter__ = AsyncMock(return_value=client)
        async_client.__aexit__ = AsyncMock(return_value=None)

        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}),
            patch("main.httpx.AsyncClient", return_value=async_client),
        ):
            with self.assertRaises(HTTPException) as raised:
                await generate_gemini_field_answer(
                    [IrrigationChatMessage(role="user", content="How is my field?")],
                    {},
                )

        self.assertEqual(raised.exception.status_code, 503)
        self.assertIn("Service is temporarily busy", raised.exception.detail)
