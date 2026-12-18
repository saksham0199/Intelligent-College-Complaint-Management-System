# CampusCare

An AI-powered Intelligent College Complaint Management System that streamlines
complaint submission, tracking, and resolution through automation, AI assistance,
student authentication, and an administrator dashboard.

Developed by Sanyam P T.

## Features

- Student registration, login, logout, password reset and profile settings
- Complaint submission with unique tracking IDs, file uploads and smart suggestions
- Complaint ownership, status timelines, notifications and resolved-case feedback
- Secure administrator dashboard, assignment, status updates and student management
- Live analytics, CSV export and printable reports
- Rule-based Campus AI Assistant with optional OpenAI-compatible provider integration
- Local SQLite database, password hashing and signed Flask sessions

## Run locally

```powershell
cd "C:\Users\saksh\OneDrive\Desktop\python project\employerprofilegenerator.py\ccproject"
py -3 -m pip install -r requirements.txt
py -3 app.py
```

Open http://127.0.0.1:5000.

Create an administrator through environment variables before starting:

```powershell
$env:ADMIN_EMAIL="admin@yourcollege.edu"
$env:ADMIN_PASSWORD="A strong unique password"
$env:FLASK_SECRET="A persistent random secret"
py -3 app.py
```

Public registration creates student accounts only. Administrator accounts are not selectable through public registration.

## Environment

Copy `.env.example` and configure optional provider values. The `.env` file is not automatically loaded by Flask; set variables in your process or deployment platform.

Without `AI_API_KEY` and `AI_API_URL`, Campus AI uses clearly labeled rule-based responses.

## Vercel deployment

Vercel detects the root Flask application from `app.py` and `requirements.txt`;
no Node build command or output directory is required. Set `FLASK_SECRET` to a
long, persistent random secret in Vercel's Project Settings → Environment
Variables so signed sessions remain valid across function instances. Configure
`ADMIN_EMAIL` and `ADMIN_PASSWORD` if the app should seed an administrator.
`AI_API_KEY` and `AI_API_URL` are optional; without them the assistant uses its
rule-based fallback.

Vercel Functions cannot write into the deployed source bundle. When `VERCEL=1`,
the app places SQLite and uploads under `/tmp/campuscare` to avoid import-time
write failures. This directory is temporary and instance-local: SQLite users,
complaints, and uploads are **not durable or shared between function instances**.
This workaround can prevent a read-only-filesystem startup failure, but does not
make the SQLite-backed app production-ready. Configure a persistent database
and object storage, then migrate the runtime before relying on Vercel for real
complaint data. The included Supabase SQL migrations alone do not connect the
Flask app to Supabase.

## Testing

```powershell
py -3 -m unittest discover -s tests -v
```

## Database

The default local database is `complaints.db`. Set `COMPLAINT_DB_PATH` to use another SQLite path.

The optional Supabase migrations are located in `supabase/migrations/`. Run them in filename order. The follow-up migration adds an `auth.users` profile trigger and prevents authenticated users from changing their own role. These SQL migrations do not switch the Flask application to Supabase: the current runtime uses SQLite, and Supabase credentials plus an authenticated backend adapter are required before Supabase can be used for live authentication and data.
