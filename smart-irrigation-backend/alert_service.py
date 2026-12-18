import asyncio
import json
import logging
import os
import re
from collections.abc import Awaitable, Callable
from datetime import timedelta, timezone
from html import escape
from typing import Any

import httpx
from fastapi import HTTPException
from pywebpush import WebPushException, webpush
from requests.exceptions import RequestException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from irrigation_ml import UnsupportedFeatureError, predict_irrigation_need
from model import (
    BrowserPushSubscription,
    Farmer,
    Field,
    FieldAlertPreference,
    IrrigationAlertEvent,
    SensorReading,
)
from schemas import WeatherResponse

logger = logging.getLogger(__name__)
WeatherLoader = Callable[
    [str, float | None, float | None],
    Awaitable[WeatherResponse],
]


def _environment_value(name: str) -> str:
    return os.getenv(name, "").strip()


def _email_provider_error_detail(
    response: httpx.Response,
    provider: str,
    sensitive_values: list[str],
) -> str:
    try:
        payload = response.json()
    except ValueError:
        return f"{provider} rejected the email request"
    if not isinstance(payload, dict):
        return f"{provider} rejected the email request"

    error = payload.get("error")
    if isinstance(error, dict):
        error_payload = error
    elif isinstance(payload.get("errors"), list) and payload["errors"]:
        first_error = payload["errors"][0]
        error_payload = first_error if isinstance(first_error, dict) else {}
    else:
        error_payload = payload

    code = error_payload.get("code") or payload.get("code")
    message = (
        error_payload.get("message")
        or payload.get("message")
        or f"{provider} rejected the email request"
    )
    if not isinstance(message, str):
        message = f"{provider} rejected the email request"

    for value in sensitive_values:
        if value:
            message = message.replace(value, "[redacted]")
    message = re.sub(
        r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}",
        "[email address]",
        message,
    )
    message = " ".join(message.split())[:240]
    return f"{provider} error {code}: {message}" if code else f"{provider}: {message}"


def _web_push_error_detail(error: WebPushException) -> str | None:
    response = error.response
    if response is None:
        return None

    try:
        payload = json.loads(response.text)
    except ValueError:
        payload = None

    if isinstance(payload, dict):
        error_payload = payload.get("error", payload)
        if isinstance(error_payload, dict):
            values = [
                error_payload.get(key)
                for key in ("code", "status", "message", "detail")
            ]
            detail = " ".join(
                str(value)
                for value in values
                if isinstance(value, (int, str)) and value
            )
        else:
            detail = str(error_payload) if isinstance(error_payload, str) else ""
    else:
        detail = response.text

    detail = " ".join(detail.split())
    detail = re.sub(r"https?://\S+", "[url]", detail)
    detail = re.sub(
        r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}",
        "[email address]",
        detail,
    )
    detail = re.sub(r"\b[A-Za-z0-9_-]{40,}\b", "[redacted]", detail)
    return detail[:240] or None


async def _send_sms(farmer: Farmer) -> str:
    account_sid = _environment_value("TWILIO_ACCOUNT_SID")
    auth_token = _environment_value("TWILIO_AUTH_TOKEN")
    from_number = _environment_value("TWILIO_FROM_NUMBER")
    if not account_sid or not auth_token or not from_number:
        return "not_configured"

    recipients = [farmer.mobile] if farmer.mobile else []
    if not recipients:
        return "no_recipient_mobile"
    url = f"https://api.twilio.com/2010-04-01/Accounts/{account_sid}/Messages.json"
    sent = 0
    failed = 0
    last_http_status: int | None = None
    async with httpx.AsyncClient(timeout=10.0) as client:
        for recipient in recipients:
            try:
                response = await client.post(
                    url,
                    auth=(account_sid, auth_token),
                    data={
                        "To": recipient,
                        "From": from_number,
                        "Body": "sms_appointment_reminders",
                    },
                )
                response.raise_for_status()
            except httpx.HTTPStatusError as error:
                failed += 1
                last_http_status = error.response.status_code
                logger.warning(
                    "Twilio rejected an irrigation alert SMS with HTTP %s",
                    last_http_status,
                )
            except httpx.RequestError as error:
                failed += 1
                logger.warning(
                    "Twilio irrigation alert request failed: %s",
                    type(error).__name__,
                )
            else:
                sent += 1

    if failed and sent:
        return f"partial ({sent} sent, {failed} failed)"
    if failed:
        return (
            f"failed (HTTP {last_http_status})"
            if last_http_status is not None
            else "failed (network error)"
        )
    return f"sent ({sent})"


