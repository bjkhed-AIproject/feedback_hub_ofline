# PRP: FeedbackHub

> Implementation blueprint for parallel agent execution

Precedence when sources disagree: this PRP, then `CLAUDE.md`, then `skills/*.md`.

---

## METADATA

| Field | Value |
|-------|-------|
| **Product** | FeedbackHub |
| **Type** | SaaS |
| **Version** | 1.0 |
| **Created** | 2026-12-12 |
| **Complexity** | Medium |

---

## PRODUCT OVERVIEW

**Description:** Businesses create feedback forms, share them through QR codes, and understand customer reviews with AI sentiment analysis and analytics.

**Value Proposition:** Customers give feedback in seconds from their phone, with no account. Owners see what is going wrong, and where, without reading every review.

**Target User:** Small businesses with in-person customers (assumed).

**MVP Scope:**
- [ ] Registration and login (email + Google)
- [ ] Generate feedback forms
- [ ] Share forms through QR codes
- [ ] Collect customer reviews
- [ ] AI sentiment analysis
- [ ] Feedback analytics dashboard

**Out of scope, do not build:** payments, email sending, password reset, email verification, admin panel, file uploads, CSV export.

---

## TECH STACK

| Layer | Technology | Skill Reference |
|-------|------------|-----------------|
| Backend | FastAPI + Python 3.11+ | skills/BACKEND.md |
| Frontend | React + TypeScript + Vite | skills/FRONTEND.md |
| Database | PostgreSQL + SQLAlchemy + Alembic | skills/DATABASE.md |
| Auth | JWT + bcrypt + Google OAuth | skills/BACKEND.md |
| UI | Chakra UI + Framer Motion | skills/FRONTEND.md |
| Charts | Recharts | - |
| AI | OpenAI API (`openai` SDK) | - |
| QR codes | `qrcode[pil]` (PNG and SVG) | - |
| Rate limiting | `slowapi` | - |
| Testing | pytest + Vitest + RTL | skills/TESTING.md |
| Deployment | Docker + GitHub Actions | skills/DEPLOYMENT.md |

### Corrections to the skill files

Agents must apply these instead of copying the skill code as is:

1. **UI components:** `GlassCard`, `GradientButton`, `PageWrapper`, `AnimatedList`, `AnimatedInput` and `MeshBackground` are written with Tailwind classes. Rebuild them with Chakra UI, keeping names and animations. Do not install Tailwind. Respect `prefers-reduced-motion`.
2. **Chakra version:** use one major version throughout, and follow that version's provider and component API.
3. **Password hashing:** `passlib` is unmaintained and breaks with recent `bcrypt` releases. Call `bcrypt` directly. Limit passwords to 8-72 bytes.
4. **API responses:** the skill's `/register` and `/me` return the ORM user. Always use `response_model=UserResponse` so `hashed_password` never leaks.
5. **Refresh tokens:** store a SHA-256 hash in `RefreshToken`, rotate on use, and give each token a unique `jti`. The skill only issues them.
6. **API client:** the skill's interceptor has no failure path. If refresh fails, clear tokens and go to `/login`. Share a single refresh request between concurrent 401s. Public pages must not trigger it.
7. **Typing:** the skill's `data: any` is forbidden by `CLAUDE.md`.
8. **Ports:** the frontend runs on 3000 everywhere. Set the Vite dev port to 3000 and map Docker `3000:80`.
9. **Nginx:** forward `X-Forwarded-For`, and trust it only from the proxy, so rate limits apply per customer rather than to everyone together.

---

## DATABASE MODELS

All tables have an integer `id`. Foreign keys use `ON DELETE CASCADE` unless noted. All times are timezone-aware UTC.

| Model | Fields | Indexes and constraints |
|-------|--------|-------------------------|
| **User** | email, hashed_password?, full_name?, is_active, is_verified, google_id?, avatar_url?, created_at, updated_at | unique email (stored lowercase), unique google_id |
| **RefreshToken** | user_id, token_hash, expires_at, revoked, created_at | unique token_hash |
| **Form** | user_id, public_id, title, description?, status, thank_you_message?, collect_contact, created_at, updated_at | unique public_id, index (user_id, status) |
| **Question** | form_id, type, label, options?, is_required, is_archived, position, created_at, updated_at | index (form_id, position) |
| **QRCode** | form_id, label, token, scan_count, created_at, updated_at | unique token |
| **Response** | form_id, qr_code_id? (`SET NULL`), customer_name?, customer_email?, submitted_at | index (form_id, submitted_at), index qr_code_id |
| **Answer** | response_id, question_id, rating_value?, text_value?, selected_options? | unique (response_id, question_id), check rating 1-5 |
| **SentimentResult** | response_id, status, label?, score?, model?, error?, analyzed_at? | unique response_id, index (status, label), check score -1 to 1 |

