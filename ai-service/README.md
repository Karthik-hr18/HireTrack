# HireTrack AI Service

FastAPI service for HireTrack resume parsing, job analysis, candidate matching,
and grounded candidate-facing hiring-guide answers. Text generation and
embeddings use Cloudflare Workers AI through its OpenAI-compatible API.

## Configuration

Set these variables in `ai-service/.env`:

- `CLOUDFLARE_ACCOUNT_ID`
- `CLOUDFLARE_API_TOKEN`
- `INTERNAL_SERVICE_TOKEN`

The service uses `@cf/meta/llama-4-scout-17b-16e-instruct` for text generation and
`@cf/baai/bge-small-en-v1.5` for 384-dimensional embeddings. Keep Cloudflare
credentials on the Python service only. Never commit `.env` or place real
credentials in `.env.example`.

The protected internal interview endpoints generate cached application interview
guides and hiring-summary drafts through the existing Workers AI client:
`POST /internal/interview/generate-guide` and
`POST /internal/interview/summarize`. Resume and interviewer note content is
treated as untrusted input.

The ingestion script writes BGE embeddings to the versioned MongoDB collection
`knowledgechunks_bge_small_en_v1_5`; the previous `knowledgechunks` collection
is re-embedded into the new collection and left untouched for rollback. New PDF
documents are processed only when they are not already present in the legacy
collection. The script uses `MONGODB_URI` and `MONGODB_DB_NAME` when provided;
otherwise it reads the backend's `MONGO_URI` from `server/.env` and defaults the
database name to `hiretrack`. It fails rather than silently falling back to a
local MongoDB instance if no URI is configured.

For deployment, set `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as
secrets/environment variables on the Python service. The token must have
Workers AI Read and Edit permissions. Do not expose the API token to the
frontend or Node backend.

After setting credentials locally, run `python scripts/test_cloudflare.py` from
`ai-service/` to smoke-test text generation and the 384-dimensional embedding
response.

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
