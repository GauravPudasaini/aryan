# AI Visa Reviewer & Risk Analyzer

Simple full-stack app using **Python (FastAPI)** + **React (Vite)** with **LLM-only** analysis.

## Features
- Upload-based visa document analyzer from:
  - Transcript
  - Bank Statement
  - English Proficiency Test
  - COE
- Separate upload-based SOP analyzer
- Automatic applicant detail extraction from uploaded docs
- Factor-based risk review with scores and clear feedback
- Uploaded document transparency (file name, type, extracted character count)
- No database
- No ML models (LLM only)

## Project Structure
- `backend/` FastAPI API + Azure OpenAI integration
- `frontend/` React app

## Prerequisites
- Python 3.10+
- Node.js 18+

## Environment
A root `.env` already exists and should include:
- `AZURE_OPENAI_ENDPOINT`
- `AZURE_OPENAI_KEY`
- `AZURE_DEPLOYMENT`

For frontend API URL, you can copy:
- `frontend/.env.example` -> `frontend/.env`

## Supported Upload Types
- `.pdf`
- `.docx`
- `.txt`

## Run Backend
```bash
cd backend
python -m venv .venv
.venv\\Scripts\\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

## Run Frontend
```bash
cd frontend
npm install
npm run dev
```

Frontend runs on `http://localhost:5173` by default.