`?` means nullable. Generate `public_id` and `token` with `secrets.token_urlsafe`.

**Enums:**
- Form status: `draft`, `published`, `closed`
- Question type: `rating`, `text`, `single_choice`, `multiple_choice`
- Sentiment status: `pending`, `completed`, `failed`, `skipped`
- Sentiment label: `positive`, `neutral`, `negative`

---

## SHARED API CONTRACT

Backend and frontend agents work at the same time, so both must follow this exactly. All paths below are prefixed with `/api/v1`. JSON uses `snake_case`, and frontend types match it.

```yaml
Page<T>:          { items: T[], total: int, page: int, per_page: int }   # ?page=1&per_page=20, max 100
Error:            { detail: string, code: string }                       # 422 keeps FastAPI's default shape
Token:            { access_token, refresh_token, token_type }
User:             { id, email, full_name, avatar_url, is_verified, created_at }

QuestionInput:    { id?: int, type, label, options: string[] | null, is_required }   # order in array = position
Question:         { id, type, label, options, is_required, position }
FormInput:        { title, description, thank_you_message, collect_contact, questions: QuestionInput[] }
FormListItem:     { id, public_id, title, status, response_count, created_at }
Form:             { id, public_id, title, description, status, thank_you_message, collect_contact,
                    response_count, questions: Question[], created_at, updated_at }

QRCode:           { id, form_id, label, url, scan_count, response_count, created_at }

PublicForm:       { public_id, title, description, thank_you_message, collect_contact, questions: Question[] }
SubmitInput:      { src: string | null, customer_name: string | null, customer_email: string | null,
                    answers: [{ question_id, rating_value?, text_value?, selected_options? }] }

Sentiment:        { status, label, score, analyzed_at }
Answer:           { question_id, question_label, question_type, rating_value, text_value, selected_options }
Response:         { id, form_id, form_title, qr_code_label, customer_name, customer_email,
                    submitted_at, answers: Answer[], sentiment: Sentiment }

Summary:          { total_responses, average_rating: float | null,
                    sentiment: { positive, neutral, negative }, pending_sentiment }
TrendPoint:       { date, responses, average_rating: float | null, positive, neutral, negative }
QRStats:          { qr_code_id, label, form_title, scans, responses, conversion_rate: float | null }
```

---

## MODULES

### Module 1: Authentication
**Agents:** DATABASE-AGENT + BACKEND-AGENT + FRONTEND-AGENT

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | /auth/register | JSON `{email, password, full_name}`; 201 `User`, 409 if email is taken |
| POST | /auth/login | Form data `username`, `password`; returns `Token` |
| POST | /auth/refresh | `{refresh_token}`; rotates and returns `Token` |
| POST | /auth/logout | `{refresh_token}`; revokes it, 204 |
| GET | /auth/me | Current `User` |
| PUT | /auth/me | `{full_name}`; returns `User` |
| GET | /auth/google | Returns `{authorization_url, state}` |
| POST | /auth/google/callback | `{code, state}`; returns `Token` |

| Route | Page | Components |
|-------|------|------------|
| /login | LoginPage | LoginForm, GoogleLoginButton, GradientButton |
| /register | RegisterPage | RegisterForm, GoogleLoginButton |
| /auth/callback | GoogleCallbackPage | Loading and error states |
| /profile | ProfilePage | ProfileForm |

**Rules:**
- Google redirect URI is `{FRONTEND_URL}/auth/callback`
- `state` is signed and expires after 10 minutes. The frontend keeps it in `sessionStorage` and must reject a callback whose `state` does not match; the backend checks signature and expiry
- Link Google to an existing account only if Google reports the email as verified. Because local emails are not verified in the MVP, clear any existing password on that first link, so someone who pre-registered another person's email loses access. Revoke existing refresh tokens too
- Login errors never reveal whether an email exists
- If Google credentials are not set, `/auth/google` returns 503 and the rest of the app works

---

### Module 2: Feedback Forms
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /forms | `Page<FormListItem>`, optional `status` filter |
| POST | /forms | `FormInput`; creates a draft, 201 `Form` |
| GET | /forms/{id} | `Form` |
| PUT | /forms/{id} | `FormInput`; returns `Form` |
| DELETE | /forms/{id} | Deletes form and all its data, 204 |
| POST | /forms/{id}/publish | 400 if it has no questions |
| POST | /forms/{id}/close | Stops new responses |
| POST | /forms/{id}/duplicate | New draft without responses or QR codes, 201 |

