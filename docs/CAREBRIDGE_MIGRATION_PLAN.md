# CareBridge Migration Plan — MediTrack → CareBridge

**Status:** Plan approved by Rubida on 2026-12-04. Phase 0 COMPLETE — CI green 2026-12-04
(run #6, 3 tests passed). The backend had never been compiled before Phase 0; CI caught and
the fixes below resolved 5 pre-existing compile/test faults. There is no JDK/Maven in this
environment, so the backend is not compiled or tested locally — CI is the verification step.
**Date:** 2026-12-04
**Source project:** `TheSpaceOfRiri/meditrack-healthcare-management` (89 files), live at
https://meditrack-healthcare-management.vercel.app/ (Firebase project `meditrack-3fd6f`)
**Instruction:** inspect first, plan, wait for approval — do not code until the plan is agreed.

---

## 0. Executive summary

CareBridge is a rebuild of MediTrack's **functionality, architecture and user experience** around a
new product vision — a centralized multi-hospital discovery and booking platform — not a rename.

**The single most important finding:** MediTrack today is really **two separate systems** that
were never bridged:

| Plane | Status | What it is |
|---|---|---|
| **Live plane** — Vercel static frontend + Firebase Auth + Firestore | Live and verified (2026-12-03) | The only system users actually touch. Sign-up → login → patient dashboard works against Firebase project `meditrack-3fd6f`. No backend API connected. |
| **Backend plane** — Spring Boot 3.3 / Java 17 / MySQL / JWT | Source-only, never compiled here, never deployed | A complete parallel implementation of the same single-hospital domain. No live API URL exists. |

Every CareBridge decision flows from this. The plan below **keeps the live site working at every
step** and builds CareBridge on the Firebase plane first (where users are), while the Spring Boot
backend is grown into the trusted service layer (OTP, AI, email) and the MySQL schema is redesigned
for multi-hospital use. A later cutover to MySQL as the canonical store is a separate, explicit
decision — it is not assumed.

**Target of this transformation:** the GitHub repo + the Vercel deployment. The Muse full-stack
MediTrack app (React-based runtime) is a **separate surface** and is out of scope for this plan;
it stays as MediTrack unless a separate rebuild is requested. (Note: the brief forbids introducing
React/Angular/etc. — the repo frontend is vanilla HTML/CSS/JS, so it already complies.)

**Open items that block exact design work:** the two reference background images were not attached
to the request — the design tokens in §5 are provisional, taken from the written description only.
Please upload the light and dark reference images.

---

## 1. Existing project architecture (as inspected, 2026-12-04)

### 1.1 Layout

```
meditrack-healthcare-management/
├── README.md, .env.example, .gitignore, vercel.json (root + frontend copy)
├── frontend/          static site, no build step, no framework
│   ├── index.html     landing page (248 lines)
│   ├── app.html       app shell: auth + all dashboards (270 lines)
│   ├── css/style.css  (235 lines)
│   └── js/ api.js (153)  app.js (734)  firebase-config.js (19, real config)
├── backend/           Spring Boot 3.3.5, Java 17, Maven (no mvnw, no target/)
│   └── src/main/java/com/meditrack/ — 69 files:
│       MediTrackApplication, config/ (4), controller/ (11), dto/ (5),
│       exception/ (4), model/ (13 entities + 3 enums), repository/ (13),
│       security/ (2), service/ (12)
│       src/main/resources/ application.properties, application-prod.properties
│       src/test/java/ — 1 test file (contextLoads only)
├── database/          schema.sql (13 tables), seed.sql (fictional demo data)
└── docs/              DEPLOYMENT.md, FIREBASE_SETUP.md, AI_SETUP.md
```

No `LICENSE`, no CI config, no `package.json`, no Thymeleaf, no Bootstrap.

### 1.2 Frontend architecture

- **Stack:** HTML5 + CSS3 + vanilla JavaScript (single IIFE in `app.js`). Font: Inter (Google Fonts).
  Icons: emoji. Landing images: Unsplash CDN URLs.
- **Routing:** hash routing (`#login`, `#register`, `#patient`, `#doctor`, `#admin`, `#booking`,
  `#profile`, `#prescriptions`, `#lab`, `#notifications`, `#doctor-patients`, `#forgot`).
  `app.html` holds every view as a `<section>` toggled by `hidden`.
- **Navigation:** hamburger side menu + fixed bottom nav (signed-in only); Light/Dark/Automatic theme
  persisted in `localStorage` (`meditrack-theme`); breakpoints at 900px and 640px.
- **Data:** Firebase JS SDK v10.12.2 loaded dynamically from `gstatic.com` when `FIREBASE_READY`
  (real apiKey/projectId present). Firestore collections: `users`, `appointments`, `prescriptions`,
  `labReports`, `notifications`, `medicalRecords`, `auditLogs`. All queries are client-side.
- **Auth (live):** `createUserWithEmailAndPassword` → `users/{uid}` doc (role, status; doctors
  `PENDING`) → sign out → redirect to `#login`. Login reads the doc; pending doctors are signed out
  with an error. `sendPasswordResetEmail` for recovery. **No email verification, no OTP,
  no `sendEmailVerification` anywhere.**
- **Booking:** hardcoded 11-slot day (09:00–11:30, 15:00–17:00), shared by all doctors; taken slots
  disabled client-side from loaded appointments only — **no server-side uniqueness in Firestore**,
  so concurrent bookings can collide.
- **AI:** calls the Spring Boot API only if `window.MEDITRACK_API_URL` is set; otherwise a hardcoded
  non-AI viewer with canned notes for CBC/HbA1c/Thyroid. `api.js` is the Spring Boot client
  (~35 methods) but `app.js` uses it only for AI status/explain.
- **Prescription PDF:** print-to-PDF via `window.open` + `window.print()` (frontend), not the backend PDF.
- **Deploy:** Vercel, root directory `frontend/`, SPA rewrites `/app`, `/login`, `/register`,
  `/dashboard` → `/app.html`, plus security headers.

### 1.3 Backend architecture (Spring Boot, undeployed)

- **Stack:** Spring Boot 3.3.5, Java 17, Spring Security (stateless JWT), Spring Data JPA/Hibernate,
  Bean Validation, MySQL Connector/J, JJWT 0.12.6, OpenPDF 1.3.32, springdoc-openapi 2.6.0.
  **No Firebase Admin SDK, no mail starter, no Thymeleaf, no Flyway/Liquibase.**
- **Security:** `SecurityConfig` — stateless JWT, CSRF off; public `/api/auth/**`, `/api/health`,
  `/api/doctors/**`, Swagger; `/api/admin/**` requires `ROLE_ADMIN`; BCrypt passwords;
  `JwtAuthFilter` before `UsernamePasswordAuthenticationFilter`. JWT: HMAC, 24 h expiry.
- **Controllers (11, all `/api`, `ApiResponse<T>` wrapper `{success, message, data}`):**

  | Controller | Endpoints |
  |---|---|
  | `AuthController` | `POST /auth/register`, `/login`, `/forgot-password`, `/reset-password`, `/logout` (stateless no-op) |
  | `AdminController` | `GET /admin/stats`, `/users`, `/doctors/pending`, `PATCH /doctors/{id}/approve|suspend`, `GET/POST /specializations`, `GET /audit-logs`, `GET /issues` (**returns empty list — no issue table**) |
  | `AppointmentController` | `POST /appointments`, `GET /mine`, `/doctor`, `PATCH /{id}/reschedule|cancel|status` |
  | `DoctorController` (public) | `GET /doctors?q=&specializationId=`, `/{id}`, `/{id}/slots?date=`, `/me/patients` |
  | `PatientController` | `GET /patients/me`, `PATCH /me`, `GET /{id}` |
  | `MedicalRecordController` | `GET /medical-records/patient/{patientId}`, `POST /` |
  | `PrescriptionController` | `POST /prescriptions`, `GET /patient/{id}`, `/mine`, `/{id}`, `/{id}/pdf` |
  | `LabReportController` | `POST /lab-reports` (multipart), `GET /mine`, `/{id}`, `/{id}/download` |
  | `AiController` | `GET /ai/status`, `POST /ai/explain/{labReportId}`, `GET /ai/explanations/{labReportId}` (503 when AI unconfigured) |
  | `NotificationController` | `GET /notifications`, `PATCH /{id}/read`, `/read-all` |
  | `HealthController` | `GET /health` → `{"status":"UP"}` |

  Discrepancies: README/`api.js` claim `GET /api/appointments/{id}` and
  `GET /api/medical-records/{id}` — **neither exists**. No `GET /api/doctors/me`. No hospital
  endpoints at all.
- **Services (12):** `AuthService` (register/login; forgot-password token is a UUID in an in-memory
  `ConcurrentHashMap`, 30-min expiry, **printed to stdout in dev — no email is sent**),
  `AppointmentService` (3-layer double-booking defence: service check + `uk_doctor_slot` unique
  constraint + `@Transactional`), `DoctorService`, `PatientService`, `MedicalRecordService`,
  `PrescriptionService` (OpenPDF), `LabReportService` (extension/MIME/10 MB validation, filesystem
  `uploads/`), `AiExplanationService` (sends **report metadata only**, not file content; ~400-word
  safety prompt; temperature 0.3; caches per report), `AdminService`, `AuthorizationService`
  (patients own records only; doctors only via non-cancelled appointment; **admins refused all
  medical-record access**), `NotificationService`, `AuditService`.
- **Config:** port 8080; MySQL via `DB_URL/DB_USER/DB_PASSWORD` (defaults `meditrack_app` /
  `CHANGE_ME`); `ddl-auto=validate`; CORS allow-list via `FRONTEND_URL`; mail host/user/pass env
  vars exist but are **empty by default**; Swagger at `/v3/api-docs`.

### 1.4 Database (MySQL, `database/schema.sql`)

13 tables, MySQL 8, InnoDB, utf8mb4. `schema.sql` starts with `DROP TABLE IF EXISTS` for all 13
(destructive re-apply; no migration tooling).

| Table | Key columns / constraints |
|---|---|
| `users` | email UNIQUE, password_hash (BCrypt), role ENUM(PATIENT, DOCTOR, ADMIN), enabled |
| `specializations` | name UNIQUE, description |
| `patients` | user_id UNIQUE (FK CASCADE), DOB, phone, address, emergency contact, blood group, allergies, conditions, history |
| `doctors` | user_id UNIQUE, specialization_id (FK), license_number UNIQUE, experience_years, bio, consultation_fee DECIMAL(10,2), status ENUM(PENDING, APPROVED, SUSPENDED, REJECTED) |
| `appointments` | patient_id, doctor_id, appointment_date, start_time, consultation_type (IN_PERSON/ONLINE), status (PENDING/CONFIRMED/COMPLETED/CANCELLED/NO_SHOW), reason; **`uk_doctor_slot` UNIQUE (doctor_id, date, start_time)** |
| `medical_records` | patient_id, doctor_id NULL, title, notes, clinical_observations |
| `diagnoses` | patient_id, doctor_id NULL, medical_record_id NULL, diagnosis, icd_code, diagnosed_on |
| `prescriptions` | patient_id, doctor_id, appointment_id NULL, instructions, follow-up |
| `prescription_items` | prescription_id (CASCADE), medication, dosage, frequency, duration |
| `lab_reports` | patient_id, doctor_id NULL, test_name, category, test_date, file names, content_type, file_size_bytes |
| `ai_explanations` | lab_report_id, patient_id, explanation, questions_for_doctor, model_used |
| `notifications` | user_id, title, message, type, is_read |
| `audit_logs` | actor_email, actor_role, action, resource, details |

Backend entities mirror the schema 1:1 (13 `@Entity` + enums `Role`, `AppointmentStatus`,
`ConsultationType`, `DoctorStatus`).

**Seed data (`seed.sql`):** fictional only — 6 specializations, 6 users, 2 patients, 3 doctors
(2 approved, 1 pending), 4 appointments, 2 records, 2 diagnoses, 1 prescription + 2 items,
2 lab-report rows, 4 notifications, 2 audit rows. **All password hashes are literal
`$2a$10$REPLACE-ME-WITH-A-REAL-BCRYPT-HASH` placeholders — seed logins do not work.**

### 1.5 Known limitations (documented in-repo, verified in the files)

- Backend never compiled in this environment (no JDK/Maven); no `mvnw`; `target/` absent.
- No live backend API URL; Vercel is frontend-only.
- No Cloud Storage on Firebase Spark plan (needs Blaze billing — skipped by user decision):
  profile photos are session-only, lab uploads fail without Storage.
- No email service connected anywhere (backend reset tokens only logged to stdout).
- No Firebase Admin SDK in the backend; no server-side verification of Firebase tokens.
- `AdminController /issues` returns an empty list.
- AI sends only report metadata, not extracted file text; no AI key in production → 503 + viewer.
- Backend uploads live on the host filesystem (`uploads/`, git-ignored) — lost on restart without
  persistent storage.
- Landing stats (50K+, 100+, 15+) are hardcoded marketing copy, not live counts.
- Tests: one backend test (`contextLoads()` with H2), never run here. No frontend tests at all.
- Firestore rules gaps (live path): appointments readable by *any* authenticated user; `auditLogs`
  readable by any authenticated user; the doctor dashboard queries all lab reports / all patients,
  which the documented rules should deny — likely broken in practice (flagged, not asserted).

---

## 2. Features: preserve / remove / replace

### 2.1 Preserve (works, fits CareBridge)

- Appointment lifecycle: book / reschedule / cancel / status, slot logic, double-booking pattern,
  notifications to both parties (backend `AppointmentService`; frontend booking UI + slot grid).
- Doctor discovery: name + specialization search, `DoctorDto`, public doctor endpoints, frontend
  search/filter UI — to be extended with hospital, location, fee and availability filters.
- Specialization CRUD + admin management.
- Role-based auth skeleton: roles, JWT + Spring Security config, `AuthorizationService` ownership
  pattern, audit logging, notification entity/service.
- EMR / prescription / lab-report domain: medical records, diagnoses, prescriptions + OpenPDF,
  lab upload validation, AI explanation safety prompt + 503 fallback + non-AI viewer.
- Notification system (entity, service, read/unread, badge).
- Frontend shell: hash routing, role dashboards, side menu + bottom nav, Light/Dark/Auto theme
  persisted, responsive breakpoints (900/640px), profile photo upload UI.
- Firebase Auth + Firestore wiring (verified live) and the Vercel deploy setup.

### 2.2 Remove

- Single-hospital framing everywhere: "A Hospital Built Around You", "Our Departments", the
  MediTrack name, navy/teal `#2563A6/#17324D` palette, Inter font — replaced by the CareBridge
  design system (§5).
- Hardcoded marketing stats (50K+, 100+, 15+) — replaced by live platform counts or removed.
- The "demo data" fallback concept in the frontend and the fictional `seed.sql` demo accounts as a
  login path (seed stays only as clearly-labelled local test data, with real hashes or none).
- `AdminController /issues` stub returning an empty list — replaced by a real issue entity or removed.
- Backend forgot-password token printed to stdout — replaced by the OTP service (§4/§5).
- Duplicate auth planes as a permanent state — the Firebase and JWT systems must be bridged
  (Firebase Admin SDK token verification) or one must win; see §5.

### 2.3 Replace / rebuild

- **Identity:** MediTrack → CareBridge; new logo, name, tagline "One Platform. Every Hospital.
  Better Healthcare Access.", new design system (Bubblegum Sans, pastel light / neon dark).
- **Auth:** add email OTP verification (6-digit, hashed, expiring, cooldown, attempt limits,
  rate limiting) — a new backend service, not a Firebase-native feature (§4).
- **Domain:** single-hospital → multi-hospital: new Hospital graph (§3).
- **Booking:** fixed 11-slot shared day → per-doctor, per-hospital, per-day schedules with real
  slot entities and transactional booking.
- **Discovery:** name/specialization search → hospital discovery, doctor discovery, diagnostic
  discovery, fee/test price comparison, saved providers, reviews.
- **AI:** lab-report explainer only → add a discovery assistant that parses natural language
  ("cardiologist in Dhaka under ৳1500") and searches the real database (§5.4).
- **Admin:** single global admin → platform admin (hospital approval, provider verification,
  analytics) + hospital admin (own hospital only) + doctor dashboards.
- **Access control:** Firestore rules rewritten for hospital-level isolation; backend
  `AuthorizationService` extended with hospital scoping.

---

## 3. Required database changes

### 3.1 New entities (both MySQL and Firestore)

| Entity / collection | Purpose | Key fields / relations |
|---|---|---|
| `hospitals` | Hospital profile | name, type (hospital / diagnostic centre), address, city/district, phone, email, website, description, logo, established year, bed count, emergency (bool), status (PENDING / APPROVED / SUSPENDED / REJECTED), verified flag, created/updated |
| `hospital_admins` | Hospital administrators | user_id (FK, UNIQUE per hospital), hospital_id (FK), role within hospital |
| `doctor_hospitals` | Doctor ↔ hospital affiliation (many-to-many) | doctor_id, hospital_id, consultation_fee (per hospital), status, UNIQUE(doctor_id, hospital_id) |
| `schedules` | Doctor's working schedule at a hospital | doctor_hospital_id (FK), weekday, start_time, end_time, slot_duration_min, active |
| `appointment_slots` | Bookable slots generated from schedules | schedule_id, slot_date, start_time, end_time, status (AVAILABLE / BOOKED / BLOCKED / CANCELLED), UNIQUE(schedule_id, slot_date, start_time) |
| `diagnostic_centres` | Diagnostic centres (may be a hospital department or standalone) | name, hospital_id NULL (standalone if null), address, city, phone, status |
| `diagnostic_tests` | Test catalogue | name, category, description, preparation_notes |
| `diagnostic_services` | Priced test offering at a centre | diagnostic_centre_id, diagnostic_test_id, price DECIMAL, discount_price NULL, available (bool), UNIQUE(centre_id, test_id) |
| `reviews` | Patient reviews of hospitals/doctors | author patient_id, target type (HOSPITAL/DOCTOR) + target id, rating 1–5, comment, status (visible/flagged), created |
| `saved_providers` | Saved doctors/hospitals | patient_id, target type + target id, created, UNIQUE(patient_id, target type, target id) |
| `otp_verifications` | Email OTP state (hashed, server-side only) | email, purpose (REGISTRATION / PASSWORD_RESET), code_hash, expires_at, attempts, max_attempts, resend_count, last_sent_at, verified_at, used (bool) — never exposed to the client |
| `hospital_documents` | Verification documents for hospital approval | hospital_id, document type, storage reference, status, reviewed_by |

### 3.2 Changes to existing entities

| Entity | Change |
|---|---|
| `users` | Roles become PATIENT, DOCTOR, HOSPITAL_ADMIN, PLATFORM_ADMIN (ADMIN → PLATFORM_ADMIN). Add `email_verified` (bool), `email_verified_at`, `firebase_uid` (nullable, for the bridge), `phone`. |
| `doctors` | Keep specialization, license, experience, bio. `consultation_fee` moves to `doctor_hospitals` (per-hospital fee); keep a nullable platform-level fee only as a fallback display. Add `hospitals` via `doctor_hospitals`. |
| `patients` | Unchanged, plus optional `city/district` for location-based discovery. |
| `appointments` | Add `hospital_id` (FK), `appointment_slot_id` (FK, nullable during migration), `diagnostic_service_id` (nullable — diagnostic bookings). Keep `uk_doctor_slot` until slots exist, then replace with a unique constraint on `appointment_slot_id`. |
| `specializations` | Unchanged; add optional `icon` key for UI tiles. |
| `lab_reports` | Add `diagnostic_service_id` (nullable) so a report can link to the booked test. |
| `notifications` | Add `hospital_id` (nullable) and `related_type/related_id` for deep links. |
| `audit_logs` | Add `hospital_id` (nullable) for hospital-scoped audit. |
| `medical_records`, `diagnoses`, `prescriptions`, `prescription_items`, `ai_explanations` | Unchanged in structure; access rules gain hospital scoping (a doctor sees a patient only via an appointment at one of their hospitals). |

### 3.3 Firestore collections (live plane — mirror of the above)

New collections: `hospitals`, `hospitalAdmins`, `doctorHospitals`, `schedules`, `appointmentSlots`,
`diagnosticCentres`, `diagnosticTests`, `diagnosticServices`, `reviews`, `savedProviders`,
`otpVerifications` (**server-side only — never readable by clients; rules deny all client access**).
Changed: `users` (+ `emailVerified`, `firebaseUid`, roles), `appointments` (+ `hospitalId`,
`slotId`), `labReports` (+ `diagnosticServiceId`), `notifications` (+ `hospitalId`).

### 3.4 Migration handling

- **Backups first:** create a GitHub branch/tag `meditrack-final` at the last MediTrack commit
  before any destructive change; export Firestore (project `meditrack-3fd6f`) and keep a copy of
  `database/schema.sql` + `seed.sql` as `database/meditrack-legacy/`.
- **MySQL:** introduce Flyway (or Liquibase) — new `V1__carebridge_schema.sql` style migrations;
  stop the destructive `DROP TABLE IF EXISTS` pattern. Seed data becomes `seed-carebridge.sql`
  with **real** Bangladeshi hospitals/doctors/tests as clearly-labelled sample catalogue data
  (not logins), or no seed at all until Rubida supplies real provider data. **No real patient
  data is ever seeded.**
- **Firestore:** additive changes only (new collections, new fields with defaults); a one-off
  migration script maps existing `users`/`appointments` docs to the new shape. Rules are rewritten
  and tested per role before they replace the current rules.
- **Data note:** the live Firestore currently holds Rubida's own verified patient account
  (`rubidaoishe@gmail.com`) plus the earlier demo-seeded accounts. Migration must preserve these
  accounts and mark them `emailVerified` appropriately; demo accounts are removed or suspended
  with Rubida's agreement, not silently deleted.

---

## 4. Required Firebase configuration

What exists today (project `meditrack-3fd6f`, Spark plan): Email/Password Auth enabled; Firestore
(created `asia-south1`, production mode, rules published); web app `meditrack-web` registered;
config live in `frontend/js/firebase-config.js` and on Vercel. **Cloud Storage is NOT enabled**
(needs Blaze billing — skipped by user decision).

| Requirement | Status | Action |
|---|---|---|
| Firebase Admin SDK (backend) | Not present | Add `firebase-admin` to `pom.xml`; create a service account in Firebase Console → Project settings → Service accounts; store its JSON as an environment variable / secret on the backend host — **never commit it**. Used to verify Firebase ID tokens in Spring Boot and to manage users server-side. |
| Email OTP delivery | Not present | Choose an email provider: **SendGrid free tier** (100 emails/day) or **Gmail SMTP via JavaMailSender** (mail props already exist in `application.properties`, empty). Needs an account + API key / app password stored as backend env vars. Until a provider is configured, OTP emails cannot be sent — this is a hard blocker for the verification screen going live. |
| OTP service (backend) | Not present | New Spring Boot service + `otp_verifications` table: generate 6-digit code, BCrypt-hash it, store with 10-minute expiry, max 5 attempts, resend cooldown 60s, max 3 resends/hour, rate-limit by email + IP, invalidate on success, never log or return the code. Endpoints: `POST /api/auth/send-otp`, `POST /api/auth/verify-otp`, `POST /api/auth/resend-otp`. |
| Email verification flow | Not present | Registration creates a **pending** account (`emailVerified=false`); OTP is emailed; the verification screen collects the code; the backend validates it; only then is the account activated and the dashboard reachable. Firebase Auth's native link verification is **not** a substitute for the 6-digit OTP the brief requires. |
| Firestore rules rewrite | Current rules are single-hospital | Rewrite per §3.3: hospital-level isolation (hospital admins see only their hospital's doctors/appointments/services; doctors see only their hospitals' patients; platform admin sees all; patients see only their own records). Test rules with the Firebase emulator / rules playground before publishing. |
| Cloud Storage | Not enabled (Spark) | Still skipped unless Rubida upgrades to Blaze. Consequence: profile photos stay session-only; lab-report uploads and hospital verification documents cannot be stored in Firebase until then. Alternative: store uploads on the Spring Boot host's persistent disk (documented, with the restart-loss caveat) — decision needed. |
| Firebase config in repo | Live | No change needed. The web config stays in `frontend/js/firebase-config.js` (public-by-design). The Admin SDK service-account key must **never** go in the repo. |
| App Check (optional) | Not present | Consider enabling App Check (reCAPTCHA v3) on the web app once the backend exists, to protect the OTP endpoints from abuse. Not required for v1. |

**Decisions needed from Rubida (§9):** email provider choice (SendGrid vs Gmail SMTP), and whether
to upgrade to Blaze for Storage now or keep it skipped.

---

## 5. New CareBridge architecture

### 5.1 Target architecture (recommended)

```
                         ┌────────────────────────────┐
                         │  Vercel — CareBridge web   │
                         │  HTML/CSS/JS (no framework)│
                         │  Bubblegum Sans, pastel /  │
                         │  neon themes, responsive   │
                         └──────┬───────────────┬─────┘
                                │ Firebase Auth │ REST (JWT / Firebase token)
                                │ (ID tokens)   │
                 ┌──────────────▼──┐      ┌─────▼──────────────────────┐
                 │ Firebase        │      │ Spring Boot API (Java 17)  │
                 │ Auth + Firestore│◄────►│ OTP service, AI assistant, │
                 │ (live data plane│      │ email, admin ops, PDF,     │
                 │  — hospitals,   │      │ Firebase Admin SDK token   │
                 │  doctors, slots,│      │ verification, MySQL (JPA)  │
                 │  appointments)  │      └──────────────┬─────────────┘
                 └─────────────────┘                     │ JPA
                                                ┌────────▼────────┐
                                                │ MySQL — redesigned│
                                                │ multi-hospital    │
                                                │ schema (§3)       │
                                                └─────────────────┘
```

**Why this shape:** it keeps the verified live site working (Firebase plane), gives the OTP/AI/email
work a real home (Spring Boot, per the brief's preferred stack), and avoids a big-bang database
migration on day one. The Spring Boot API becomes the **trusted** layer: anything that must not be
decided by the client (OTP, AI grounding, admin approval, PDF generation) goes through it with a
Firebase ID token verified by the Admin SDK. Firestore remains the live read/write store for
discovery and booking until the MySQL cutover is separately agreed and executed.

**Alternative considered and not recommended for v1:** make MySQL/JWT canonical immediately and
rewrite the frontend to call it. It matches the brief's §7/§8 most literally, but it requires a
deployed backend + MySQL + data migration before any visible CareBridge progress, and it strands
the verified Firebase login flow. Revisit after Phase 4 if Rubida prefers it.

### 5.2 Design system (provisional — reference images not yet received)

- **Typography:** Bubblegum Sans (Google Fonts import, with system sans fallback) for headings,
  navigation, buttons, labels and body. Define scale and line-heights in CSS variables; keep sizes
  readable (base 16px, headings 20–40px). **Risk note:** Bubblegum Sans is a playful display font;
  for clinical information density it must be paired with generous sizing/line-height — see §8.
- **Light theme (from description):** soft white base; blurred pastel pink, soft lavender, light
  baby blue atmospheric gradients (implemented as layered radial gradients + blur, not obvious
  circles); cards stay white/translucent with strong text contrast.
- **Dark theme (from description):** deep black base; glowing magenta/purple, pink highlights, warm
  orange light trails as subtle luminous curves (layered gradients, low opacity, `pointer-events:
  none`); restrained so clinical data stays readable.
- **Implementation:** reusable CSS variables under `:root` / `[data-theme="dark"]` plus theme classes
  (`.theme-light`, `.theme-dark`); the same background system on landing, auth, dashboards,
  discovery and booking pages; Light/Dark/Auto toggle persisted in `localStorage`; contrast checked
  per component. **Do not use generic blue healthcare gradients.**
- **Responsive:** breakpoints 1024px (tablet) / 640px (mobile); desktop full nav + sidebar + wide
  grids; tablet collapsible sidebar + reorganised grids; mobile bottom nav, compact cards,
  touch targets ≥44px, no horizontal overflow. Test at desktop, tablet and mobile viewports.

### 5.3 Modules (mapping to brief §6)

| Module | Core screens | Data it needs |
|---|---|---|
| Patient | register, verify, login, profile, discovery, booking, history, saved, notifications | users, hospitals, doctors, slots, appointments, savedProviders, reviews |
| Hospital (admin) | hospital profile, doctors, specialties, schedules, appointments, fees, diagnostic services, dashboard | hospitals, hospitalAdmins, doctorHospitals, schedules, diagnosticServices |
| Doctor | profile, hospitals, qualifications, schedule, appointments, status updates | doctors, doctorHospitals, schedules, appointments |
| Platform admin | hospital approval, user/hospital management, monitoring, specialties, analytics, provider verification | hospitals, users, auditLogs, reviews |
| AI assistant | chat-style search page | hospitals, doctors, diagnosticServices, slots — **real queries only, never invented** |

### 5.4 AI discovery assistant

- Input: natural language ("I need a cardiologist in Dhaka with a consultation fee below ৳1500").
- The backend extracts intent (specialty, city, max fee, test name) with the AI API, then runs
  **real database queries** (Firestore/Spring service) and returns matching doctors/hospitals with
  actual fees and availability. If nothing matches, it says so.
- Guardrails (kept from MediTrack AI): no diagnosis, no prescribing, no medication advice, no
  invented providers/fees/schedules/availability. Every recommendation cites the record it came
  from. Unconfigured AI key → clear message + plain search fallback (existing pattern).
- Endpoint: `POST /api/ai/discover` (new), plus the existing `/api/ai/explain` for lab reports.

---

## 6. File-by-file migration plan

### 6.1 Frontend (`frontend/`)

| File | Action |
|---|---|
| `index.html` | **Rewrite** — CareBridge landing: new hero, hospital/doctor/test search bar, featured hospitals, how-it-works, stats from live counts, new design system. Keep the file as the marketing entry. |
| `app.html` | **Major rewrite** — new view sections: `view-verify` (OTP screen), `view-discover-hospitals`, `view-hospital-detail`, `view-discover-doctors`, `view-doctor-profile`, `view-compare`, `view-diagnostics`, `view-compare-tests`, `view-ai`, `view-hospital-admin`, `view-platform-admin`; keep patient/doctor/admin/profile/booking/history/notifications shells, re-skinned and re-wired to hospitals. |
| `css/style.css` | **Rewrite** — CareBridge design tokens (Bubblegum Sans, pastel/neon backgrounds, variables, themes, breakpoints). Keep the existing responsive/ theme-persistence patterns. |
| `js/app.js` | **Major refactor** — split by module as it grows (auth/OTP, discovery, compare, booking, dashboards, AI). Replace single-hospital constants (`SPECIALIZATIONS`, fixed `SLOTS`) with hospital-aware data loading; booking moves to slot entities with transactional checks; add OTP screen logic, saved providers, reviews, hospital admin flows. |
| `js/api.js` | **Extend** — add hospital, diagnostic, compare, saved, review, OTP and AI-discover clients; fix the two documented phantom methods (`getAppointment()`, `getMedicalRecord(id)` → add the endpoints or remove the methods). |
| `js/firebase-config.js` | **No change** (config already live). |
| `vercel.json` (+ root copy) | **Extend rewrites** for new routes (`/hospitals`, `/doctors`, `/diagnostics`, `/ai`, `/verify`, `/compare`) → `/app.html`. |
| New files | `js/carebridge-config.js` (feature flags, e.g. `OTP_ENABLED`, `AI_ENABLED`); `js/discovery.js`, `js/booking.js`, `js/otp.js` as `app.js` is split. |

### 6.2 Backend (`backend/`)

| Area | Action |
|---|---|
| `pom.xml` | Add `firebase-admin`, `spring-boot-starter-mail`, Flyway. Remove nothing else. |
| `config/` | `SecurityConfig`: add Firebase ID-token verification path + role `HOSPITAL_ADMIN`/`PLATFORM_ADMIN`; CORS unchanged. New `FirebaseConfig` (Admin SDK init from env). New `MailConfig`. |
| `model/` | Add `Hospital`, `HospitalAdmin`, `DoctorHospital`, `Schedule`, `AppointmentSlot`, `DiagnosticCentre`, `DiagnosticTest`, `DiagnosticService`, `Review`, `SavedProvider`, `OtpVerification`, `HospitalDocument`. Modify `User` (roles, `emailVerified`, `firebaseUid`), `Doctor` (fees → affiliation), `Appointment` (+ `hospitalId`, `slotId`, `diagnosticServiceId`). |
| `repository/` | One repository per new entity + new derived queries (by hospital, by city, by fee range, by test, by slot). |
| `service/` | New: `OtpService`, `EmailService`, `HospitalService`, `ScheduleService`, `DiagnosticService`, `ReviewService`, `SavedProviderService`, `AiDiscoveryService`. Modify: `AuthService` (pending → verified flow), `AppointmentService` (slot-based booking + hospital scoping), `DoctorService` (hospital/location/fee filters), `AuthorizationService` (hospital isolation), `AdminService` (hospital approval, provider verification, analytics). |
| `controller/` | New: `OtpController` (`/api/auth/send-otp|verify-otp|resend-otp`), `HospitalController` (`/api/hospitals` public discovery + admin CRUD), `DiagnosticController` (`/api/diagnostics`, `/api/diagnostics/compare`), `CompareController` (or fold into hospital/doctor controllers), `SavedProviderController`, `ReviewController`, `AiDiscoveryController` (`POST /api/ai/discover`). Modify: `AppointmentController` (slot booking), `DoctorController` (filters), `AdminController` (hospital approval endpoints; fix `/issues` — real entity or remove). |
| `dto/` | New DTOs per module (hospital, schedule, slot, diagnostic, review, saved, OTP). Fix the two phantom endpoint gaps. |
| `src/main/resources/` | `application.properties`: Admin SDK + mail + OTP settings via env; Flyway enabled. |
| `src/test/` | Add tests per new service/controller (OTP expiry/attempts, slot double-booking, hospital isolation). The current single `contextLoads` test is not enough for this scope. |

### 6.3 Database & docs

| File | Action |
|---|---|
| `database/schema.sql` | **Freeze as legacy** (move to `database/meditrack-legacy/schema.sql`). No more destructive re-apply. |
| `database/migrations/` (new) | Flyway migrations: `V1__carebridge_hospitals.sql`, `V2__schedules_slots.sql`, `V3__diagnostics.sql`, `V4__reviews_saved.sql`, `V5__otp.sql`, `V6__roles_hospital_admin.sql`. |
| `database/seed-carebridge.sql` (new) | Sample catalogue (hospitals, doctors, tests) clearly labelled; **no login credentials**. |
| `docs/DEPLOYMENT.md` | Update: backend deploy (Render/Railway + managed MySQL), OTP/email env vars, Admin SDK service-account setup, Vercel env (`MEDITRACK_API_URL`). |
| `docs/FIREBASE_SETUP.md` | Update: Admin SDK, new Firestore rules, Storage status, App Check (optional). |
| `docs/AI_SETUP.md` | Update: AI discovery assistant, grounding rules, model/env. |
| `docs/CAREBRIDGE_MIGRATION_PLAN.md` (this file) | Living plan; update per phase with what actually changed. |
| `README.md` | Rewrite: CareBridge identity, architecture (§5.1), setup, roles, endpoints, verification checklist. |

### 6.4 Backups (before any destructive step)

1. GitHub branch/tag `meditrack-final` at the last MediTrack commit.
2. Firestore export of project `meditrack-3fd6f` (users, appointments, all collections).
3. Copy of `database/schema.sql` + `seed.sql` under `database/meditrack-legacy/`.
4. No live data is deleted without Rubida's explicit agreement; demo accounts are suspended,
   not silently wiped.

---

## 7. Development phases

**Rule for every phase:** finish the phase's verification checklist before starting the next one.
No phase claims completion without a live check.

### Phase 0 — Foundations (no user-facing change) — COMPLETE 2026-12-04 (CI green, run #6)
- Backups (§6.4) done: branch/tag `meditrack-final` exists on GitHub at the last MediTrack
  commit; `database/schema.sql` + `seed.sql` copied to `database/meditrack-legacy/`.
- **Firestore export NOT done — honest gap:** a Firestore export requires a Cloud Storage
  bucket, which requires the Blaze billing upgrade the user has declined. The live Firestore
  data (including Rubida's real patient account) therefore has no export backup yet. Phase 0
  does not modify any live data, so the risk is accepted and documented here; an export becomes
  possible only if Blaze is enabled later.
- Flyway setup done: `flyway-core` + `flyway-mysql` added to `backend/pom.xml` (Spring Boot
  managed versions, no hardcoded version); Flyway enabled in `application.properties`
  (`baseline-on-migrate=true`, `baseline-version=1`, `locations=classpath:db/migration`);
  `backend/src/main/resources/db/migration/V1__initial_schema.sql` mirrors `database/schema.sql`
  (existing databases skip V1 as the baseline); `ddl-auto=validate` unchanged. Tests disable
  Flyway (H2) via `spring.flyway.enabled=false` because V1 is MySQL-only SQL.
- CI done: `.github/workflows/ci.yml` — on push and pull_request to main, ubuntu-latest,
  JDK 17 (Temurin) with Maven cache, `mvn -B verify` in `backend/`.
- Phantom endpoints fixed: `GET /api/appointments/{id}` and `GET /api/medical-records/{id}`
  added (service `getById` + controller), reusing the existing authorization
  (`AppointmentService.getOwned`, `AuthorizationService.requireOwnPatient`); README and
  `frontend/js/api.js` now match the backend. No other endpoint behavior changed.
- Backend tests added: `backend/src/test/java/com/meditrack/AppointmentApiTests.java` —
  double-booking rejection and `GET /api/appointments/{id}` authorization (other patient 403;
  owner/doctor/admin 200). The existing `contextLoads` test is kept (updated only to disable
  Flyway for H2).
- **Not verified locally:** no JDK/Maven in this environment, so the backend was NOT compiled
  and the tests were NOT run here. CI is the verification step.
- **CI verification — green 2026-12-04 (run #6, 44s):** `mvn -B verify` passed, 3 tests run,
  0 failures, 0 errors (MediTrackApplicationTests 1, AppointmentApiTests 2). Getting there took
  5 runs and fixed 5 pre-existing faults the backend had carried uncompiled: an unclosed string
  literal in `AiExplanationService`; wrong OpenPDF package imports (`com.github.librepdf.openpdf`
  does not exist in 1.3.32 — it is `com.lowagie`); `this::toDto` bound references to static
  `toDto` methods; `BaseColor`, which does not exist in OpenPDF 1.3.32 (replaced with
  `java.awt.Color`); a lambda capturing the reassigned `rx` in `PrescriptionService.create`
  (replaced with a for loop); and tests running with the MySQL dialect against H2, so no schema
  was created (H2 dialect now set in both test classes). `.github/workflows/ci.yml` could not be
  pushed via the GitHub API (workflow files need workflow permission) and was added through the
  GitHub web UI instead.
- **Exit:** `meditrack-final` branch exists ✓; CI builds green ✓ (run #6, 2026-12-04); plan approved ✓ (2026-12-04).

### Phase 1 — Identity & design system — COMPLETE 2026-12-04 (verified live)
- Bubblegum Sans throughout (Google Fonts), CSS variables for both themes sampled from the
  supplied reference images, theme persistence (`meditrack-theme` localStorage key, unchanged
  so `app.html`/`app.js` stay consistent); `index.html` landing + `style.css` rewritten with
  CareBridge branding and tagline; backgrounds are the actual reference images
  (`frontend/assets/bg-light.png`, 124 KB; `frontend/assets/bg-dark.jpg`, 141 KB — the dark
  image downscaled 1732→1600 px and re-encoded JPEG q82 from 1.87 MB); responsive pass at
  desktop/tablet/mobile with no fixed widths above 100% and `overflow-x: clip` safety net.
  Discovery cards link to `app.html#booking` until real discovery pages arrive in Phase 3.
- Verified locally 2026-12-04: CSS parses (191 rules, 0 errors, all `var()` refs resolve);
  landing has no MediTrack/demo wording (only the invisible `meditrack-theme` key and the real
  GitHub repo URL); all 54 `app.html` classes still covered (the 3 exceptions — `app-header`,
  `auth-card`, `side-logout` — had no rules in the old CSS either); both background assets open
  and valid; dark image visually checked after compression.
- **Not yet done:** `app.html` copy still says "MediTrack" (title, login, side menu, footer) —
  rebrand pass for the app shell is still open (Phase 1 scoped the rebrand to landing +
  `style.css`; dashboards are Phase 5).
- **Live verification 2026-12-04 (02:26–02:50 +06):** new CareBridge landing confirmed live on
  Vercel — title, header, hero and footer all CareBridge; no MediTrack wording on the landing;
  light theme shows the pastel background with readable navy/magenta hero text; dark theme
  shows the black neon-trails background with readable white/pink hero text; theme toggle
  cycles Auto → Light → Dark and the choice persists across navigation; all sections present
  (discovery cards, 8 specialty tiles, how-it-works, FAQ, CTA, footer); discovery cards link to
  `app.html#booking` (behind the login gate, as before). One defect found and fixed in the same
  session: the header overflowed horizontally at ~768px (nav wrapped, "Find Care →" cut off).
  Fix (commit 0cbc44a): the landing nav collapses into the hamburger below 900px, scoped to
  `body.landing` so the app shell's `#appNav` is untouched. Re-check confirmed: no horizontal
  scrollbar at 768px, hamburger opens/closes the menu, all header items fully visible.
  Caveat: exact 390px and 1280px widths could not be measured directly (verification browser
  has no viewport-resize control); 390px behavior rests on the CSS rules (single-column grids,
  CTAs hidden ≤640px, `overflow-x: clip`).
- **Exit:** landing renders correctly at all three viewport sizes, both themes, no horizontal overflow ✓ (verified live at tablet width + both themes; phone/desktop widths by CSS rules).

### Phase 2 — Multi-hospital data model (Firestore first, MySQL in parallel)
- New collections/tables (§3); hospital + doctor-hospital + schedule/slot model; seed sample catalogue;
  Firestore rules rewritten for hospital isolation; migrate existing users/appointments.
- **Exit:** hospitals/doctors/slots readable from the live site; rules tests pass per role.

### Phase 3 — Discovery, comparison & booking
- Hospital discovery + detail, doctor discovery + profile, doctor/hospital comparison, diagnostic
  discovery + test price comparison, saved providers, reviews, slot-based booking with
  transactional double-booking protection, appointment history, notifications.
- **Exit:** a patient can find a hospital/doctor, compare fees, book a real slot, and see it in
  history; a double-booking attempt is rejected.

### Phase 4 — Auth: OTP email verification
- Email provider configured; OTP service + endpoints; registration → pending → OTP screen →
  verify → active; resend cooldown, attempt limits, rate limiting; password recovery via OTP;
  first-run platform-admin setup documented (no self-registration of admins).
- **Exit:** a new account cannot reach any dashboard until verified; OTP expiry/cooldown/attempt
  limits verified; emails actually arrive (not simulated).

### Phase 5 — Hospital admin, doctor & platform admin dashboards
- Hospital admin: profile, doctors, specialties, schedules, appointments, fees, diagnostic services.
- Doctor: profile, hospitals, schedule, appointments, status updates.
- Platform admin: hospital approval, user/hospital management, analytics, provider verification.
- **Exit:** each role sees only its own data (verified by signing in as each role).

### Phase 6 — AI discovery assistant
- `POST /api/ai/discover` with intent extraction + real queries + grounded recommendations;
  AI page in the frontend; guardrails (no diagnosis/prescribing/invention); unconfigured-key
  fallback to plain search.
- **Exit:** the example query ("cardiologist in Dhaka under ৳1500") returns real matching doctors
  or an honest "no match".

### Phase 7 — Backend hardening & MySQL cutover decision
- Spring Boot deployed (Render/Railway) + managed MySQL; backend test suite green; decide with
  Rubida whether MySQL becomes canonical (with a data migration) or Firestore remains the live
  store with Spring Boot as the trusted service layer. Update docs accordingly.
- **Exit:** deployed API URL verified live (`/api/health`, auth, booking, OTP); docs current.

---

## 8. Potential technical risks

| Risk | Impact | Mitigation |
|---|---|---|
| **Two data planes (Firestore live vs MySQL planned)** | Divergence, duplicated logic, confused source of truth | §5.1 architecture; one plane leads per phase; bridge via Admin SDK; explicit cutover decision in Phase 7, not assumed. |
| **No JDK/Maven in this environment** | Backend cannot be compiled or tested here | GitHub Actions CI (JDK 17 + Maven) on every push; deploy host builds; never claim the backend works without a CI green build. |
| **OTP email deliverability** | Verification screen dead-ends if emails don't arrive | Provider chosen in Phase 4; test with real inboxes; resend cooldown + clear errors; never simulate success; keep Firebase link verification as a documented fallback only if Rubida agrees. |
| **Firestore rules complexity (hospital isolation)** | Data leaks between hospitals or broken dashboards | Rules written per role, tested in the emulator/playground before publishing; per-role sign-in verification in Phase 5. |
| **Concurrent booking races (Firestore)** | Double-booked slots on the live path | Slot documents + Firestore transactions for booking; backend slot check as the authority once the API is live; verify with a double-booking test in Phase 3. |
| **Blaze/Storage still skipped** | No photo/lab uploads in Firebase; hospital verification documents have nowhere to go | Keep session-only fallback; decide in Phase 5 whether to upgrade to Blaze or use backend disk storage (with its restart-loss caveat). |
| **Bubblegum Sans readability** | Playful font can hurt clinical readability/density | Strict type scale + line-height; use it for headings/brand first and validate body text legibility; keep a clean fallback. |
| **Reference images** | ~~Backgrounds are approximations, not the supplied designs~~ — resolved 2026-12-04: Rubida uploaded both images; Phase 1 uses them as the actual backgrounds and sampled the theme tokens from them. | Done. |
| **Scope size** | 20 pages + 5 modules + OTP + AI is large; partial delivery risk | Phased plan with exit criteria; each phase leaves the live site working; no phase starts until the previous one is verified. |
| **Seed/demo data confusion** | Fake providers could be mistaken for real ones | Sample catalogue clearly labelled; no fake fees presented as real; AI assistant grounded in real queries only. |
| **Existing live accounts** | Rubida's real patient account + demo accounts must survive migration | Additive Firestore changes; explicit account handling in §3.4; demo accounts suspended only with agreement. |

---

## 9. Decisions needed from Rubida

1. **Approve this plan (or request changes)** — no implementation starts until then.
2. **Upload the two reference background images** (light pastel, dark neon).
3. **Email provider for OTP:** SendGrid free tier or Gmail SMTP (needs an account + key/app password).
4. **Storage:** stay on Spark (photos session-only, uploads deferred) or upgrade to Blaze?
5. **Architecture:** agree §5.1 (Firebase live plane + Spring Boot service layer, MySQL cutover
   decided in Phase 7) — or prefer MySQL/JWT canonical immediately?
6. **Sample catalogue data:** may I seed the new hospital/doctor/test catalogue with realistic
   Bangladeshi sample providers (clearly labelled), or will Rubida supply real provider data?
7. **Muse app:** leave the Muse MediTrack app as-is for now (recommended), or rebuild it as
   CareBridge later?

---

## Appendix A — Current endpoint inventory (backend)

See §1.3 table. Notable gaps to fix in Phase 0: `GET /api/appointments/{id}` and
`GET /api/medical-records/{id}` are documented but not implemented; no `GET /api/doctors/me`;
no hospital/diagnostic/OTP endpoints.

## Appendix B — Current Firestore collections (live)

`users`, `appointments`, `prescriptions`, `labReports`, `notifications`, `medicalRecords`,
`auditLogs`. New collections in §3.3.

## Appendix C — Files read for this plan

All 89 files under `~/workspace/meditrack-healthcare-management` (inspection report, 2026-12-04),
plus the live verification history of the Vercel site and Firebase project `meditrack-3fd6f`
(sign-up → login → patient dashboard verified 2026-12-03).
