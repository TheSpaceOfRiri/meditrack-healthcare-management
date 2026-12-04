# CareBridge — Deployment Guide

This guide covers the deployments CareBridge needs:

1. **Frontend → Vercel** (static site — live now)
2. **Backend → Render or Railway** (Spring Boot / Java 17 — to be done)
3. **Database → managed MySQL 8** (to be done)
4. **Firestore rules + seed/migration scripts** (parent steps, in order)

> **Current state (2026-12-04): only the frontend is deployed.** The Vercel site is
> live at <https://meditrack-healthcare-management.vercel.app/> (Firebase project
> `meditrack-3fd6f`, web config already in `frontend/js/firebase-config.js`).
> **There is no live backend, no live MySQL database, and no backend URL to
> announce.** Every host-dependent step below is written as "to be done" — do not
> announce a live backend URL until every item in the
> [verification checklist](#verification-checklist) has passed.

> Vercel hosts the frontend only. It cannot run the Spring Boot server.
> The backend and database are deployed separately and connected via the
> public API URL and CORS.

---

## 1. Frontend — Vercel

### Current state: live
- Live URL: <https://meditrack-healthcare-management.vercel.app/>
- GitHub repo: `TheSpaceOfRiri/meditrack-healthcare-management` (repo name unchanged).
- Vercel settings: **Root Directory** `frontend/`, **Framework Preset** Other
  (static — no build step, no framework), **Build Command** empty,
  **Output Directory** `.` (the `frontend/` folder itself).
- Auto-deploys from `main`. The root `vercel.json` (mirrored in `frontend/vercel.json`)
  contains SPA rewrites (`/app`, `/login`, `/register`, `/dashboard`, `/hospitals`,
  `/doctors`, `/diagnostics`, `/ai`, `/verify`, `/compare` → `/app.html`) so
  refreshing or directly opening a deep link does not produce a 404.
- Firebase web config is already in place (`frontend/js/firebase-config.js`,
  project `meditrack-3fd6f`, web app `meditrack-web`). Sign-up → login → patient
  dashboard works against Firebase today; no backend is needed for that flow.

### Wiring the backend URL (only once a backend exists)
`frontend/js/api.js` — the client for the optional Spring Boot backend — reads the
API base URL in this order:

1. `window.MEDITRACK_API_URL` (set by an inline `<script>` before `js/api.js` loads),
2. a `<meta name="meditrack-api-url" content="https://<backend-host>/api">` tag,
3. otherwise the fallback `http://localhost:8080/api`.

**A Vercel environment variable alone does not reach this static frontend.**
There is no build step, so `VITE_API_URL` is never inlined into the served files —
setting it on Vercel by itself has no effect. To point the deployed frontend at a
real backend, add one of the two mechanisms above to `frontend/app.html` (before
the `js/api.js` script tag), e.g.:

```html
<script>window.MEDITRACK_API_URL = "https://<your-backend-host>/api";</script>
```

Use the deployed backend URL, never `localhost`. Until then, leave the default in
place: the frontend keeps working against Firebase, and the AI/discovery features
that need the backend show their honest "unavailable" message instead of invented
data. (`.env.example` documents both `VITE_API_URL` and `MEDITRACK_API_URL` for
local development; only `MEDITRACK_API_URL` / the meta tag is read by the code.)

### Notes
- If Firebase is not configured, the auth pages show the Firebase setup message
  and sign-up / log-in are disabled. There are no sample accounts.
- If the backend is unreachable, CareBridge AI shows its setup message and the
  non-AI report viewer is used instead; the AI discovery page falls back to a
  plain search over the Firestore catalogue.

---

## 2. Backend — Render or Railway (to be done)

No backend is deployed yet. The steps below are the plan, not a record of a
deployment. The backend is Spring Boot 3.3.5 / Java 17, Maven (no `mvnw` in the
repo), artifact `target/meditrack-1.0.0.jar` (artifact id unchanged).

### Render (recommended for a first deploy)
1. In Render, click **New → Web Service**, connect this GitHub repository.
2. **Root Directory:** `backend/`
3. **Environment:** Java. **Build Command:** `mvn clean package -DskipTests`
   (or `./mvnw clean package -DskipTests` if a wrapper is added first — the repo
   does not ship one; either run the build with the system Maven on Render's Java
   image, or add a wrapper locally with `mvn wrapper:wrapper` and commit it).
4. **Start Command:** `java -jar target/meditrack-1.0.0.jar`
5. Set environment variables (Render **Environment** tab — these are secrets,
   never commit them). Every variable is documented in `.env.example`; the full
   table is below.
6. Deploy and note the service URL, e.g. `https://carebridge-api.onrender.com`.
   The API base is `<url>/api`. **Do not announce this URL until the
   verification checklist passes.**

### Railway (alternative)
1. Create a Railway project, add this repository as a service with root directory
   `backend/`.
2. Railway detects the Java/Maven build; set the start command to
   `java -jar target/meditrack-1.0.0.jar`.
3. Add the same environment variables as below. If you use Railway's MySQL plugin,
   Railway provides `MYSQL_URL`-style variables — convert them to the `DB_URL`
   JDBC form.
4. Generate a public domain for the service and use it as the frontend's
   `window.MEDITRACK_API_URL` (see §1).

### Environment variables (exact table)

| Variable | Required | Value / notes |
|---|---|---|
| `SPRING_PROFILES_ACTIVE` | Yes | `prod` |
| `DB_URL` | Yes | JDBC URL of the managed MySQL (§3), e.g. `jdbc:mysql://<host>:3306/carebridge?useSSL=true&requireSSL=true&serverTimezone=UTC` |
| `DB_USER`, `DB_PASSWORD` | Yes | Least-privilege MySQL user for the app |
| `JWT_SECRET` | **Yes** | At least 32 random characters (`openssl rand -base64 48`). **The backend refuses to start** (Phase 7 fail-fast in `JwtUtil`) when this is still the `CHANGE_ME_…` placeholder, blank, or shorter than 32 characters. Never commit a real secret. |
| `JWT_EXPIRATION_MS` | No | `86400000` (24 h) default |
| `FRONTEND_URL` | Yes | The exact Vercel origin, e.g. `https://meditrack-healthcare-management.vercel.app` (no trailing slash) |
| `FILE_UPLOAD_DIR` | No | `uploads` default. Uploads live on the host filesystem and are lost on restart without a persistent disk — attach a disk or move to object storage for durable uploads |
| `MAX_FILE_SIZE_MB` | No | `10` default |
| `SENDGRID_API_KEY` | Yes, for OTP | SendGrid free tier (100 emails/day). Empty = OTP endpoints answer 503 "email service not configured" — nothing is simulated |
| `SENDGRID_FROM_EMAIL` | Yes, for OTP | Verified sender address, e.g. `noreply@carebridge.example` |
| `EMAIL_PROVIDER` | No | `sendgrid` default |
| `OTP_EXPIRY_MINUTES` | No | `10` default |
| `OTP_MAX_ATTEMPTS` | No | `5` default |
| `OTP_RESEND_COOLDOWN_SECONDS` | No | `60` default |
| `OTP_MAX_RESENDS_PER_HOUR` | No | `3` default |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Yes, for OTP password reset | Service-account JSON for Firebase project `meditrack-3fd6f`, as an env var (preferred) — **never commit it**. Absent = OTP password reset answers 503; everything else works |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | Alternative | Path to the service-account JSON file instead of the env var |
| `AI_API_KEY` | No | Provider key for CareBridge AI. Empty = AI answers 503 / discovery returns plain search results — no fake AI output |
| `AI_API_URL` | No | `https://api.openai.com/v1/chat/completions` default |
| `AI_MODEL` | No | `gpt-4o-mini` default |
| `MAIL_HOST`, `MAIL_PORT`, `MAIL_USERNAME`, `MAIL_PASSWORD` | No | Optional SMTP for password-reset emails (legacy path); empty by default |

### CORS
The backend allows only `FRONTEND_URL` plus `http://localhost:5173` and
`http://localhost:3000` for local development — see `CorsConfig.java`. There is no
`"*"`. If the frontend shows CORS errors in the browser console, check that
`FRONTEND_URL` exactly matches the Vercel origin (no trailing slash).

### Health check
`GET /api/health` returns `{"status":"UP","service":"CareBridge API"}`. Use it as
the Render/Railway health-check path.

---

## 3. Database — managed MySQL 8 (to be done)

No live MySQL host exists yet. Options: Railway MySQL plugin, Aiven for MySQL,
or any managed MySQL 8 service.

1. Create a MySQL 8 database (e.g. named `carebridge`, `utf8mb4`).
2. Create a least-privilege user (not root) for the app and grant it only on that
   database.
3. On first backend start, Flyway applies the versioned migrations automatically
   (`backend/src/main/resources/db/migration/`): `V1__initial_schema.sql` (baseline)
   then `V2__carebridge_multi_hospital.sql` (multi-hospital model). **Never edit
   V1 or V2** — schema changes go in a new `V3__…` migration. `ddl-auto=validate`:
   Hibernate never drops or alters tables.
4. For a **sample catalogue only**, apply the seed after V2 on a database that
   already has the legacy `database/seed.sql` rows (it links seed doctors 1–3):
   ```bash
   mysql -h <host> -u <user> -p carebridge < database/seed-carebridge.sql
   ```
   The seed is catalogue only (7 Dhaka hospitals/centres, diagnostic tests and
   prices, affiliations, schedules) — every row is clearly labelled `is_sample=1`
   / "Sample". It contains **no users, no patients, no passwords**.
5. Do **not** apply `database/seed.sql` to a production database, and never load
   real patient data into a test database. The legacy `database/schema.sql` is
   frozen history (copied under `database/meditrack-legacy/`) — do not re-apply it
   to a Flyway-managed database.

---

## 4. Firestore rules — publish step (to be done)

The rewritten rules live in `firestore.rules` at the repo root (hospital-level
isolation; `otpVerifications` denied to all clients — server-side only). They
have **not** been published and **not** been tested in the emulator yet.

1. Test them first with the Firebase emulator / rules playground, signed in as
   each role (patient, doctor, hospital admin, platform admin) — the Phase 5
   exit criteria require a per-role sign-in check against live Firestore.
2. Only after that testing passes, publish:
   ```bash
   firebase deploy --only firestore:rules
   ```
3. Never publish untested rules: a mistake here either leaks data between
   hospitals or breaks a dashboard.

---

## 5. Firestore seed + migration scripts (parent steps, in order)

These scripts need a Firebase service account and were **not run** during the
build. Run them in this order, from a machine with the service account:

1. **Dry-run the migration first** (additive only, never deletes; renames
   `ADMIN` → `PLATFORM_ADMIN`, adds `emailVerified`/`firebaseUid`, adds null
   `hospitalId`/`slotId`/`diagnosticServiceId` where missing):
   ```bash
   node scripts/migrate-firestore-carebridge.js --dry-run
   ```
   Check the output — it logs a line confirming `rubidaoishe@gmail.com` was kept.
2. **Apply the migration:**
   ```bash
   node scripts/migrate-firestore-carebridge.js --apply
   ```
3. **Seed the sample catalogue** (same hospitals/tests/fees as the SQL seed;
   every document carries `isSample: true` and `sampleLabel: "Sample"`; the
   script refuses to write any doc missing the Sample label):
   ```bash
   node scripts/seed-firestore.js
   ```
   The seed needs `FIREBASE_SERVICE_ACCOUNT_JSON` set. Note: no
   `doctorHospitals` / `schedules` / `appointmentSlots` are seeded in
   Firestore — they reference live doctor accounts by Firebase UID and are
   linked once real providers exist.
4. **Backups first:** a Firestore export needs a Cloud Storage bucket, which
   needs the Blaze billing upgrade (declined so far). There is currently **no
   export backup of the live Firestore data** — see the migration plan §7
   Phase 0. Do not run any destructive step until that is resolved.

---

## 6. Wiring it together

| Piece | Value |
|---|---|
| Frontend `window.MEDITRACK_API_URL` / `<meta name="meditrack-api-url">` | `https://<backend-host>/api` (only once §2 is deployed) |
| Backend `FRONTEND_URL` | `https://meditrack-healthcare-management.vercel.app` |
| Backend `DB_URL` / `DB_USER` / `DB_PASSWORD` | Managed MySQL credentials (§3) |
| Backend `JWT_SECRET` | Random 32+ character secret (required — backend will not start without it) |
| Backend `SENDGRID_API_KEY` + `SENDGRID_FROM_EMAIL` | OTP email delivery |
| Backend `FIREBASE_SERVICE_ACCOUNT_JSON` | OTP password reset |

After changing any of these, redeploy the affected service (Vercel redeploys on
push; Render/Railway restart on env change).

---

## 7. MySQL cutover decision (Phase 7)

**Decision: Firestore (Firestore + Firebase Auth) REMAINS the live data store
until a managed MySQL + backend host exists.** Spring Boot is the trusted
service layer (OTP email verification, AI discovery, affiliation/approval
enforcement, prescription PDF). The MySQL schema (Flyway V1+V2) is deploy-ready,
but **no live MySQL host exists and no data has been migrated** — the two planes
are not yet bridged (no Firebase Admin SDK token verification in the backend
yet; the Admin SDK is present only for the OTP password-reset path).

A future cutover to MySQL as the canonical store needs, as open items (not done):

- a **backend host decision** (Render vs Railway) and a **managed MySQL host**;
- a **Firestore → MySQL data-migration runbook** covering `users`,
  `appointments`, `prescriptions`, `labReports` plus the new catalogue
  collections (`hospitals`, `doctorHospitals`, `schedules`, `appointmentSlots`,
  `diagnosticCentres`, `diagnosticTests`, `diagnosticServices`, `reviews`,
  `savedProviders`) — including how Firebase UIDs map to MySQL user ids and how
  the live accounts (including `rubidaoishe@gmail.com`) are preserved;
- a **cutover window** with the live site kept working throughout, and a
  rollback plan.

Until those exist, do not present MySQL as the live store anywhere.

---

## Verification checklist

Open the Vercel URL and check every item. Do not announce any deployment until
all pass.

- [ ] CI is green on `main` (`mvn -B verify` — backend tests pass).
- [ ] `GET https://<backend-host>/api/health` returns
      `{"status":"UP","service":"CareBridge API"}`.
- [ ] Unauthenticated `GET https://<backend-host>/api/appointments/mine` returns
      401 with a JSON body (`{"status":401,"error":"Unauthorized",…}`), not a
      redirect or an HTML page.
- [ ] Landing page loads over HTTPS; no broken images or links; mobile layout
      (390 px) has no horizontal overflow.
- [ ] Refreshing `/app` (or `/app.html`) does not 404.
- [ ] Register a new patient (Firebase); you are redirected to log in, then land
      on the patient dashboard. Log in and out; wrong password shows a clear error.
- [ ] OTP email arrives in a real inbox (send → verify → resend cooldown); with
      no SendGrid key the endpoints answer 503 and nothing is simulated.
- [ ] Open each role dashboard (patient / doctor / hospital admin / platform
      admin) with real accounts.
- [ ] Patient cannot open another patient's record (expect 403).
- [ ] Hospital/doctor discovery returns real results (sample catalogue labelled
      "Sample"); compare fees; book a real slot; booking the same slot twice
      fails with a clear message.
- [ ] Reschedule and cancel an appointment; notifications appear.
- [ ] Doctor creates a prescription; patient downloads the PDF (heading reads
      "CareBridge — Prescription").
- [ ] Patient uploads a PDF lab report (and a >10 MB file is rejected); doctor can
      view it; patient can download it.
- [ ] CareBridge AI: with no key, the setup message + non-AI viewer appear
      (explain answers 503). With a key, the explanation includes the safety
      disclaimer. The discovery assistant returns real matching providers or an
      honest "no match" (e.g. "cardiologist in Dhaka under ৳1500").
- [ ] Platform admin approves a pending hospital; hospital admin manages only
      their own hospital.
- [ ] Firestore rules published only after per-role emulator/playground testing.
- [ ] Log out and log back in — data persists.
- [ ] Browser console shows no CORS errors and no failed API calls for the flows above.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| CareBridge AI always shows "not configured" | `AI_API_KEY` is empty on the backend — set it and restart (see `docs/AI_SETUP.md`). |
| Firebase setup message on auth pages | `frontend/js/firebase-config.js` still has `REPLACE-ME` values — see `docs/FIREBASE_SETUP.md`. |
| CORS errors in the console | `FRONTEND_URL` on the backend does not exactly match the Vercel origin. |
| 401 on every API call | `JWT_SECRET` changed between backend restarts, or the token expired — log in again. |
| Backend will not start: "JWT_SECRET is not configured" | `JWT_SECRET` is still the placeholder, blank, or shorter than 32 characters — set a real secret (`openssl rand -base64 48`) on the host. |
| 500 on first login | Database not migrated — Flyway V1+V2 must have applied; check `DB_URL` and the backend logs. |
| 503 from `/api/auth/send-otp` | `SENDGRID_API_KEY` / `SENDGRID_FROM_EMAIL` not set — see `docs/OTP_SETUP.md`. |
| 503 from `/api/auth/reset-password-with-otp` | `FIREBASE_SERVICE_ACCOUNT_JSON` not set on the backend. |
| Uploads disappear after a backend restart | Uploads are on ephemeral storage — attach a persistent disk or move to object storage. |
| AI panel always shows "not configured" | `AI_API_KEY` is empty on the backend — set it and restart (see `docs/AI_SETUP.md`). |
