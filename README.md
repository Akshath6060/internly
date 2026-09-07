# Internly

Internly is a React, Express, MongoDB, and Flask application for student internship discovery, risk-based listing verification, skill-gap analysis, and deterministic learning roadmaps.

Automated verification is an aid to human review. A “likely legitimate” result is not a guarantee that a listing is safe.

## Architecture

- `frontend/`: React/Vite UI with student and admin login, route guards, dashboards, loading/error/empty states.
- `backend/`: Express API, Mongoose models, authentication/RBAC, scraper pipeline, verification, audit logs, seeds, and tests.
- `backend/ai_service/`: Flask NLP service with resume parsing, taxonomy/alias extraction, optional MiniLM embeddings, weighted matching, and deterministic roadmaps.
- `backend/scrapers/`: base scraper, adapters, normalizers, deduplication, and development scheduler.

## Setup

Prerequisites: Node.js 20+, Python 3.11+, MongoDB 7+, and Redis 7+ for the scraper job queue.

```bash
npm install
npm install --prefix frontend
npm install --prefix backend
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
cp backend/ai_service/.env.example backend/ai_service/.env
python3 -m venv backend/ai_service/venv
source backend/ai_service/venv/bin/activate
pip install -r backend/ai_service/requirements.txt
python -m spacy download en_core_web_sm
```

Start MongoDB using your platform’s service manager, or:

```bash
mongod --dbpath /path/to/mongodb-data
```

Start Redis using your platform's service manager, or:

```bash
redis-server
```

Seed development taxonomy/resources and disabled source templates:

```bash
npm run seed:skills --prefix backend
npm run seed:sources --prefix backend
```

Create an admin without committing credentials:

```bash
ADMIN_NAME="Internly Admin" ADMIN_EMAIL="admin@example.edu" ADMIN_PASSWORD="Use-A-Strong-Secret1!" npm run seed:admin --prefix backend
```

Start each service in a separate terminal:

```bash
npm run dev --prefix frontend
npm start --prefix backend
source backend/ai_service/venv/bin/activate && python backend/ai_service/app.py
npm run worker --prefix backend
```

Alternatively, `npm run dev` from the repository root starts the frontend, API,
AI service, and scraper worker together after MongoDB and Redis are running.

The development scraper scheduler runs inside the backend. Production should move jobs to BullMQ/Redis workers; the `BaseScraper` contract and persisted `ScrapeJob` state are queue-ready.

## Environment variables

