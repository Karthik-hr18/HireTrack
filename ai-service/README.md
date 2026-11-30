# HireTrack AI Service

Minimal FastAPI foundation for HireTrack's future AI features. The service
currently provides a public health check, an authenticated internal ping route,
validated settings, and a reusable Google Gemini client. It makes no Gemini API
calls.

## Configuration

Set these variables in `ai-service/.env`:

- `GEMINI_API_KEY`
- `GEMINI_MODEL`
- `INTERNAL_SERVICE_TOKEN`

An `.env` file already exists in this checkout. Preserve its existing values and
add any missing settings using `.env.example` as a reference. Never commit
`.env` or place real credentials in `.env.example`.

## Run locally (Windows)

From the repository root:

```powershell
cd ai-service
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
uvicorn app.main:app --reload
```

Open `http://127.0.0.1:8000/health` to check service availability. Interactive
API documentation is at `http://127.0.0.1:8000/docs`.

The temporary internal ping endpoint is `GET /internal/ping` and requires the
`X-Internal-Service-Token` header set to the configured token.

## Tests

From `ai-service/`, run:

```powershell
pytest
```
