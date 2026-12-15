# API reference

All farmer data endpoints require `Authorization: Bearer <access_token>`.
Requests with a JSON body use `Content-Type: application/json`. API errors use
FastAPI's `{"detail": "..."}` response shape.

## Authentication

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create farmer account |
| POST | `/auth/login` | Authenticate and receive bearer token |
| GET | `/auth/me` | Read current farmer profile |
| PUT | `/auth/me/email` | Update email used for account preferences |

## Fields and observations

| Method | Path | Purpose |
|---|---|---|
| GET | `/fields` | List fields belonging to the caller |
| POST | `/fields` | Register a field; `sensor_id` is optional |
| PUT | `/fields/{field_id}` | Update an owned field |
| DELETE | `/fields/{field_id}` | Delete an owned field and dependent history |
| POST | `/sensors/readings` | Ingest moisture observation (`field_id`, `sensor_id`, `moisture_percent`, optional `recorded_at`) |
| GET | `/sensors/readings?field_id={id}&limit={n}` | Read observations, newest first |

The maximum moisture is 100%, timestamps may be supplied for historical imports,
and configured sensor IDs are enforced.

## Irrigation and reports

| Method | Path | Purpose |
|---|---|---|
| POST | `/fields/{field_id}/irrigations` | Record applied water (`volume_liters`, optional `recorded_at`, `notes`) |
| GET | `/irrigations?field_id={id}&limit={n}` | List irrigation records |
| GET | `/fields/{field_id}/report.csv` | Download CSV of sensor and irrigation history |

The field detail page also provides a printable report that can be saved as PDF
using the browser's print dialog.

## Weather, recommendations, and assistant

| Method | Path | Purpose |
|---|---|---|
| GET | `/weather/current?location={name}` | Current weather and next-24-hour rainfall |
| GET | `/weather/current?latitude={lat}&longitude={lon}` | Weather using coordinates |
| GET | `/fields/{field_id}/weather` | Weather for an owned field |
| GET | `/fields/{field_id}/irrigation-recommendation` | ML need classification and rule-based schedule |
| POST | `/irrigation-assistant` | Ask Gemini with selected field context |

## Alerts and translation

| Method | Path | Purpose |
|---|---|---|
| GET | `/fields/{field_id}/alert-settings` | Read per-field alert settings |
| PUT | `/fields/{field_id}/alert-settings` | Configure thresholds, channels, and supervisor emails |
| GET | `/alerts/history` | Read recent alert events |
| GET | `/alerts/sensor-health?limit={n}` | Read sensor outage and recovery history |
| POST | `/translate` | Translate text between English, Hindi, and Kannada language codes |
| POST | `/translate/batch` | Translate dashboard copy from English |

SMS and email implementation details and provider setup remain as documented in
the root README; they are outside the changes for this implementation pass.
The sensor-health monitor checks registered sensors every five minutes and
records outage/recovery events. Configure the stale threshold in hours through
the field alert settings. Browser push notifications are not included.