| Route | Page | Components |
|-------|------|------------|
| /forms | FormsPage | FormCard, StatusBadge, EmptyState |
| /forms/new | FormBuilderPage | QuestionEditor, FormPreview |
| /forms/{id} | FormDetailPage | Tabs: Overview, Responses, QR Codes |
| /forms/{id}/edit | FormBuilderPage | Same as new |

**Rules:**
- `PUT` matches questions by `id`. No `id` creates one. A question left out is deleted if it has no answers, otherwise archived
- Changing the type of an answered question returns 409
- Choice questions need 2-20 unique options. At most 50 questions per form
- A closed form can be published again
- Deleting a form asks for confirmation and states how many responses will be lost

---

### Module 3: QR Code Sharing
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /forms/{id}/qr-codes | `QRCode[]` |
| POST | /forms/{id}/qr-codes | `{label}`; 201 `QRCode` |
| GET | /qr-codes/{id}/image | `?format=png\|svg`; image download |
| DELETE | /qr-codes/{id} | 204, responses are kept |

| Route | Page | Components |
|-------|------|------------|
| /forms/{id} (QR tab) | - | QRCodeCard, CreateQRCodeModal |

**Rules:**
- Encodes `{FRONTEND_URL}/f/{public_id}?src={token}`
- The image endpoint needs authentication, so fetch it as a blob through the API client, not with a plain `<img src>`
- Print quality: PNG at least 1000px wide, with the standard quiet zone
- Warn if `FRONTEND_URL` is localhost, since phones cannot open it. Warn if the form is not published

---

### Module 4: Review Collection
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /public/forms/{public_id} | `PublicForm`; 404 unless published |
| POST | /public/forms/{public_id}/scan | `{src}`; 204 |
| POST | /public/forms/{public_id}/responses | `SubmitInput`; 201 `{thank_you_message}` |
| GET | /forms/{id}/responses | `Page<Response>`; filters `sentiment`, `rating`, `date_from`, `date_to`, `qr_code_id` |
| GET | /responses/{id} | `Response` |
| DELETE | /responses/{id} | 204 |

| Route | Page | Components |
|-------|------|------------|
| /f/{public_id} | PublicFormPage | RatingInput, ChoiceInput, ThankYou |
| /forms/{id} (Responses tab) | - | ResponseCard, ResponseFilters, SentimentBadge |

**Rules:**
- Reject answers to unknown or archived questions, duplicates, wrong value types, unknown options and missing required answers. Reject completely empty submissions
- Text answers are limited to 2,000 characters
- Ignore an unknown `src`, or one belonging to another form, and save the response without a QR code
- Ignore contact details when `collect_contact` is off
- Increment `scan_count` atomically in SQL. The page counts once per browser session
- Rate limits per IP: submissions 10/minute, scans 30/minute, login and register 5/minute. Return 429
- The public page is mobile first, accessible by keyboard and screen reader, and loads no dashboard code

---

### Module 5: AI Sentiment Analysis
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /responses/{id}/sentiment | `Sentiment` |
| POST | /responses/{id}/sentiment/analyze | Runs again, 202 `Sentiment` with `pending`; 409 if there is no text |

No new pages. Adds SentimentBadge and a retry button to ResponseCard.

**Flow:**
1. Save the response and a `pending` result in one transaction (`skipped` if there is no text)
2. After commit, start a FastAPI `BackgroundTasks` job that opens its own database session
3. Send only question labels and text answers to OpenAI, with a timeout and at most 2 retries
4. Request structured output `{label, score}` and validate it with Pydantic
5. Save `completed`, or `failed` with a short error that contains no secrets

**Rules:**
- All OpenAI code lives in `services/sentiment_service.py`
- The prompt marks review text as data to classify and tells the model to ignore instructions inside it
- Model comes from `OPENAI_MODEL`. If the key or model is missing, mark `failed` with "Sentiment analysis is not configured"; the app must still start
- A restart can lose a running job, so retry is also allowed for `pending` results

---

### Module 6: Analytics Dashboard
**Agents:** BACKEND-AGENT + FRONTEND-AGENT

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /analytics/summary | `Summary` |
| GET | /analytics/trends | `TrendPoint[]`, one per day including empty days |
| GET | /analytics/qr-codes | `QRStats[]` |

All accept `form_id`, `date_from`, `date_to`. Default is the last 30 days, maximum 366.

| Route | Page | Components |
|-------|------|------------|
| /dashboard | DashboardPage | StatCard, TrendChart, SentimentChart, QRStatsTable, DateRangeFilter |
| /settings | SettingsPage | Color mode, link to profile, log out |