Backend: `NODE_ENV`, `PORT`, `HOST`, `MONGODB_URI`, `FRONTEND_URL`, `FRONTEND_URLS`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ACCESS_TOKEN_TTL`, `REFRESH_TOKEN_DAYS`, `AI_SERVICE_URL`. `FRONTEND_URLS` is a comma-separated CORS allowlist. Seed-only: `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`.

Frontend: `VITE_API_URL` and `VITE_DEV_API_TARGET`. For local development, keep `VITE_API_URL=/api`; Vite proxies it to `VITE_DEV_API_TARGET`, avoiding cross-origin cookie and preflight issues.

AI service: `AI_HOST`, `AI_PORT`, `SPACY_MODEL`, optional `SKILL_TAXONOMY_PATH` and `SENTENCE_TRANSFORMERS_HOME`.

Use separate, random JWT secrets of at least 32 characters in production. Never commit `.env` files, database credentials, admin passwords, or API keys.

## Database schema

- `User`: identity, role, status, login lockout, refresh-token hashes, and expiring password-reset hash. Email is unique; password fields are excluded by default and stripped from JSON.
- `StudentProfile`: one-to-one user profile with structured skills, preferences, education, projects, certifications, resume link, and completion.
- `Resume`: validated PDF/DOCX metadata, private extracted text, extracted skills, and processing state.
- `Internship`: normalized listing, source identity, dates, canonical skills, content hash, active state, and evidence-based verification result.
- `ScrapeSource`: terms/robots controls, delays, page limits, headers, and configurable selectors.
- `ScrapeJob`: durable job state, counters, errors, and logs.
- `SkillMatch`: unique per user/internship, with exact/semantic matches, gaps, explanation, model version, and timestamp.
- `Roadmap`: unique per user/internship, with ordered resource-backed steps and progress.
- `SavedInternship`: unique per user/internship.
- `AdminAuditLog`, `LoginAttempt`, and `SkillTaxonomy`: security history, authentication history, and versionable learning data.

Internship indexes cover text search on title/company, skills, location, verification status, deadline, source, content hash, and a sparse unique `(sourceName, externalId)` pair. User email and saved/match owner pairs are unique.

## API

All successful responses use `{ "success": true, "data": ... }`; errors use `{ "success": false, "error": { "code", "message", "details?" } }`.

Authentication:

- `POST /api/auth/register`, `/login`, `/refresh`, `/logout`, `/forgot-password`, `/reset-password`
- `GET /api/auth/me`

Student (student access token required):

- `GET|PUT /api/student/profile`
- `POST /api/student/resume`
- `GET|PUT /api/student/skills`
- `GET /api/student/dashboard`
- `GET|POST|DELETE /api/student/saved-internships[/\:internshipId]`

Internships:

- `GET /api/internships`, `GET /api/internships/:id`
- `POST|GET /api/internships/:id/match`
- `POST /api/internships/:id/roadmap`

Admin:

- `POST /api/admin/login`
- `GET /api/admin/dashboard`, `/users`, `/internships/flagged`, `/scrape-sources`, `/scrape-jobs`, `/audit-logs`, `/system-logs`
- `PATCH /api/admin/users/:id/status`
- `PATCH /api/admin/internships/:id/approve|reject`
- `POST|PUT|DELETE /api/admin/scrape-sources[/\:id]`
- `POST /api/admin/scrape-sources/:id/run`

AI:

- `POST /api/resume/extract`, `/extract-skills`, `/internship-skills`, `/normalize-skill`, `/match-skills`, `/roadmap-recommendation`

## Matching formula

`finalScore = exact required coverage × 0.45 + semantic similarity × 0.25 + preferred coverage × 0.10 + project relevance × 0.10 + proficiency × 0.10`.

The response reports every component indirectly through exact matches, semantic pairs, missing skills, underdeveloped skills, explanation, model version, and calculation time. If MiniLM cannot load, the service labels the deterministic fallback model rather than presenting it as AI accuracy.

## Scrape source configuration

Selectors are stored in `ScrapeSource.selectors`; the static adapter supports `card`, `title`, `company`, `location`, `workMode`, `duration`, `stipend`, `description`, `skills`, `applicationUrl`, and `deadline`. A source cannot run unless it is enabled and both `robotsTxtAllowed` and `termsReviewed` are true. The operator must manually review robots.txt, terms, copyright/database rights, permitted frequency, and contact requirements for every source.

No live source is enabled by default. LinkedIn, Internshala, Wellfound, and other aggregators require explicit terms review or permission and may prohibit automated collection. Prefer official APIs/RSS and public company career pages that explicitly permit crawling. CAPTCHA, login, anti-bot controls, and access restrictions must never be bypassed.

## Security notes

Passwords use bcrypt cost 12. Access tokens are short-lived and kept in memory by the UI; rotated refresh tokens are hashed in MongoDB and delivered only through HTTP-only, Secure-in-production, SameSite=Strict cookies. APIs use Helmet, an exact CORS origin, rate limits, Mongo query sanitization, body limits, validation, account lockout, generic login errors, and RBAC. Admin mutations are audited. Resume MIME type and size are validated; production storage should additionally perform file-signature inspection, malware scanning, encryption, and object-storage access controls.

Forgot-password deliberately returns a generic response. Development logs the reset token; production must connect a transactional email provider without logging the token.

## Tests

```bash
npm test --prefix backend
PYTHONPATH=backend/ai_service python -m unittest discover backend/ai_service/tests
npm run build --prefix frontend
```

Run the complete release gate from the repository root with `npm run check`.

## Production operation

- Run the API with `NODE_ENV=production`; startup rejects missing MongoDB/CORS settings, weak or reused JWT secrets, non-HTTPS browser origins, and invalid numeric tuning values.
- Run the AI service behind a production WSGI server, for example `gunicorn --chdir backend/ai_service --workers 2 --threads 4 --timeout 120 --bind 0.0.0.0:5000 app:app`.
- Build the browser app with `VITE_API_URL` set to the public HTTPS API URL, then serve `frontend/dist` from a CDN or static host with SPA fallback to `index.html`.
- Run the scraper worker separately with `NODE_ENV=production npm run worker --prefix backend`; the API intentionally does not run its development cron scheduler in production.
- Configure the platform to use `/api/health/live` for liveness and `/api/health/ready` for readiness. Allow at least 10 seconds for graceful shutdown.
- Terminate TLS at the load balancer or edge proxy. Keep MongoDB, Redis, and the AI service on private networks, enable backups, and supply secrets through the hosting platform rather than files.

The checked-in Sites project can host the frontend only. A production API, MongoDB, Redis, AI-service URL, and hosted secrets must exist before the full application can be published.

Tests use fixtures/unit inputs and never contact live scrape targets. Expand integration tests with `mongodb-memory-server` in CI where binary downloads are permitted.

## Known limitations

- Live source permission and selectors are operator responsibilities; no third-party source ships enabled.
- Domain age, redirect-chain reputation, and official-career cross-post checks need approved external data providers.
- The MiniLM model downloads on first use unless pre-cached.
- Email delivery, two-factor verification, Redis/BullMQ workers, malware scanning, and production file storage are integration points, not bundled services.
- Stored parser fixtures are used only by tests and are not loaded or seeded at runtime.
