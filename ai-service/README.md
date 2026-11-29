# HireTrack AI Service

Standalone Python microservice scaffold for HireTrack AI features. The analysis,
resume extraction, and candidate matching modules are placeholders for future
implementation.

## Local setup (Windows)

From the repository root:

```powershell
cd ai-service
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload
```

The health endpoint is available at `http://127.0.0.1:8000/health`, and the
interactive API documentation is at `http://127.0.0.1:8000/docs`.

Do not commit `.env` or put API credentials in `.env.example`.
