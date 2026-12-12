# INITIAL.md - FeedbackHub Product Definition

> FeedbackHub lets businesses create feedback forms, share them through QR codes, and understand customer reviews with AI sentiment analysis and analytics.

---

## PRODUCT

### Name
FeedbackHub

### Description
Business owners build a feedback form, print or display its QR code, and customers scan it to leave a review from their phone without creating an account. Each written review is analyzed by AI for sentiment, and a dashboard shows ratings, sentiment and response volume over time.

### Target User
Small businesses with in-person customers: restaurants, shops, salons, clinics. *(Assumed, not confirmed.)*

### Type
- [x] SaaS (Software as a Service)

---

## TECH STACK

| Layer | Choice |
|-------|--------|
| Backend | FastAPI + Python 3.11+ |
| Frontend | React + Vite + TypeScript |
| Database | PostgreSQL + SQLAlchemy |
| Auth | Email/password (JWT) + Google OAuth |
| UI | Chakra UI |
| AI | OpenAI API (sentiment analysis) |
| Payments | None |

---

## MODULES

All endpoints are prefixed with `/api/v1`.

### Module 1: Authentication (Required)

**Description:** Accounts for business owners. Customers never need an account.

**Models:**
```
User:
  - id, email (unique), hashed_password (nullable for Google users), full_name
  - is_active, is_verified, google_id (unique, nullable), avatar_url
  - created_at, updated_at

RefreshToken:
  - id, user_id (FK), token_hash, expires_at, revoked, created_at
```

**Endpoints:**
```
POST /auth/register         - Create account
POST /auth/login            - Login with email/password
POST /auth/refresh          - Rotate refresh token, return new access token
POST /auth/logout           - Revoke refresh token
GET  /auth/me               - Current user profile
PUT  /auth/me               - Update profile
GET  /auth/google           - Start Google OAuth (sets state)
POST /auth/google/callback  - Exchange code, verify state, return tokens
```

**Pages:**
```
/login          - Login
/register       - Registration
/auth/callback  - Google OAuth return page
/profile        - User profile (protected)
```

---

### Module 2: Feedback Forms

**Description:** Create and manage feedback forms.

**Models:**
```
Form:
  - id, user_id (FK), public_id (unique, unguessable), title, description
  - status: draft | published | closed
  - thank_you_message, collect_contact (bool)
  - created_at, updated_at

Question:
  - id, form_id (FK), type: rating | text | single_choice | multiple_choice
  - label, options (JSON, choice types only), is_required, is_archived, position
  - created_at, updated_at
```

**Endpoints:**
```
GET    /forms                 - List own forms (paginated, with response counts)
POST   /forms                 - Create form with questions
GET    /forms/{id}            - Get one
PUT    /forms/{id}            - Update form and questions
DELETE /forms/{id}            - Delete form and all its data
POST   /forms/{id}/publish    - Start accepting responses
POST   /forms/{id}/close      - Stop accepting responses
POST   /forms/{id}/duplicate  - Copy form as a new draft
```

**Pages:**
```
/forms            - List
/forms/new        - Form builder
/forms/{id}       - Detail (tabs: Overview, Responses, QR Codes)
/forms/{id}/edit  - Form builder in edit mode
```

---

### Module 3: QR Code Sharing

**Description:** Generate QR codes that open a form's public page. A form can have several codes (e.g. "Table 5", "Front desk") so owners can see where feedback comes from.

**Models:**
```
QRCode:
  - id, form_id (FK), label, token (unique), scan_count
  - created_at, updated_at
```

**Endpoints:**
```
GET    /forms/{id}/qr-codes    - List QR codes for a form
POST   /forms/{id}/qr-codes    - Create labelled QR code
GET    /qr-codes/{id}/image    - Download image (?format=png|svg)
DELETE /qr-codes/{id}          - Delete (its responses are kept)
```

QR codes encode `{FRONTEND_URL}/f/{public_id}?src={token}`. Images are generated on request, not stored.

**Pages:** QR Codes tab on `/forms/{id}`: create, preview, download, copy link.

---

### Module 4: Review Collection

**Description:** Public page where customers submit reviews, and an inbox where owners read them.

**Models:**
```
Response:
  - id, form_id (FK), qr_code_id (FK, nullable, SET NULL on delete)
  - customer_name, customer_email (nullable, only if collect_contact is on)
  - submitted_at

Answer:
  - id, response_id (FK), question_id (FK)
  - rating_value (1-5, nullable), text_value (nullable), selected_options (JSON, nullable)
```

**Endpoints:**
```
GET    /public/forms/{public_id}            - Get published form (no auth)
POST   /public/forms/{public_id}/scan       - Count a QR scan (no auth)
POST   /public/forms/{public_id}/responses  - Submit review (no auth, rate limited)
GET    /forms/{id}/responses                - List (filter: sentiment, rating, date, QR code)
GET    /responses/{id}                      - Get one
DELETE /responses/{id}                      - Delete one
```

