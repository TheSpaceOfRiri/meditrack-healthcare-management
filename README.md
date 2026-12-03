# MediTrack — Smart Healthcare Management Platform

> A complete, modern, full-stack healthcare management platform connecting patients, doctors, and administrators through one centralized system: appointment booking, electronic medical records (EMR), prescriptions, laboratory reports, MediTrack AI report explanations, and notifications.

**Repository:** https://github.com/TheSpaceOfRiri/meditrack-healthcare-management

> **Live site:** https://meditrack-healthcare-management.vercel.app/ (frontend only — see [Deployment](#deployment)). This repository is the complete source tree.

> **Real accounts only.** The frontend uses Firebase Authentication — sign up with a real email address (see [Firebase setup](#firebase-setup)). There are no sample accounts or sample logins. The backend `database/seed.sql` file contains fictional seed rows for local Spring Boot testing only — never add real patient information, real medical documents, or actual personal health records to this repository.

---

## Table of contents

- [Features](#features)
- [User roles](#user-roles)
- [Technology stack](#technology-stack)
- [Architecture](#architecture)
- [Project structure](#project-structure)
- [Quick start (local)](#quick-start-local)
- [Database setup](#database-setup)
- [Environment variables](#environment-variables)
- [AI API configuration (MediTrack AI)](#ai-api-configuration-meditrack-ai)
- [Firebase setup](#firebase-setup)
- [Accounts](#accounts)
- [API overview](#api-overview)
- [Deployment](#deployment)
- [Security & privacy](#security--privacy)
- [Testing checklist](#testing-checklist)
- [Screenshots](#screenshots)
- [Contributing](#contributing)
- [License](#license)

---

## Features

### Patients
- Registration, secure login, password reset, profile management (photo, date of birth, contact, address, emergency contact, blood group, allergies, existing conditions).
- Personalized dashboard: upcoming / previous appointments, recent prescriptions, recent lab reports, medical-history overview, notifications, quick actions.
- Doctor search by name or specialization; doctor profiles with available dates and time slots.
- Appointment booking (in-person or online), rescheduling, cancellation, status tracking. **Double-booking of the same doctor and time slot is prevented** by a database unique constraint *and* a service-level check.
- Upload laboratory reports (PDF, JPG, JPEG, PNG; max 10 MB per file) with test name, date, and category; view and download own reports.
- View and download prescriptions as PDF; print prescriptions.
- **MediTrack AI** — plain-language explanations of lab reports (see [AI safety](#ai-api-configuration-meditrack-ai)).
- In-app notification centre with read/unread status.

### Doctors
- Dedicated dashboard: today's appointments, upcoming appointments, appointment requests, patient list, patient search.
- View only the patient records they are authorized to view (patients with an appointment / assigned relationship).
- Add consultation notes and clinical observations to the EMR.
- Create and manage prescriptions (medication, dosage, frequency, duration, instructions, follow-up), download/print as PDF.
- Review authorized lab reports.
- Update appointment status (confirm / complete / cancel / no-show).

### Administrators
- Platform statistics and appointment statistics dashboards.
- Approve / suspend / manage doctor accounts (doctor onboarding is admin-approved).
- Manage patients, specializations, reported issues, and system settings.
- Monitor platform activity and audit logs.
- **Admins do not get unrestricted access to private medical records.** Sensitive record access requires explicit permission and is logged (see `audit_logs`).

### Platform-wide
- Role-based access control enforced **on the backend** (Spring Security + service-layer checks), not only by hiding buttons in the frontend.
- Notifications for confirmations, cancellations, reschedules, upcoming appointments, new prescriptions, and new lab report uploads.
- Audit logs for sensitive record access and changes.
- Responsive design for desktop, tablet, and mobile.
- Every button in the frontend does something — no dead buttons. When Firebase is not configured, auth pages show a clear setup message instead of working sign-up.

---

## User roles

| Role | Can do |
|---|---|
| **Patient** | Manage own profile; book/manage appointments; view own records; upload lab reports; view/download own prescriptions; use MediTrack AI. |
| **Doctor** | Manage professional profile; view assigned patients; manage appointments; review authorized records; add consultation notes; create prescriptions; review lab reports. |
| **Administrator** | Manage users; approve doctors; manage specializations; view statistics; manage reported issues and settings; monitor activity. Admins cannot freely browse private medical records. |

---

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | HTML5, CSS3, vanilla JavaScript (no build step), Inter font, responsive layouts |
| Backend | Java 17, Spring Boot 3.3, Spring Security, Spring Data JPA / Hibernate, Bean Validation |
| Database | MySQL 8 (InnoDB, `utf8mb4`) |
| Auth | JWT (JJWT), BCrypt password hashing |
| PDF | OpenPDF (prescription PDF generation) |
| API docs | springdoc-openapi (Swagger UI at `/swagger-ui.html` when running) |
| AI | Pluggable AI API through the backend (see [AI setup](docs/AI_SETUP.md)); never called directly from the browser |
| Hosting (planned) | Vercel (frontend), Render / Railway (Spring Boot backend), managed MySQL |

---

## Architecture

```
                          +------------------+
                          |  Vercel (static) |
                          |  frontend/       |
                          |  index.html      |
                          |  app.html        |
                          +--------+---------+
                                   | HTTPS / fetch
                                   | window.MEDITRACK_API_URL
                                   v
+-------------+        +------------------+        +------------------+
|  Browser /  |        |  Spring Boot 3   |        |  MySQL 8         |
|  mobile     +------->|  REST API :8080  +------->|  meditrack db    |
|  (JWT in    |        |  Security + JWT  |  JPA   |  13 tables       |
|  memory)    |        |  Services, PDF,  |        |  schema.sql      |
+-------------+        |  AI proxy        |        +------------------+
                       +--------+---------+
                                | server-side only
                                v
                       +------------------+
                       |  AI provider API |
                       |  (optional, key  |
                       |   in env only)   |
                       +------------------+
```

- The frontend never talks to the AI provider or the database directly. All data goes through the Spring Boot REST API under `/api`.
- Uploaded lab reports are stored on the server filesystem under `uploads/` (configurable via `FILE_UPLOAD_DIR`; not committed to git) with validated content type, extension, and a 10 MB limit, and served only to authorized users.
- The frontend's primary auth is Firebase (see [Firebase setup](#firebase-setup)): sign up with a real email, then log in to reach your role dashboard. If Firebase is not configured, the auth pages show a clear setup message and sign-up / log-in stay disabled — there are no sample accounts. The optional Spring Boot API is used only for MediTrack AI when `window.MEDITRACK_API_URL` is set; it defaults to `http://localhost:8080/api` for local development.

---

## Project structure

```
meditrack-healthcare-management/
├── README.md
├── .env.example
├── .gitignore
├── vercel.json                  # SPA rewrites for /app/* -> frontend
├── frontend/
│   ├── index.html               # Landing page
│   ├── app.html                 # App shell: login/register + all dashboards
│   ├── css/style.css
│   └── js/
│       ├── api.js               # Optional Spring Boot API client
│       └── app.js               # Routing, dashboards, booking, EMR, AI panel
├── backend/
│   ├── pom.xml
│   └── src/main/java/com/meditrack/
│       ├── MediTrackApplication.java
│       ├── config/              # Security, CORS, JWT, OpenAPI
│       ├── model/               # 13 JPA entities + enums
│       ├── repository/          # Spring Data JPA repositories
│       ├── service/             # Business logic (incl. double-booking check)
│       ├── controller/          # REST controllers under /api
│       ├── dto/                 # Request/response records
│       ├── exception/           # Global exception handler
│       └── security/            # JWT filter, UserDetailsService
│   └── src/main/resources/
│       ├── application.properties
│       └── application-prod.properties
├── database/
│   ├── schema.sql               # MySQL 8 DDL, all 13 tables
│   └── seed.sql                 # Fictional test seed for local backend only
└── docs/
    ├── DEPLOYMENT.md
    ├── FIREBASE_SETUP.md
    └── AI_SETUP.md
```

---

## Quick start (local)

### Prerequisites
- Java 17+ (`java -version`)
- Maven 3.9+ (`mvn -version`)
- MySQL 8 (`mysql --version`)
- A modern browser (or `npx serve` / any static server for the frontend)

### 1. Clone
```bash
git clone https://github.com/TheSpaceOfRiri/meditrack-healthcare-management.git
cd meditrack-healthcare-management
```

### 2. Configure environment
```bash
cp .env.example .env
# Edit .env — set DB_URL, DB_USER, DB_PASSWORD, JWT_SECRET (see below).
# Never commit .env. Never put real credentials in application.properties.
```

### 3. Create the database
```bash
mysql -u root -p < database/schema.sql
mysql -u root -p meditrack < database/seed.sql
```
See [Database setup](#database-setup).

### 4. Run the backend
```bash
cd backend
mvn spring-boot:run
# API at http://localhost:8080/api
# Swagger UI at http://localhost:8080/swagger-ui.html
# Health check: GET http://localhost:8080/api/health  ->  {"status":"UP"}
```

### 5. Run the frontend
```bash
# From the repository root — any static server works, e.g.:
npx serve frontend
# or:
python3 -m http.server 5173 --directory frontend
# Open http://localhost:5173/ (landing) and http://localhost:5173/app.html
```
The frontend defaults to `http://localhost:8080/api`. To point it elsewhere, set `window.MEDITRACK_API_URL` before `js/api.js` loads, or set the `VITE_API_URL` / `MEDITRACK_API_URL` variable at deploy time (see `frontend/js/api.js`).

---

## Database setup

MySQL 8, InnoDB, `utf8mb4` / `utf8mb4_unicode_ci`.

```sql
CREATE DATABASE IF NOT EXISTS meditrack
  CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
```

- **Schema:** `database/schema.sql` — creates all 13 tables with foreign keys, indexes, and constraints, including:
  - `appointments`: `UNIQUE KEY uk_doctor_slot (doctor_id, appointment_date, start_time)` plus a `status` check, so the same doctor cannot be double-booked for the same slot even under concurrent requests.
  - `users.email` unique; `doctors.license_number` unique; `prescription_items` linked to `prescriptions`; `lab_reports` linked to patients (and optionally a doctor / appointment).
- **Seed data:** `database/seed.sql` — fictional test rows (users, specializations, doctors, appointments, prescriptions, lab reports) for local backend testing only.
  - Passwords in `seed.sql` are **BCrypt placeholder hashes** (`$2a$10$...` marked `REPLACE-ME`). They are *not* working passwords. Before using the seed data for local backend testing, generate real BCrypt hashes with the backend's `PasswordEncoder` and replace the placeholders — see the note in `database/seed.sql`.
- **Migrations:** for production, use the SQL files as the source of truth and apply them in order (`schema.sql`, then `seed.sql` only for local testing environments). Flyway/Liquibase can be added later; the DDL is written to be migration-friendly.

Tables: `users`, `patients`, `doctors`, `specializations`, `appointments`, `medical_records`, `diagnoses`, `prescriptions`, `prescription_items`, `lab_reports`, `ai_explanations`, `notifications`, `audit_logs`.

---

## Environment variables

Copy `.env.example` to `.env` and fill in real values. **Never commit `.env`.**

| Variable | Required | Example / notes |
|---|---|---|
| `DB_URL` | Yes | `jdbc:mysql://localhost:3306/meditrack?createDatabaseIfNotExist=true&useSSL=false&serverTimezone=UTC` |
| `DB_USER` | Yes | `meditrack_app` (least-privilege DB user, not root) |
| `DB_PASSWORD` | Yes | A long random password, stored only in `.env` / host secrets |
| `JWT_SECRET` | Yes | At least 32 random characters; used to sign JWTs |
| `JWT_EXPIRATION_MS` | No | `86400000` (24 h) |
| `AI_API_KEY` | No | Provider key for MediTrack AI; if unset, AI shows the setup message + non-AI viewer |
| `AI_API_URL` | No | Provider endpoint, e.g. `https://api.openai.com/v1/chat/completions` (or a Gemini-compatible endpoint) |
| `AI_MODEL` | No | e.g. `gpt-4o-mini` (or your provider's model id) |
| `FILE_UPLOAD_DIR` | No | `uploads` (relative to backend working directory) |
| `MAX_FILE_SIZE_MB` | No | `10` |
| `FRONTEND_URL` | Yes (prod) | e.g. `https://meditrack-healthcare-management.vercel.app` — used for CORS |
| `VITE_API_URL` / `MEDITRACK_API_URL` | Frontend | Public API base URL for the deployed frontend, e.g. `https://<backend-host>/api` |
| `SPRING_PROFILES_ACTIVE` | No | `prod` in production |

Backend properties read these via `${VAR:default}` placeholders in `application.properties` — no real credential is stored in the repository.

---

## AI API configuration (MediTrack AI)

Full guide: [docs/AI_SETUP.md](docs/AI_SETUP.md).

1. Set `AI_API_KEY`, `AI_API_URL`, and `AI_MODEL` in the backend environment (never in frontend code).
2. Restart the backend. `GET /api/ai/status` reports `configured: true/false` (it never returns the key).
3. A patient selects one of their lab reports and asks for an explanation. The backend sends the report text (extracted where technically possible) to the AI provider with a safety-constrained prompt, stores the explanation in `ai_explanations`, and returns it.

**Safety rules enforced by the prompt and the UI:**
- The AI must **not** diagnose diseases, prescribe medication, or recommend changing/stopping medication.
- It must **not** present uncertain interpretations as confirmed facts.
- It must explain that reference ranges vary between laboratories and patient circumstances.
- It must advise discussing abnormal or concerning results with a qualified healthcare professional, and that it does not replace professional consultation.
- If a report suggests a potentially urgent issue, it must advise **prompt medical attention** rather than attempting to manage the situation.
- Every AI explanation is shown with a visible disclaimer and a "Discuss with your doctor" action.

**If the AI API is not configured:** the AI panel shows a clear setup message ("MediTrack AI is not configured on this deployment…") and the patient can still use the **non-AI report viewer** — report details, test names, flagged high/low values, and reference ranges as printed on the report, with no interpretation added.

---

## Firebase setup

The Vercel frontend uses **Firebase Authentication (email/password)**,
Firestore and Firebase Storage. Full step-by-step guide:
[docs/FIREBASE_SETUP.md](docs/FIREBASE_SETUP.md).

1. Create a Firebase project, enable **Email/Password** sign-in,
   Firestore and Storage.
2. Copy your web app config into `frontend/js/firebase-config.js`
   (replace every `REPLACE-ME` value). Until then the auth pages show a
   clear "Firebase is not configured yet" message.
3. Deploy the frontend (Vercel redeploys on push; Root Directory:
   `frontend/`).

## Accounts

There are no sample accounts. Sign up with a real email address:

1. **Register** with your name, email and password (min. 8 characters).
2. You are redirected to the **Log in** page with a confirmation
   message — log in with the same email and password.
3. You land on your role dashboard (patient, doctor, or admin).

- Doctor registration creates a **pending** account; an administrator
  must approve it (Admin dashboard → Pending doctor approvals) before
  the doctor can log in as a doctor.
- "Forgot password" sends a Firebase password-reset email; it never
  reveals whether an email exists.
- Profile settings include photo upload (JPG/PNG/WebP, max 5 MB) stored
  in Firebase Storage when configured; the photo updates in the header,
  side menu and profile immediately.
- Theme: Light / Dark / Automatic, remembered on the device.
- Navigation: hamburger side menu (☰) plus a fixed bottom navigation
  bar on dashboards.

> The Spring Boot backend's `database/seed.sql` still contains fictional
> seed rows (with BCrypt placeholder hashes) for **local backend testing
> only**. Those seed logins are not frontend accounts and do not work
> on the Vercel site — the Vercel frontend has no backend connected
> unless you deploy one and set `VITE_API_URL` (see
> [Deployment](#deployment)).

---

## API overview

Base URL: `/api` (default `http://localhost:8080/api`). All endpoints except auth/health require a `Bearer` JWT. Full interactive docs: Swagger UI at `/swagger-ui.html`.

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/logout` |
| Patients | `GET/PATCH /api/patients/me`, `GET /api/patients/{id}` (authorized only) |
| Doctors | `GET /api/doctors` (search `?q=&specializationId=`), `GET /api/doctors/{id}`, `GET /api/doctors/{id}/slots?date=` |
| Appointments | `POST /api/appointments`, `GET /api/appointments/mine`, `GET /api/appointments/{id}`, `PATCH /api/appointments/{id}/reschedule`, `PATCH /api/appointments/{id}/cancel`, `PATCH /api/appointments/{id}/status` (doctor/admin) |
| Medical records | `GET /api/medical-records/patient/{patientId}`, `POST /api/medical-records` (doctor), `GET /api/medical-records/{id}` |
| Prescriptions | `POST /api/prescriptions` (doctor), `GET /api/prescriptions/patient/{patientId}`, `GET /api/prescriptions/{id}`, `GET /api/prescriptions/{id}/pdf` |
| Lab reports | `POST /api/lab-reports` (multipart upload), `GET /api/lab-reports/mine`, `GET /api/lab-reports/{id}`, `GET /api/lab-reports/{id}/download` |
| AI | `GET /api/ai/status`, `POST /api/ai/explain/{labReportId}`, `GET /api/ai/explanations/{labReportId}` |
| Notifications | `GET /api/notifications`, `PATCH /api/notifications/{id}/read`, `PATCH /api/notifications/read-all` |
| Admin | `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/doctors/{id}/approve`, `PATCH /api/admin/doctors/{id}/suspend`, `GET /api/admin/specializations`, `POST /api/admin/specializations`, `GET /api/admin/audit-logs`, `GET /api/admin/issues` |
| Health | `GET /api/health` |

Error responses are JSON: `{ "timestamp", "status", "error", "message", "path" }`.

---

## Deployment

Full step-by-step guide: [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

Summary:
1. **Frontend → Vercel:** import this repository, set Root Directory to `frontend/`, no build command (static), output directory `.`. Add your Firebase web config to `frontend/js/firebase-config.js` first — without it, sign-up / log-in show the Firebase setup message. Optionally set `VITE_API_URL` / `MEDITRACK_API_URL` to a deployed backend URL (only needed for MediTrack AI via the backend). `vercel.json` rewrites all routes to the SPA so refreshing `/app.html` or deep links does not 404.
2. **Backend → Render / Railway:** deploy `backend/` as a Java 17 service (`mvn clean package`, run the jar). Set `DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `FRONTEND_URL`, and (optionally) `AI_API_KEY` as host secrets. `SPRING_PROFILES_ACTIVE=prod`.
3. **Database → managed MySQL** (e.g. Railway MySQL, PlanetScale-compatible MySQL, or Aiven). Apply `database/schema.sql`; apply `seed.sql` only for local testing environments.
4. **CORS:** the backend allows only `FRONTEND_URL` (and `http://localhost:5173` / `http://localhost:8080` in dev). Verify with the checklist in `docs/DEPLOYMENT.md` before announcing any live link.

> Vercel hosts the frontend only. It cannot run the Spring Boot server. The backend and database are deployed separately and connected via the API URL and CORS, as above.

---

## Security & privacy

- BCrypt password hashing; passwords are never stored or logged in plain text.
- JWT authentication, short-lived access tokens, role checks on every protected endpoint (`@PreAuthorize` + service-layer ownership checks).
- Patients can only access their own records; doctors only patients they are authorized to view; admins cannot browse private medical records without explicit permission, and any such access is written to `audit_logs`.
- Input validation (Bean Validation) on all requests; parameterized JPA queries; file-upload validation (extension, MIME sniffing, 10 MB limit, randomized stored filenames, no execution from the upload directory).
- Security headers, CORS allow-list, and no secrets in frontend code, git history, or `.env.example`.
- Audit logs record sensitive access: who viewed/changed which record, when, and from which role.

---

## Testing checklist

Run through this with real accounts (register a patient, a doctor, and an admin) after every deploy:

- [ ] Register a new patient (Firebase); you are redirected to log in, then land on the patient dashboard. Wrong password shows a clear error.
- [ ] Patient cannot open another patient's record or appointment (expect 403).
- [ ] Doctor cannot open a patient they have no appointment/relationship with (expect 403).
- [ ] Logged-out user cannot open `/app.html` dashboards (redirected to login).
- [ ] Search doctors by name and specialization; book a slot; booking the same doctor + slot twice fails with a clear message.
- [ ] Reschedule and cancel an appointment; notifications appear for patient and doctor.
- [ ] Doctor creates a consultation note and a prescription; patient sees it; prescription PDF downloads and prints.
- [ ] Patient uploads a PDF and a PNG lab report (and a >10 MB file is rejected); doctor can view the authorized report; patient can download it.
- [ ] MediTrack AI: with no key configured, the setup message + non-AI viewer appear. With a key, the explanation includes the safety disclaimer and no diagnosis/prescription.
- [ ] Admin approves a pending doctor; suspended doctor cannot log in as a doctor.
- [ ] Log out and log back in — data persists (MySQL, not browser storage).
- [ ] Mobile (390 px) and desktop layouts: no horizontal overflow, no broken images, all buttons work.

---

## Screenshots

Screenshots will be added here after the first verified deployment, captured from the live site (landing page, patient dashboard, doctor dashboard, booking flow, prescription PDF, MediTrack AI panel, admin dashboard).

> No placeholder or stock screenshots are included in this repository — screenshots are only added once they show the real, running application.

---

## Contributing

1. Fork the repository, create a feature branch, and open a pull request.
2. Keep the local test seed fictional; never add real patient data, credentials, or API keys.
3. Run `mvn test` in `backend/` and manually run the [testing checklist](#testing-checklist) before submitting.

## License

MIT — see `LICENSE` (to be added on first release). Use of this software for real clinical care requires proper regulatory review, clinical validation, and a data-protection assessment; it is provided as a healthcare platform under development.
