# Smart-Irrigation
Smart Irrigation is a full-stack platform for farmers to monitor soil moisture, weather, irrigation, and sensor data. Using Next.js, FastAPI, PostgreSQL, and machine learning, it offers multilingual dashboards and browser, SMS, and email alerts for efficient water management and timely irrigation decisions.
# Smart Irrigation

Next.js frontend and FastAPI backend for farmer accounts, fields, sensor
readings, weather, and English/Hindi/Kannada display.

## Backend setup

Keep the existing `DATABASE_URL` in `smart-irrigation-backend/.env` unchanged.
Add the following settings to that local file:

```env
JWT_SECRET_KEY=<a newly generated secret>
ACCESS_TOKEN_EXPIRE_MINUTES=60
SARVAM_API_KEY=<your Sarvam API key>
GEMINI_API_KEY=<your Google AI Studio API key>
GEMINI_MODEL=gemini-3.1-flash-lite
OPENWEATHERMAP_API_KEY=<your OpenWeatherMap API key>
RESEND_API_KEY=<your Resend API key>
RESEND_FROM_EMAIL=onboarding@resend.dev
VAPID_PRIVATE_KEY=<your VAPID private key>
VAPID_SUBJECT=mailto:your-contact@example.com
TWILIO_ACCOUNT_SID=<your Twilio account SID>
TWILIO_AUTH_TOKEN=<your Twilio auth token>
TWILIO_FROM_NUMBER=<your Twilio SMS sender number>
```

Generate a signing secret with:

```powershell
python -c "import secrets; print(secrets.token_urlsafe(48))"
```

`JWT_SECRET_KEY` is required to start the API. `SARVAM_API_KEY` is required
only when using the Sarvam translation action. `GEMINI_API_KEY` is required
for the per-field Gemini Flash assistant. The key is used only by the
backend and must never use a `NEXT_PUBLIC_` prefix. The assistant uses
Gemini's Interactions API; the default model is `gemini-3.1-flash-lite` for
faster responses. Override
`GEMINI_MODEL` only with a model available to your AI Studio project. Keep
`.env` private and do not commit it. `OPENWEATHERMAP_API_KEY` is required for
weather requests and must remain backend-only. `RESEND_API_KEY` is required
only when email alerts are enabled; use a sender address verified with Resend
for `RESEND_FROM_EMAIL`. The default `onboarding@resend.dev` sender is for
Resend testing. Twilio account credentials and a sender number are required only
when SMS alerts are enabled.
Browser push uses VAPID. Add the private VAPID key to the backend `.env` as
`VAPID_PRIVATE_KEY` and set `VAPID_SUBJECT` to a `mailto:` contact address.
Set the matching public key in the project-root `.env.local` as
`NEXT_PUBLIC_VAPID_PUBLIC_KEY`. Keep the private key secret and stable.
Replace the example VAPID subject with a contact address you monitor.
Configure alert thresholds and delivery
channels at `/alerts`. Each new sensor reading is evaluated against its field's
moisture threshold or a high-need ML prediction above the configured
confidence. Critically high moisture and a reporting gap detected when a
sensor resumes are also recorded as rule-based alerts. Registered sensors are
monitored every five minutes, with outage and recovery events shown in alert
history. Configure the stale threshold in hours under `/alerts`. The field
detail page also warns when a registered sensor has not reported recently.
Enable browser notifications and the per-field push channel under `/alerts`.
When SMS alerts are enabled, Twilio sends the approved
`sms_appointment_reminders` body to the farmer's registered mobile. Email
alerts are sent through Resend only to the supervisor addresses configured for
that field and include field, crop, soil-moisture, irrigation-need, confidence,
and trigger-reason details. A provider acceptance status does not guarantee
inbox delivery; check Resend delivery logs.

The dashboard's English/Hindi/Kannada selector translates dashboard copy
through Sarvam. Add `SARVAM_API_KEY` to the backend `.env`; translations fall
back to English and show an error if the service is not configured.

Install the backend dependencies and run the API from the backend directory:

```powershell
Set-Location smart-irrigation-backend
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe -m uvicorn main:app --reload
```

The API creates the `farmers` table and adds a nullable `farmer_id` column to
the existing `fields` table at startup. Existing field and sensor records are
preserved; previously stored fields without an owner are not exposed to newly
registered accounts.

## Frontend setup

In another terminal at the project root:

```powershell
npm install
npm run dev
```

The frontend uses `http://127.0.0.1:8000` by default. To use another API URL,
set `NEXT_PUBLIC_API_BASE_URL` before starting Next.js. The backend always
accepts `http://localhost:3000` and `http://127.0.0.1:3000`; set
`FRONTEND_ORIGINS` to add a comma-separated list of origins when the frontend
runs elsewhere.

The app includes a web manifest and service worker with an offline notice and
browser push notifications; it does not cache authenticated pages or API
responses. Register an optional sensor ID on the field form; incoming
reading IDs must match it. Field detail pages can record applied irrigation
volumes, show seven-day water usage, and export sensor/irrigation history as
CSV or print/save it as PDF. Sensor ingestion and irrigation logging are
authenticated REST APIs; they do not automatically connect physical hardware.

Register or log in at `/login`. New farmer registrations require a name,
mobile number, email address, and password; passwords are stored as Argon2
hashes. When an irrigation alert is triggered, SMS goes to the registered
mobile and email goes only to the verified supervisor addresses configured for
the field. Existing accounts created before email registration was added retain
a blank email until the farmer updates the account data.
Fields, sensor readings, irrigation records, and alert preferences are stored
in PostgreSQL and scoped to the logged-in farmer.
Weather is fetched from OpenWeatherMap using each field's location and includes
current conditions plus estimated precipitation for the next 24 hours.
Register a field with GPS coordinates for precise weather, or use the dashboard
to fetch weather by current GPS or a town/city even before adding a field.
Field registration offers the supported crop choices; registered fields can be
edited or deleted, and deleting a field also removes its sensor readings.

## Irrigation ML prototype

The backend includes a public irrigation-need classification dataset at
`smart-irrigation-backend/data/irrigation_prediction.csv`; attribution and
license information are in that directory. It has `Low`, `Medium`, and `High`
labels, not measured water-volume targets. From the backend directory, install
the updated requirements and train the Random Forest and Gradient Boosting
classifiers:

```powershell
.\venv\Scripts\python.exe -m pip install -r requirements.txt
.\venv\Scripts\python.exe train_irrigation_model.py
```

The script selects the model with the better holdout macro-F1 score and writes
`models/irrigation_need_model.joblib`. The dashboard's per-field ML guidance uses the latest soil-moisture reading,
current temperature and humidity, crop, growth stage, next-24-hour rainfall,
and irrigation recorded in the previous 24 hours. The predicted need is
classified by the selected model; the time slot and volume remain a transparent
rule-based estimate, not a learned schedule. Treat predictions and evaluation
scores as a prototype, not field-validated agronomic advice.

## Documentation and containers

The editable slide deck is [docs/SmartFarm_Project_Presentation_Updated.pptx](docs/SmartFarm_Project_Presentation_Updated.pptx).
To regenerate it, run this from `smart-irrigation-backend`:

```powershell
.\venv\Scripts\python.exe -m pip install -r requirements-presentation.txt
.\venv\Scripts\python.exe scripts/generate_project_presentation.py
```

See [docs/architecture.md](docs/architecture.md),
[docs/api-reference.md](docs/api-reference.md),
[docs/model-evaluation.md](docs/model-evaluation.md), and
[docs/deployment.md](docs/deployment.md) for data flow, APIs, evaluation,
deployment, and known limitations. A project slide deck is in `docs/`.

For local containers, copy `docker.env.example` to `.env`, replace all
placeholder secrets, and run `docker compose up --build`. The frontend API
URL is baked into the Next.js build; set `NEXT_PUBLIC_API_BASE_URL` to the
public API URL before building outside local development. GitHub Actions runs
frontend lint/build, backend tests, model training, and container builds.