async def _deliver_resend_alert_email(
    recipients: list[str],
    field: Field,
    event: IrrigationAlertEvent,
) -> str:
    api_key = _environment_value("RESEND_API_KEY")
    sender_address = (
        _environment_value("RESEND_FROM_EMAIL") or "onboarding@resend.dev"
    )
    if not api_key:
        return "not_configured"

    subject = f"Irrigation alert: {field.field_name}"
    reasons = "\n".join(f"- {reason}" for reason in event.trigger_reasons)
    text = (
        f"Irrigation alert for {field.field_name}\n\n"
        f"Location: {field.location}\n"
        f"Crop: {field.crop}\n"
        f"Soil moisture: {event.soil_moisture_percent:.1f}%\n"
        f"Estimated irrigation need: {event.irrigation_need}\n"
        f"Model confidence: {event.model_score_percent:.1f}%\n"
        f"Alert reasons:\n{reasons}\n\n"
        "Please review the field conditions in the Smart Irrigation dashboard."
    )
    html_reasons = "".join(
        f"<li>{escape(reason)}</li>" for reason in event.trigger_reasons
    )
    html = (
        f"<h2>{escape(subject)}</h2>"
        f"<p><strong>Location:</strong> {escape(field.location)}</p>"
        f"<p><strong>Crop:</strong> {escape(field.crop)}</p>"
        f"<p><strong>Soil moisture:</strong> "
        f"{event.soil_moisture_percent:.1f}%</p>"
        f"<p><strong>Estimated irrigation need:</strong> "
        f"{escape(event.irrigation_need)}</p>"
        f"<p><strong>Model confidence:</strong> "
        f"{event.model_score_percent:.1f}%</p>"
        f"<p><strong>Alert reasons:</strong></p><ul>{html_reasons}</ul>"
        "<p>Please review the field conditions in the Smart Irrigation "
        "dashboard.</p>"
    )
    payload = {
        "from": sender_address,
        "to": recipients,
        "subject": subject,
        "html": html,
        "text": text,
    }
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            response = await client.post(
                "https://api.resend.com/emails",
                headers={"Authorization": f"Bearer {api_key}"},
                json=payload,
            )
            response.raise_for_status()
    except httpx.HTTPStatusError as error:
        detail = _email_provider_error_detail(
            error.response,
            "Resend",
            [api_key, sender_address, *recipients],
        )
        logger.warning(
            "Resend rejected an irrigation alert email with HTTP %s",
            error.response.status_code,
        )
        return f"failed (HTTP {error.response.status_code}; {detail})"
    except httpx.RequestError as error:
        logger.warning(
            "Resend irrigation alert email request failed: %s",
            type(error).__name__,
        )
        return "failed (network error)"
    return f"accepted by Resend ({len(recipients)} recipient(s))"


async def _send_email(
    settings: FieldAlertPreference,
    field: Field,
    event: IrrigationAlertEvent,
) -> str:
    recipients = list(
        dict.fromkeys(
            email.strip().lower()
            for email in settings.supervisor_emails
            if email.strip()
        )
    )
    if not recipients:
        return "no_recipient_email"
    return await _deliver_resend_alert_email(recipients, field, event)


async def _send_push(
    db: Session,
    farmer: Farmer,
    field: Field,
    event: IrrigationAlertEvent,
) -> str:
    private_key = _environment_value("VAPID_PRIVATE_KEY")
    if not private_key:
        return "not_configured"

    subscriptions = (
        db.query(BrowserPushSubscription)
        .filter(BrowserPushSubscription.farmer_id == farmer.id)
        .all()
    )
    if not subscriptions:
        return "no_subscription"

    subject = _environment_value("VAPID_SUBJECT")
    if not subject:
        sender = _environment_value("RESEND_FROM_EMAIL") or "admin@example.com"
        subject = f"mailto:{sender}"
    payload = json.dumps(
        {
            "title": f"Irrigation alert: {field.field_name}",
            "body": (
                f"Soil moisture is {event.soil_moisture_percent:.1f}%. "
                f"Need: {event.irrigation_need}. "
                f"{', '.join(event.trigger_reasons)}"
            ),
            "url": "/alerts",
        }
    )
    sent = 0
    failed = 0
    for subscription in subscriptions:
        try:
            await asyncio.to_thread(
                webpush,
                subscription_info={
                    "endpoint": subscription.endpoint,
                    "keys": subscription.subscription_keys,
                },
                data=payload,
                vapid_private_key=private_key,
                vapid_claims={"sub": subject},
            )
        except WebPushException as error:
            status_code = (
                error.response.status_code if error.response is not None else None
            )
            detail = _web_push_error_detail(error)
            logger.warning(
                "Web Push delivery failed with HTTP %s: %s",
                status_code or "unknown",
                detail or "provider supplied no error details",
            )
            failed += 1
            if status_code in (404, 410):
                db.delete(subscription)
        except RequestException as error:
            logger.warning(
                "Web Push request failed: %s",
                type(error).__name__,
            )
            failed += 1
        else:
            sent += 1

    if failed:
        db.commit()
        return f"partial ({sent} sent, {failed} failed)" if sent else "failed"
    return f"accepted by Web Push ({sent} subscription(s))"


