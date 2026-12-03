# MediTrack — Deployment Guide

This guide covers the three separate deployments MediTrack needs:

1. **Frontend → Vercel** (static site)
2. **Backend → Render or Railway** (Spring Boot / Java 17)
3. **Database → managed MySQL 8**

> Vercel hosts the frontend only. It cannot run the Spring Boot server.
> The backend and database are deployed separately and connected via the
> public API URL and CORS. Do not announce a live link until every step in
> the [verification checklist](#verification-checklist) has passed.

---

## 1. Frontend — Vercel

### Prerequisites
- A GitHub account with this repository pushed (`TheSpaceOfRiri/meditrack-healthcare-management`).
- A Vercel account (sign in with GitHub).

### Steps
1. In Vercel, click **Add New → Project** and import `meditrack-healthcare-management`.
2. Set **Root Directory** to `frontend/`.
3. **Framework Preset:** Other (static — no build step, no framework).
4. **Build Command:** leave empty. **Output Directory:** `.` (the `frontend/` folder itself).
5. Before deploying, add your Firebase web config to `frontend/js/firebase-config.js` (see `docs/FIREBASE_SETUP.md`) — without it, the live site shows the Firebase setup message instead of working sign-up.
6. Optionally add the environment variable (only needed for MediTrack AI via the backend):
   - `VITE_API_URL` = `https://<your-backend-host>/api`
   - (also set `MEDITRACK_API_URL` to the same value as a fallback)
   - Replace `<your-backend-host>` with the real backend URL from step 2 below. Use the deployed backend URL, not `localhost`.
6. Deploy. Vercel assigns a URL like `https://meditrack-healthcare-management.vercel.app`.
7. The root `vercel.json` contains SPA rewrites (`/app`, `/app/*`, `/login`, `/register`, `/dashboard` → `/app.html`) so refreshing or directly opening a deep link does not produce a 404. Verify a refresh on `/app` after deploying.

### Notes
- The frontend reads the API URL from `window.MEDITRACK_API_URL` (settable before `js/api.js` loads) and otherwise defaults to `http://localhost:8080/api`. In production the Vercel variable is the source of truth.
- If Firebase is not configured, the auth pages show the Firebase setup message and sign-up / log-in are disabled. There are no sample accounts. If the backend is unreachable, MediTrack AI shows its setup message and the non-AI report viewer is used instead.

---

## 2. Backend — Render or Railway

### Render (recommended for a first deploy)
1. In Render, click **New → Web Service**, connect this GitHub repository.
2. **Root Directory:** `backend/`
3. **Environment:** Java. **Build Command:** `./mvnw clean package -DskipTests` (or `mvn clean package -DskipTests` if no wrapper is present).
   - Note: this repository does not ship a Maven wrapper (`mvnw`). Either run the build with the system Maven on Render's Java image, or add a wrapper locally with `mvn wrapper:wrapper` and commit it before deploying.
4. **Start Command:** `java -jar target/meditrack-1.0.0.jar`
5. Set environment variables (Render **Environment** tab — these are secrets, never commit them):
   - `SPRING_PROFILES_ACTIVE=prod`
   - `DB_URL` — JDBC URL of the managed MySQL (see step 3), e.g. `jdbc:mysql://<host>:3306/meditrack?useSSL=true&requireSSL=true&serverTimezone=UTC`
   - `DB_USER`, `DB_PASSWORD`
   - `JWT_SECRET` — at least 32 random characters (`openssl rand -base64 48`)
   - `FRONTEND_URL` — the exact Vercel URL, e.g. `https://meditrack-healthcare-management.vercel.app`
   - `AI_API_KEY`, `AI_API_URL`, `AI_MODEL` — optional; leave `AI_API_KEY` empty to run with the AI setup message + non-AI viewer
   - `FILE_UPLOAD_DIR` — Render's persistent disk path if you need uploads to survive restarts (by default uploads live on the ephemeral filesystem; for durable storage attach a disk or move to object storage)
6. Deploy and note the service URL, e.g. `https://meditrack-api.onrender.com`. The API base is `<url>/api`.

### Railway (alternative)
1. Create a Railway project, add this repository as a service with root directory `backend/`.
2. Railway detects the Java/Maven build; set the start command to `java -jar target/meditrack-1.0.0.jar`.
3. Add the same environment variables as above. If you use Railway's MySQL plugin, Railway provides `MYSQL_URL`-style variables — convert them to the `DB_URL` JDBC form.
4. Generate a public domain for the service and use it as the Vercel `VITE_API_URL`.

### CORS
The backend allows only `FRONTEND_URL` (plus `http://localhost:5173` / `http://localhost:3000` for local development) — see `CorsConfig.java`. If the frontend shows CORS errors in the browser console, check that `FRONTEND_URL` exactly matches the Vercel origin (no trailing slash).

---

## 3. Database — managed MySQL 8

Options: Railway MySQL plugin, Aiven for MySQL, or any managed MySQL 8 service.

1. Create a MySQL 8 database named `meditrack` (`utf8mb4`).
2. Create a least-privilege user (not root) for the app and grant it only on `meditrack.*`.
3. Apply the schema from your machine (or the provider's SQL console):
   ```bash
   mysql -h <host> -u <user> -p meditrack < database/schema.sql
   ```
4. For a **local testing** environment only, also apply the seed data:
   ```bash
   mysql -h <host> -u <user> -p meditrack < database/seed.sql
   ```
   Remember: the seed passwords are placeholders — replace them with real BCrypt hashes first (see `database/seed.sql`).
5. Do **not** apply `seed.sql` to a production database, and never load real patient data into a test database.

---

## 4. Wiring it together

| Piece | Value |
|---|---|
| Vercel `VITE_API_URL` / `MEDITRACK_API_URL` | `https://<backend-host>/api` |
| Backend `FRONTEND_URL` | `https://<vercel-app>.vercel.app` |
| Backend `DB_URL` / `DB_USER` / `DB_PASSWORD` | Managed MySQL credentials |
| Backend `JWT_SECRET` | Random 32+ character secret |

After changing any of these, redeploy the affected service (Vercel redeploys on push; Render/Railway restart on env change).

---

## Verification checklist

Open the Vercel URL and check every item. Do not announce the deployment until all pass.

- [ ] Landing page loads over HTTPS; no broken images or links; mobile layout (390 px) has no horizontal overflow.
- [ ] Refreshing `/app` (or `/app.html`) does not 404.
- [ ] `GET https://<backend-host>/api/health` returns `{"status":"UP"}`.
- [ ] Register a new patient (Firebase); you are redirected to log in, then land on the patient dashboard. Log in and out; wrong password shows a clear error.
- [ ] Open each role dashboard (patient / doctor / admin) with real accounts.
- [ ] Patient cannot open another patient's record (expect 403).
- [ ] Doctor search works; book a slot; booking the same doctor + slot twice fails with a clear message.
- [ ] Reschedule and cancel an appointment; notifications appear.
- [ ] Doctor creates a prescription; patient downloads the PDF.
- [ ] Patient uploads a PDF lab report (and a >10 MB file is rejected); doctor can view it; patient can download it.
- [ ] MediTrack AI: with no key, the setup message + non-AI viewer appear. With a key, the explanation includes the safety disclaimer.
- [ ] Admin approves a pending doctor (seed doctor id 3, Dr. Mehedi Hasan).
- [ ] Log out and log back in — data persists.
- [ ] Browser console shows no CORS errors and no failed API calls for the flows above.

## Troubleshooting

| Symptom | Likely cause / fix |
|---|---|
| MediTrack AI always shows "not configured" | `AI_API_KEY` is empty on the backend — set it and restart (see `docs/AI_SETUP.md`). |
| Firebase setup message on auth pages | `frontend/js/firebase-config.js` still has `REPLACE-ME` values — see `docs/FIREBASE_SETUP.md`. |
| CORS errors in the console | `FRONTEND_URL` on the backend does not exactly match the Vercel origin. |
| 401 on every API call | `JWT_SECRET` changed between backend restarts, or the token expired — log in again. |
| 500 on first login | Database not migrated — apply `database/schema.sql`; check `DB_URL`. |
| Uploads disappear after a backend restart | Uploads are on ephemeral storage — attach a persistent disk or move to object storage. |
| AI panel always shows "not configured" | `AI_API_KEY` is empty on the backend — set it and restart (see `docs/AI_SETUP.md`). |
