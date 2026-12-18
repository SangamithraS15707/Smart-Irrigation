# Deployment guide

## Container deployment

1. Copy `docker.env.example` to `.env` in the repository root.
2. Replace the database password and JWT secret with strong random values.
   Do not commit `.env`; do not use the example values in production.
3. Set `NEXT_PUBLIC_API_BASE_URL` to the URL the farmer's browser can reach.
   This value is compiled into the Next.js client bundle.
4. Add Sarvam/Gemini credentials only if those services will be used.
5. Start the stack:

   ```powershell
   docker compose up --build -d
   ```

6. Check `http://localhost:8000/health`, `http://localhost:8000/db-check`, and
   `http://localhost:3030`. Configure HTTPS and production CORS origins at the
   reverse proxy/cloud load balancer before public use.

Compose runs PostgreSQL 16, FastAPI, and the standalone Next.js server. The
backend image uses runtime dependencies and will train an artifact during the
image build if no saved model artifact is present.

## Local test commands

```powershell
npm ci
npm run lint
npm run build
Set-Location smart-irrigation-backend
.\venv\Scripts\python.exe -m unittest discover -s tests
```

GitHub Actions runs frontend lint/build, backend model training and tests, and
Docker image builds on pushes to `main` and pull requests. Cloud deployment is
provider-specific and is intentionally not configured until a target account,
registry, and deployment credentials are selected.

## Operations and secrets

- Use a managed PostgreSQL instance and backups for production; do not rely on
  the local Compose volume as a backup.
- Terminate TLS at a trusted reverse proxy and set `FRONTEND_ORIGINS` to the
  exact deployed frontend origins.
- Store API keys in the host's secret manager.
- Monitor `/health`, `/db-check`, API error rates, OpenWeatherMap/Sarvam/Gemini
  availability, and alert history.
- SMS/email credentials and behavior have not been changed; configure and
  validate those provider subscriptions separately before enabling them.
- Browser push notifications are not included. The service worker only provides
  an offline notice; authenticated pages and API data are not cached.