async def _deliver_channels(
    db: Session,
    settings: FieldAlertPreference,
    farmer: Farmer,
    field: Field,
    event: IrrigationAlertEvent,
) -> dict[str, str]:
    results = {
        "push": "disabled",
        "sms": "disabled",
        "email": "disabled",
    }
    if settings.push_enabled:
        results["push"] = await _send_push(db, farmer, field, event)
    if settings.sms_enabled:
        results["sms"] = await _send_sms(farmer)
    if settings.email_enabled:
        results["email"] = await _send_email(settings, field, event)
    return results


async def evaluate_field_alert(
    db: Session,
    field_id: int,
    reading_id: int,
    weather_loader: WeatherLoader,
) -> IrrigationAlertEvent | None:
    if (
        db.query(IrrigationAlertEvent)
        .filter(IrrigationAlertEvent.sensor_reading_id == reading_id)
        .first()
        is not None
    ):
        return None

    field = db.query(Field).filter(Field.id == field_id).first()
    reading = (
        db.query(SensorReading)
        .filter(
            SensorReading.id == reading_id,
            SensorReading.field_id == field_id,
        )
        .first()
    )
    if field is None or reading is None:
        return None

    settings = (
        db.query(FieldAlertPreference)
        .filter(FieldAlertPreference.field_id == field_id)
        .first()
    )
    if settings is None or not any(
        (settings.push_enabled, settings.sms_enabled, settings.email_enabled)
    ):
        return None

    farmer = db.query(Farmer).filter(Farmer.id == field.farmer_id).first()
    if farmer is None:
        logger.warning("No farmer account is available for field %s alerts", field_id)
        return None

    prediction: dict[str, Any] | None = None
    evaluation_error = ""
    try:
        weather = await weather_loader(
            field.location,
            field.latitude,
            field.longitude,
        )
        prediction = predict_irrigation_need(
            soil_moisture=reading.moisture_percent,
            temperature_c=weather.temperature_c,
            humidity_percent=weather.humidity_percent,
            rainfall_mm=weather.precipitation_mm,
            previous_irrigation_mm=0.0,
            crop=field.crop,
            growth_stage=field.growth_stage,
        )
    except HTTPException as error:
        evaluation_error = error.detail
    except (UnsupportedFeatureError, FileNotFoundError, ValueError) as error:
        evaluation_error = str(error)

    trigger_reasons: list[str] = []
    if reading.moisture_percent <= settings.moisture_threshold_percent:
        trigger_reasons.append("soil moisture threshold reached")
    if (
        prediction is not None
        and prediction["irrigation_need"] == "High"
        and prediction["model_score_percent"]
        >= settings.minimum_model_confidence_percent
    ):
        trigger_reasons.append("high ML irrigation need")
    if reading.moisture_percent >= 90:
        trigger_reasons.append("soil moisture is critically high; check for overwatering")
    previous_reading = (
        db.query(SensorReading)
        .filter(
            SensorReading.field_id == field_id,
            SensorReading.id != reading_id,
            SensorReading.recorded_at < reading.recorded_at,
        )
        .order_by(SensorReading.recorded_at.desc(), SensorReading.id.desc())
        .first()
    )
    if previous_reading is not None:
        current_time = reading.recorded_at
        previous_time = previous_reading.recorded_at
        if current_time.tzinfo is None:
            current_time = current_time.replace(tzinfo=timezone.utc)
        if previous_time.tzinfo is None:
            previous_time = previous_time.replace(tzinfo=timezone.utc)
        if current_time - previous_time > timedelta(hours=24):
            trigger_reasons.append("sensor resumed after a reporting gap longer than 24 hours")
    if not trigger_reasons:
        if evaluation_error:
            logger.warning(
                "ML alert evaluation failed for field %s: %s",
                field_id,
                evaluation_error,
            )
        return None

    irrigation_need = (
        str(prediction["irrigation_need"]) if prediction is not None else "Unavailable"
    )
    model_score_percent = (
        float(prediction["model_score_percent"]) if prediction is not None else 0.0
    )
    initial_status = {
        "push": "pending" if settings.push_enabled else "disabled",
        "sms": "pending" if settings.sms_enabled else "disabled",
        "email": "pending" if settings.email_enabled else "disabled",
    }
    if evaluation_error:
        initial_status["ml_evaluation"] = f"unavailable: {evaluation_error}"
    event = IrrigationAlertEvent(
        field_id=field_id,
        sensor_reading_id=reading_id,
        soil_moisture_percent=reading.moisture_percent,
        irrigation_need=irrigation_need,
        model_score_percent=model_score_percent,
        trigger_reasons=trigger_reasons,
        delivery_status=initial_status,
    )
    db.add(event)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        return None
    db.refresh(event)

    delivery_results = await _deliver_channels(
        db,
        settings,
        farmer,
        field,
        event,
    )
    event.delivery_status = {
        **event.delivery_status,
        **delivery_results,
    }
    db.commit()
    return event
