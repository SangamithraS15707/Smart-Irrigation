# Architecture and data flow

## Components

- **Farmer PWA:** Next.js app for accounts, fields, sensor observations, weather,
  irrigation history, recommendations, alerts, voice input, and reports.
- **FastAPI service:** authenticated field, sensor, irrigation, weather,
  recommendation, translation, assistant, and alert APIs.
- **PostgreSQL:** relational source of truth for farmer, field, sensor-reading,
  irrigation, and alert records.
- **External services:** Open-Meteo weather/geocoding, Sarvam translation,
  Gemini field assistant. Existing SMS and email provider behavior is unchanged
  and remains subscription/configuration dependent.

```mermaid
flowchart TD
  Farmer[Farmer using PWA] -->|HTTPS + bearer token| API[FastAPI]
  Device[Sensor or operator] -->|Authenticated REST reading| API
  API --> DB[(PostgreSQL)]
  API --> Weather[Open-Meteo current + hourly forecast]
  API --> ML[Random Forest / Gradient Boosting]
  ML --> Schedule[Rule-based volume and time-slot optimizer]
  Schedule --> API
  API --> Sarvam[Sarvam translation]
  API --> Gemini[Gemini assistant]
  API --> Farmer
```

## Data flow

1. A farmer registers a field and may associate a sensor identifier.
2. The farmer-facing sensor form or an authenticated integration posts a
   moisture observation. A configured sensor identifier must match the request.
3. The backend persists the observation and queues configured alert evaluation.
   High moisture and a reporting gap found when readings resume are rule-based
   alert conditions; a low-moisture threshold and high-confidence ML prediction
   are additional conditions. A background monitor checks registered sensors
   every five minutes, records a deduplicated outage, and resolves it when a
   fresh reading arrives. Sensor-health events are visible in alert history.
4. The recommendation endpoint combines the newest reading, current weather,
   next-24-hour precipitation, crop, growth stage, field area, and irrigation
   logged during the previous 24 hours.
5. A trained classifier estimates Low/Medium/High need. A separate transparent
   optimizer estimates volume and timing. Recommendations are prototype advice,
   not a calibrated agronomic prescription.
6. Farmers may record applied irrigation volumes. Those records inform later
   recommendations and appear in reports.

## Data tables

`farmers`, `fields`, `sensor_readings`, `irrigation_records`,
`field_alert_preferences`, `irrigation_alert_events`, `sensor_health_events`,
are SQLAlchemy models. Sensor observations are indexed by field and timestamp
in PostgreSQL; no separate InfluxDB/TimescaleDB service is required.

## Known limitations

- Sensor REST requests are authenticated with a farmer bearer token; there is
  not yet a per-device credential/rotation workflow or MQTT broker.
- The database does not impute missing sensor values. Weather/network outages
  are surfaced as API errors instead of fabricating data.
- Weather responses are cached in each backend process for 15 minutes. A
  rate-limit response can use a cached forecast up to six hours old, marked as
  stale; this cache is not shared across multiple backend replicas.
- The sensor-health monitor is a process-local background task. Run one API
  process per deployment unless a shared scheduler/leader-election mechanism is
  added before scaling API replicas.
- Irrigation history is entered manually; there is no pump/valve control or
  automatic volume metering.
- Browser push notifications are not included. SMS/email behavior is unchanged
  and remains dependent on external provider subscriptions and configuration.
- SMS/email providers and their existing sample notification content have not
  been changed.
- The service worker provides an offline notice, not offline access to
  authenticated records.