**Pages:**
```
/f/{public_id}  - Public form, mobile first (no login), ends on a thank-you message
```
Owners read reviews in the Responses tab on `/forms/{id}`.

---

### Module 5: AI Sentiment Analysis

**Description:** Classify the written part of each review using the OpenAI API.

**Models:**
```
SentimentResult:
  - id, response_id (FK, unique)
  - status: pending | completed | failed | skipped
  - label: positive | neutral | negative (nullable until completed)
  - score (-1.0 to 1.0, nullable), model, error (nullable), analyzed_at
```

**Endpoints:**
```
GET  /responses/{id}/sentiment          - Get result
POST /responses/{id}/sentiment/analyze  - Run again, e.g. after a failure
```

**Behavior:**
- Runs in the background after submission, so the customer never waits for it
- An OpenAI failure never loses or blocks a review; it is marked `failed` and can be retried
- Responses without text are marked `skipped`
- Customer name and email are never sent to OpenAI

**Pages:** Sentiment badge and filter in the Responses tab.

---

### Module 6: Analytics Dashboard

**Description:** Turn responses into trends. Computed from existing tables, no new models.

**Endpoints** (all accept `form_id`, `date_from`, `date_to`):
```
GET /analytics/summary    - Total responses, average rating, sentiment split
GET /analytics/trends     - Responses, rating and sentiment over time
GET /analytics/qr-codes   - Scans, responses and conversion rate per QR code
```

**Pages:**
```
/dashboard  - Stat cards, trend charts, sentiment breakdown, recent reviews
/settings   - User settings and preferences
```

---

## MVP SCOPE

### Must Have (MVP)
- [x] User registration and login (email + Google)
- [x] Generate feedback forms
- [x] Share forms through QR codes
- [x] Collect customer reviews
- [x] AI sentiment analysis
- [x] Feedback analytics dashboard

### Nice to Have (Post-MVP)
- [ ] Email service: password reset, email verification, negative feedback alerts
- [ ] Admin panel
- [ ] File uploads (logos, review photos)
- [ ] Payments and paid plans
- [ ] CSV export

---

## ACCEPTANCE CRITERIA

### Authentication
- [ ] User can register and login with email/password
- [ ] User can login with Google; OAuth state is verified
- [ ] Access tokens refresh correctly, and logout revokes the refresh token
- [ ] Protected routes redirect to login

### Feedback Forms
- [ ] User can create, edit, duplicate, publish, close and delete forms
- [ ] All four question types work
- [ ] User gets a 404 for another user's form

### QR Code Sharing
- [ ] User can create labelled QR codes and download PNG and SVG
- [ ] Scanning a code on a phone opens the right form

### Review Collection
- [ ] Customer can submit a review without an account
- [ ] Draft and closed forms reject submissions
- [ ] Required questions and answer types are validated on the server
- [ ] Response is attributed to the QR code that was scanned

### AI Sentiment Analysis
- [ ] Written reviews get a label and score in the background
- [ ] Reviews are saved even when OpenAI is unavailable, and analysis can be retried

### Analytics Dashboard
- [ ] Figures match the underlying responses and respect form and date filters
- [ ] Dashboard has a helpful empty state for new users

### Quality
- [ ] All API endpoints documented in OpenAPI
- [ ] Backend test coverage 80%+ (OpenAI mocked in tests)
- [ ] Frontend TypeScript strict mode passes
- [ ] Docker builds and runs successfully

---

## SPECIAL REQUIREMENTS

### Security
- [x] Rate limiting on auth and public submission endpoints
- [x] Input validation and length limits on all endpoints
- [x] SQL injection prevention
- [x] XSS prevention (customer text is untrusted)
- [x] CSRF protection through the OAuth state parameter
- [x] Review text treated as data in AI prompts (prompt injection)

### Integrations
- [x] OpenAI API for sentiment analysis
- [x] Google OAuth
- [ ] Email service
- [ ] Payments
- [ ] File upload service

---

## AGENTS

| Agent | Role | Works On |
|-------|------|----------|
| DATABASE-AGENT | Creates all models and migrations | All database models |
| BACKEND-AGENT | Builds API endpoints and services | All modules' backends |
| FRONTEND-AGENT | Creates UI pages and components | All modules' frontends |
| DEVOPS-AGENT | Sets up Docker, CI/CD, environments | Infrastructure |
| TEST-AGENT | Writes unit and integration tests | All code |
| REVIEW-AGENT | Security and code quality audit | All code |

---

## RUN

```bash
/generate-prp INITIAL.md
/execute-prp PRPs/feedbackhub-prp.md
```