**Rules:**
- Include only the current user's data. Aggregate in SQL
- Join carefully: a response with several ratings must not be counted more than once in `total_responses`
- Only `completed` results count towards sentiment
- `scan_count` is an all-time total, so QR stats ignore the date range for both scans and responses, and the table is labelled "All time". `conversion_rate` is null when there are no scans
- Sentiment is never shown by color alone. New users see an empty state linking to `/forms/new`
- Recent reviews on the dashboard come from the selected form's `/forms/{id}/responses`; show them only when a form is selected

---

## PHASE EXECUTION PLAN

**Phase 1: Foundation (4 agents in parallel)**
- DATABASE-AGENT: `database.py`, all 8 models, Alembic setup and initial migration
- BACKEND-AGENT: `requirements.txt`, `main.py`, `config.py`, `exceptions.py`, package structure, rate limiter
- FRONTEND-AGENT: Vite setup, Chakra theme, base components, API client, `types/index.ts` from the contract, app layout
- DEVOPS-AGENT: Dockerfiles, `docker-compose.yml`, `docker-compose.dev.yml`, CI, `.env.example`, `.gitignore`

**File ownership, to prevent overwrites:**
- `config.py` and `requirements.txt`: BACKEND-AGENT. DATABASE-AGENT imports `settings.DATABASE_URL`
- `main.py` and `App.tsx`: foundation agents register every router and route up front with stubs. Module agents fill in their own files only
- The migration is generated after `config.py` and a running database exist

**Validation Gate 1:** pip install, alembic upgrade, npm install, docker-compose config

**Phase 2: Modules (backend + frontend in parallel per module)**
- Wave A: Authentication, Feedback Forms
- Wave B: QR Code Sharing, Review Collection, AI Sentiment Analysis, Analytics Dashboard

Wave B depends on `get_current_user` and the form ownership helper from Wave A.

**Validation Gate 2:** ruff check, mypy, npm lint, npm type-check

**Phase 3: Quality (3 agents in parallel)**
- TEST-AGENT: pytest + RTL tests, 80%+ backend coverage, OpenAI and Google mocked
- REVIEW-AGENT: security audit, performance review
- RESEARCH-AGENT: best practices and dependency advisories

Fix critical and high findings, then rerun all gates.

**Final Validation:** full test suite, docker build, health checks, and the end-to-end check below

---

## VALIDATION GATES

| Gate | Commands |
|------|----------|
| 1 | `docker-compose config`, `docker-compose up -d db`, `alembic upgrade head`, `npm install` |
| 2 | `ruff check backend/`, `mypy backend/app --ignore-missing-imports`, `npm run lint`, `npm run type-check` |
| 3 | `pytest --cov=app --cov-fail-under=80`, `npm test` |
| Final | `docker-compose up -d --build`, `curl -f localhost:8000/health`, `curl -f localhost:3000` |

**Environment notes:** tests use a separate PostgreSQL database, never the development one. The backend container runs `alembic upgrade head` before starting. `docker-compose.yml` passes `OPENAI_API_KEY` and `OPENAI_MODEL` through from the host and must work without a `.env` file.

**End-to-end check:** register, create and publish a form, create a QR code, submit a review through its URL while logged out, then confirm the response, its QR label, its sentiment status and the dashboard totals.

**Must-have tests:**
- A user gets 404 for another user's forms, QR codes, responses and sentiment
- Draft and closed forms reject submissions
- A review is saved when OpenAI fails, and customer name and email are never sent to it
- A used or revoked refresh token is rejected
- Editing a form never loses existing answers
- Analytics totals are correct for responses with several ratings

---

## ENVIRONMENT VARIABLES

Values can come from the operating system or an optional `.env` file.

```env
DATABASE_URL=postgresql://user:password@localhost:5432/feedbackhub
SECRET_KEY=your-secret-key
ALGORITHM=HS256
ACCESS_TOKEN_EXPIRE_MINUTES=30
REFRESH_TOKEN_EXPIRE_DAYS=7
GOOGLE_CLIENT_ID=your-client-id
GOOGLE_CLIENT_SECRET=your-client-secret
OPENAI_API_KEY=your-openai-key
OPENAI_MODEL=your-chosen-model
FRONTEND_URL=http://localhost:3000
VITE_API_URL=http://localhost:8000
```

`SECRET_KEY` and `DATABASE_URL` are required. Google and OpenAI values are optional, and only their features are disabled without them.

---

## NEXT STEP

```bash
/execute-prp PRPs/feedbackhub-prp.md
```
