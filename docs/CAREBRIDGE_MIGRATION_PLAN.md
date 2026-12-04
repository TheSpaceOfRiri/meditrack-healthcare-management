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

**Phase 2 — IMPLEMENTED 2026-12-04 (local files only; NOT pushed, NOT deployed,
no live Firebase touched).**
- Backend entities (package `com.meditrack.model`, plain Java, no Lombok):
  new `Hospital`, `HospitalAdmin`, `DoctorHospital`, `Schedule`, `AppointmentSlot`,
  `DiagnosticCentre`, `DiagnosticTest`, `DiagnosticService`, `Review`,
  `SavedProvider`, `OtpVerification`, `HospitalDocument`, plus enums
  `HospitalType`, `HospitalStatus`, `AppointmentSlotStatus`, `OtpPurpose`,
  `ProviderTargetType`, `ReviewStatus`, `HospitalDocumentStatus`.
  Modified: `User` (new roles + `emailVerified`, `emailVerifiedAt`,
  `firebaseUid`, `phone`); `Patient` (+ `city`, `district`); `Appointment`
  (+ nullable `hospital`, `appointmentSlot`, `diagnosticService`;
  `uk_doctor_slot` kept); `Doctor.consultationFee` kept as nullable fallback
  only (per-hospital fee is in `DoctorHospital`); `Specialization` (+ `icon`);
  `LabReport` (+ `diagnosticService`); `Notification` (+ `hospital`,
  `relatedType`, `relatedId`); `AuditLog` (+ `hospital`).
- Role rename: `Role.ADMIN` removed; roles are now `PATIENT`, `DOCTOR`,
  `HOSPITAL_ADMIN`, `PLATFORM_ADMIN`. Updated everywhere: `SecurityConfig`
  (`hasRole("PLATFORM_ADMIN")`), `AdminController`
  (`@PreAuthorize("hasRole('PLATFORM_ADMIN')")`), `AuthService.register`
  (rejects self-registration of `HOSPITAL_ADMIN` and `PLATFORM_ADMIN`),
  `AppointmentService.updateStatus` (`Role.PLATFORM_ADMIN` check),
  `AuthorizationService` (wording now "Platform administrators …").
  Correction to the task brief: `AppointmentApiTests` **did** use
  `Role.ADMIN` / `roles("ADMIN")` (not PATIENT/DOCTOR only) — it was updated
  to `PLATFORM_ADMIN` so it still compiles and still tests the same
  admin-reads-appointment behaviour. Verified by grep: zero `Role.ADMIN`
  and zero `hasRole("ADMIN")` remain in the backend.
- Repositories: one interface per new entity (`com.meditrack.repository`)
  with the derived queries the later phases need (by hospital/city/status,
  by doctor, by schedule/date, by test/centre, top OTP by email+purpose…).
- Flyway `V2__carebridge_multi_hospital.sql` (additive only — no DROP /
  DELETE / TRUNCATE): creates the 12 new tables (ENUMs, DECIMAL(10,2) fees,
  UNIQUEs, FKs, indexes) and alters the existing tables. `users` is updated
  **before** the ENUM is narrowed (`ADMIN` → `PLATFORM_ADMIN`, then MODIFY),
  so no row is ever left with an illegal role value. One addition beyond
  the brief: a `uk_schedule_pattern` unique key on
  `(doctor_hospital_id, weekday, start_time)` in `schedules` (mirrored in
  the entity) — without it the seed's `ON DUPLICATE KEY UPDATE` could never
  fire and re-runs would duplicate schedule rows.
- Seed `database/seed-carebridge.sql`: catalogue only (no users/passwords/
  patients): 7 Dhaka hospitals/centres (`is_sample=1`, status APPROVED,
  verified), 4 diagnostic centres, 10 diagnostic tests, 40 priced services
  (৳150–2,500, a few discount prices), 7 doctor–hospital affiliations
  linking seed doctors 1–3 (fees ৳800–2,000), 84 schedule rows
  (Sat–Thu, 09:00–13:00 + 16:00–20:00, 30-min slots). Re-runnable via
  `ON DUPLICATE KEY UPDATE`. Apply after V2, on a DB that already has
  `database/seed.sql` (doctor ids 1–3).
- Firestore: `scripts/seed-firestore-carebridge.json` (same hospitals/tests/
  fees as the SQL seed; every document carries `isSample: true` and
  `sampleLabel: "Sample"`) + `scripts/seed-firestore.js` (firebase-admin,
  service account from `FIREBASE_SERVICE_ACCOUNT_JSON`, fixed doc IDs,
  set-with-merge, refuses to write any doc missing the Sample label).
  Deliberate scope note: **no doctorHospitals / schedules /
  appointmentSlots are seeded in Firestore** — they reference live doctor
  accounts by Firebase UID, which is not known here; they are linked in
  Phase 3. The seed script was NOT run (no credentials in this environment).
- `firestore.rules` (repo root): full rewrite for hospital-level isolation —
  discovery collections readable by any signed-in user, writable only by
  platform admin / owning hospital admin; users owner-only (+ platform-admin
  read); appointments patient/doctor/owning-hospital-admin/platform-admin;
  prescriptions/labReports/medicalRecords patient-only + platform admin +
  treating doctor via a denormalized `doctorIds` list on the record (the
  frontend/backend must populate it; until then doctors cannot read those
  records — documented in the rules header); reviews public-read, author-only
  write; savedProviders/notifications owner-only; auditLogs platform-admin
  read-only; `otpVerifications` deny-all client access (server-side only).
  **The rules were NOT published** — they live in the repo only. Publishing
  is a separate parent step (`firebase deploy --only firestore:rules`) after
  emulator/playground testing and a per-role sign-in check.
- `scripts/migrate-firestore-carebridge.js`: `--dry-run` default, `--apply`
  required to write; additive only, never deletes. Renames `ADMIN` →
  `PLATFORM_ADMIN`, adds `emailVerified` (true only if the matching Firebase
  Auth user's `emailVerified` is true, else false), `firebaseUid` = doc id,
  `status` = `ACTIVE` if missing; adds null `hospitalId`/`slotId` /
  `diagnosticServiceId` where missing. Logs a line confirming
  `rubidaoishe@gmail.com` was kept. **NOT run** (no credentials here).
- Verification done here: grep (zero `Role.ADMIN` / `hasRole("ADMIN")`);
  V2 SQL has no DROP TABLE / DELETE / TRUNCATE; `node --check` passes on
  both scripts; the seed JSON parses; every seed hospital row has
  `is_sample=1`; no INSERT into `users`/`patients` and no password hashes
  in any new file; `firestore.rules` braces balance, no
  `allow read, write: if true`, `otpVerifications` denied; tests read and
  judged compatible (PATIENT/DOCTOR/PLATFORM_ADMIN only, Flyway disabled,
  H2 create-drop).
- **NOT verified here (no JDK/Maven, no live Firebase):** the backend was
  not compiled and the tests were not run — CI (`mvn -B verify`) is the
  verification step, as in Phase 0. The V2 migration was not applied to any
  MySQL database, the Firestore seed/migration scripts were not run, and
  the rules were not tested in the emulator or published.
- **Next steps for the parent:** (1) push + watch CI green; (2) apply V2 to
  MySQL and run `database/seed-carebridge.sql`; (3) run the Firestore seed
  script with a service account; (4) dry-run then apply the Firestore
  migration script; (5) test `firestore.rules` in the emulator/playground
  per role, then publish with `firebase deploy --only firestore:rules`.
  Phase 2 exit criteria (live readability + rules tests per role) are only
  met once steps 3–5 are done.

### Phase 3 — Discovery, comparison & booking
- Hospital discovery + detail, doctor discovery + profile, doctor/hospital comparison, diagnostic
  discovery + test price comparison, saved providers, reviews, slot-based booking with
  transactional double-booking protection, appointment history, notifications.
- **Exit:** a patient can find a hospital/doctor, compare fees, book a real slot, and see it in
  history; a double-booking attempt is rejected.

**Phase 3 — IMPLEMENTED 2026-12-04 (local files only; NOT pushed, NOT deployed,
no live Firebase/MySQL touched).**
- Frontend (`frontend/js/app.js`, `frontend/app.html`): 8 new views + routes
  (`discover-hospitals`, `hospital-detail`, `discover-doctors`, `doctor-profile`,
  `compare`, `diagnostics`, `compare-tests`, `saved`) with filters, honest empty
  states, Sample badges, and per-hospital fees from Firestore only (missing fee
  shows "Fee on request" — never invented). Patient nav gains Find Hospitals 🏥,
  Find Doctors 🩺, Diagnostics 🔬, Saved ⭐. Booking is schedule-aware: times are
  derived from the doctor's `schedules` docs for the chosen weekday, falling back
  to the fixed 11-slot day only for doctors with no schedule/affiliation; the
  confirm handler runs a Firestore transaction in which the slot claim IS
  the double-booking lock (read the `appointmentSlots` doc, require
  AVAILABLE, mark BOOKED with `bookedBy` = the caller, and create the
  appointment with `hospitalId`/`slotId` in the same transaction) with the
  pre-transaction client check kept as a fast path. The transaction
  deliberately does NOT query appointments — that would read other
  patients' appointments, which the rules rightly forbid; two concurrent
  claims on the same slot contend in the transaction and only one wins. Appointment history in the booking view gains Upcoming / Past /
  Cancelled filters and shows the hospital name when `hospitalId` is set.
  Reviews (1–5 + comment, average computed client-side from visible reviews)
  and saved providers (toggle) are wired on hospital/doctor detail pages.
  Compare holds up to 3 providers in memory only. `runTransaction` and
  `deleteDoc` were added to the `fb` wrapper. `frontend/index.html` discovery
  cards, hero CTAs and department tiles now point at the new routes.
  `vercel.json` (root + frontend copy, still identical) gains rewrites for
  `/hospitals`, `/doctors`, `/diagnostics`, `/ai`, `/verify`, `/compare` →
  `/app.html`. `style.css` was NOT touched; all new markup reuses existing
  classes. No "MediTrack" in any new user-facing copy; the remaining
  "MediTrack" strings are pre-existing (app shell, AI, footer — Phase 5).
- Backend: new DTOs (`HospitalDtos`, `DiagnosticDtos`, `ReviewDtos`,
  `SavedProviderDtos`); `AppointmentDtos.CreateAppointmentRequest` gains
  optional `hospitalId`/`slotId`/`diagnosticServiceId` (plus a 5-arg secondary
  constructor so existing callers still compile). New services
  `HospitalService` (public list defaulting to APPROVED, detail with approved
  doctors, create/update scoped to the owning hospital admin, approve/suspend
  platform-admin only), `DiagnosticCatalogService` (tests/centres/services,
  compare sorted by effective price = discount else price),
  `ReviewService` (visible-only list, patient create, platform-admin flag),
  `SavedProviderService` (list/toggle/remove, own patient only),
  `ScheduleService` (generateSlots from active schedules matching the date's
  weekday; listAvailableSlots minus booked appointments and BOOKED/BLOCKED
  slot docs). `AppointmentService.book` claims a `slotId` in the same
  transaction (verifies doctor/date/time/status AVAILABLE, marks BOOKED, sets
  hospital + slot on the appointment); the `uk_doctor_slot` check stays as
  the fallback. `DoctorService.search` gains an overload with `hospitalId`,
  `city`, `maxFee` (lowest approved per-hospital fee, else fallback fee; a
  doctor with no fee anywhere is excluded when `maxFee` is set). New
  controllers `HospitalController`, `DiagnosticController`, `ReviewController`,
  `SavedProviderController`; `DoctorController` search accepts the new filters
  and `/slots` takes an optional `hospitalId` (schedule times when affiliated,
  fixed day otherwise). `SecurityConfig`: GET `/api/hospitals/**`,
  `/api/diagnostics/**`, `/api/reviews` are public; POST/PATCH hospitals use
  `@PreAuthorize` roles. `frontend/js/api.js` gains clients for all new
  endpoints (`listHospitals`, `getHospital`, `createHospital`,
  `updateHospital`, `approveHospital`, `suspendHospital`,
  `listDiagnosticTests/Centres/Services`, `compareTestPrices`, `listReviews`,
  `createReview`, `flagReview`, `listSaved`, `toggleSaved`, `removeSaved`,
  `discoverDoctors`).
- Tests: `backend/src/test/java/com/meditrack/HospitalDiscoveryApiTests.java`
  (same H2/MockMvc pattern as `AppointmentApiTests`): double-booking via the
  API returns 400, booking with a `slotId` claims the slot (second booking
  with the same slot fails), schedule generation for the right weekday,
  diagnostics compare returns prices sorted ascending (discount price wins).
- **Rules blocker — RESOLVED by the coordinator after the Phase 3 build:**
  the first version of the transaction queried other patients' appointments
  for a clash check and updated a slot doc, both of which the Phase 2 rules
  forbid for a patient — so it fell back to the old addDoc path. Fixed
  without widening appointment access: the transaction no longer queries
  appointments at all, and `firestore.rules` gains one narrow `allow update`
  on `appointmentSlots` — a signed-in user may move a slot AVAILABLE →
  BOOKED only, changing only `status`/`bookedBy`/`bookedAt`, with `bookedBy`
  == their own UID. The slot claim is now the lock (concurrent claims
  contend; only one wins), and no other patient's appointment is ever read.
  The old addDoc fallback is kept only for the window before the amended
  rules are published. **Parent step before publishing:** test the amended
  rules in the Firebase emulator / rules playground per role (patient can
  claim an AVAILABLE slot and cannot claim a BOOKED one, change other
  fields, or claim as someone else; patient still cannot read another
  patient's appointments), then `firebase deploy --only firestore:rules`.
  Note: the slot-claim rule relies on `bookedBy`/`bookedAt` fields that
  only the Phase 3 frontend writes; the Phase 2 seed does not seed slot
  docs, so nothing in the seed needs changing.
- **Verification done here:** `node --check` passes on `app.js` and `api.js`;
  both `vercel.json` files parse and are identical; every new hash route has
  a matching `<section id="view-...">` and vice versa; all 125 element ids
  referenced in `app.js` exist in `app.html`; no "MediTrack" in new copy
  (remaining hits are pre-existing strings); no hardcoded ৳ amounts in JS;
  Java review: every new controller method has a matching service method,
  every repository method used exists, no `this::` static-method references,
  no unclosed strings, all imports present.
- **NOT verified here (no JDK/Maven, no live Firebase):** the backend was
  not compiled and the tests were not run — CI (`mvn -B verify`) is the
  verification step, as in Phase 0. The Firestore seed/migration scripts
  were not run, so until the parent runs `scripts/seed-firestore.js` the
  discovery views will show their honest empty states ("No hospitals listed
  yet", etc.). The live transactional booking path is blocked as described
  above until the rules amendment.
- **Next steps for the parent:** (1) push + watch CI green; (2) run the
  Firestore seed script; (3) decide on + test + publish the rules amendment
  for the booking transaction; (4) verify the discovery views live once the
  seed is in.

### Phase 4 — Auth: OTP email verification
- Email provider configured; OTP service + endpoints; registration → pending → OTP screen →
  verify → active; resend cooldown, attempt limits, rate limiting; password recovery via OTP;
  first-run platform-admin setup documented (no self-registration of admins).
- **Exit:** a new account cannot reach any dashboard until verified; OTP expiry/cooldown/attempt
  limits verified; emails actually arrive (not simulated).

**Phase 4 — IMPLEMENTED 2026-12-04 (local files only; NOT pushed, NOT deployed,
no live Firebase/MySQL touched, no real email sent).**
- Backend (`backend/`): `pom.xml` gains `firebase-admin` 9.12.0,
  `sendgrid-java` 4.10.3 (not 5.0.0-rc.1) and `spring-boot-starter-mail`
  3.3.5. `application.properties` + `.env.example` gain the env-driven
  config (`SENDGRID_API_KEY`, `SENDGRID_FROM_EMAIL`, `EMAIL_PROVIDER`,
  `OTP_*` tuning, `FIREBASE_SERVICE_ACCOUNT_JSON` /
  `FIREBASE_SERVICE_ACCOUNT_PATH`); no real key anywhere in the repo.
  No V3 migration was needed: the Phase 2 `otp_verifications` table
  already has every column the `OtpVerification` entity uses, so V1/V2
  are untouched.
- New `OtpService` reusing the Phase 2 `OtpVerification` entity,
  `OtpVerificationRepository` and `OtpPurpose` enum: 6-digit SecureRandom
  code, BCrypt hash only (shared `PasswordEncoder` bean), 10-minute
  expiry, max 5 attempts then the code is dead, 60-second resend
  cooldown, max 3 resends/hour per email+purpose, in-memory rate limits
  (`OtpRateLimiter`: sends 5/hour/email, 20/hour/IP; verifies 10/hour/
  email, 30/hour/IP — per instance, resets on restart, documented in
  `docs/OTP_SETUP.md`). A new send invalidates any previous unused code
  for the same email+purpose; a successful verify marks the code used
  with `verifiedAt`, never reusable; if the email send itself fails the
  code is killed so no live code exists that the user cannot know. The
  code is never logged and never returned; responses carry neutral
  counters only (attempts/resends remaining, cooldown). Registration
  verify also marks the MySQL user `emailVerified`.
- New `EmailSender` interface + `SendGridEmailSender` (CareBridge-branded
  plain-text + HTML email, code + 10-minute expiry + "never share this
  code"). The SendGrid client is constructed lazily inside `sendOtpEmail`
  only: with no key the app context still loads and the OTP endpoints
  answer 503 "email service not configured" — sending is never simulated.
- New `FirebaseAdminService`: Firebase Admin SDK initialised lazily from
  the env service-account JSON/path; absent = Admin-dependent operations
  fail honestly (503) and everything else keeps working. Used by
  `OtpService.resetPasswordWithOtp`: with a service account it updates
  the Firebase Auth password (and the MySQL hash when a matching user
  exists); without one it returns 503 before the code is consumed, and
  never invents a reset. The existing token-based
  `AuthService.forgotPassword`/`resetPassword` flow is untouched.
- New `OtpController` under `/api/auth` (public, per the existing
  `/api/auth/**` permit-all rule): `POST /send-otp`, `/verify-otp`,
  `/resend-otp` (same rules as send), `/reset-password-with-otp`, plus
  `GET /verification-status?email=&purpose=` (false for unknown and
  unverified emails alike — never reveals registration). New exceptions
  `EmailNotConfiguredException` → 503 and `TooManyRequestsException` →
  429 in `GlobalExceptionHandler`; wrong/expired/exhausted codes are 400
  via the existing `BadRequestException` handler. DTOs in `OtpDtos`
  (Java records, validated like `AuthDtos`).
- Tests: `backend/src/test/java/com/meditrack/OtpApiTests.java` (same
  H2/MockMvc pattern as `HospitalDiscoveryApiTests`; stub `EmailSender`
  test bean captures the code the way a test inbox would — no real email
  ever sent): no-key send returns 503 not-configured; wrong code returns
  400 with attempts remaining and increments `attempts`; 5 wrong attempts
  exhaust the code (even the correct code then fails); expired code
  returns 400; resend inside 60s returns 429; happy path verifies, stores
  only a BCrypt hash, returns no code in either response, and the code is
  never reusable; reset-by-OTP without a Firebase service account returns
  503. The test context loads with no SendGrid key and no service account.
- First-run admin: verified `AuthService.register` already rejects
  self-registration of `HOSPITAL_ADMIN`/`PLATFORM_ADMIN` — no new path
  was added. `docs/OTP_SETUP.md` documents the manual first-admin
  procedure (Firebase Console: create Auth user, then set the
  `users/{uid}` doc to `PLATFORM_ADMIN`/`ACTIVE`/`emailVerified: true`
  with no `verificationPending` marker), the full env-var list, SendGrid
  free-tier setup, and the honest not-configured behaviour.
- Frontend (`frontend/js/api.js`, `app.js`, `app.html`): new clients
  `sendOtp`, `verifyOtp`, `resendOtp`, `resetPasswordWithOtp`,
  `verificationStatus` (existing base-URL handling; unreachable backend
  surfaces as not-configured, never as a fake success). New `#verify`
  view + route (`/verify` rewrite already existed in both `vercel.json`
  copies — verified present, not duplicated): 6-digit code input, Verify
  and Resend buttons with a 60-second countdown, error area, and the
  honest not-configured state. `doRegister` now writes
  `emailVerified: false` + `verificationPending: true` and routes to
  `#verify`. `doLogin` gate: only docs with `verificationPending === true`
  (written solely by the new registration flow) are signed out and sent
  to `#verify` with the email prefilled — accounts without the marker,
  including Rubida's real patient account `rubidaoishe@gmail.com` and all
  existing accounts, pass through exactly as before even if
  `emailVerified` is false/absent. On verify success the users doc is
  cleared (`emailVerified: true`, `verificationPending: false`) via a
  brief in-memory-password sign-in (password kept only in memory, never
  in storage); if that is unavailable the login gate self-heals via
  `verification-status`. Forgot password now tries the OTP code flow
  first and, on 503/unreachable backend, falls back to the existing
  Firebase reset link with the plain message "Email codes are not set up
  yet, so a reset link has been sent instead." — recovery keeps working
  at all times. `firestore.rules`: verified `otpVerifications` is
  deny-all for clients (Phase 2) — **the rules file was NOT changed**.
  No "MediTrack" in new user-facing copy; no hardcoded amounts.
- **Verification done here:** `node --check` passes on `app.js` and
  `api.js`; every hash route has a matching `<section id="view-...">`
  and vice versa (including the new `verify` route/section); all element
  ids referenced in `app.js` exist in `app.html`; no code value is logged
  or returned anywhere (grep: the code variable appears only in the
  sender call, the BCrypt hash, and the test stub); no hardcoded ৳ amounts
  in new code; Java review: every new controller method has a matching
  service method, every repository method used exists, no `this::`
  static-method references, no unclosed strings, all imports present;
  `application.properties`/`.env.example` parse and the new keys are
  documented in `docs/OTP_SETUP.md`.
- **NOT verified here (no JDK/Maven, no live Firebase, no real email):**
  the backend was not compiled and the tests were not run — CI
  (`mvn -B verify`) is the verification step, as in Phase 0. No real OTP
  email has been sent or received; the SendGrid key and the Firebase
  service-account JSON do not exist yet. The live verify screen, login
  gate, and password-recovery fallback have not been exercised against
  the deployed site.
- **Next steps for the parent:** (1) push + watch CI green; (2) create a
  SendGrid free-tier account + verified sender + API key and set
  `SENDGRID_API_KEY`/`SENDGRID_FROM_EMAIL` on the backend host — without
  this, OTP emails cannot be sent and the endpoints honestly answer 503;
  (3) generate the Firebase service-account key for project
  `meditrack-3fd6f` and set `FIREBASE_SERVICE_ACCOUNT_JSON` (or PATH) so
  OTP password reset works; (4) test end-to-end with a real inbox
  (register → code arrives → verify → log in; wrong code, expiry,
  cooldown, reset-by-code); (5) run the documented first-run admin
  procedure when the first platform admin is needed. Publishing
  Firestore rules is **NOT** needed for this phase — the Phase 2 rules
  (including the deny-all `otpVerifications` rule and the Phase 3 slot
  claim) are unchanged.

### Phase 5 — Hospital admin, doctor & platform admin dashboards
- Hospital admin: profile, doctors, specialties, schedules, appointments, fees, diagnostic services.
- Doctor: profile, hospitals, schedule, appointments, status updates.
- Platform admin: hospital approval, user/hospital management, analytics, provider verification.
- **Exit:** each role sees only its own data (verified by signing in as each role).

**Phase 5 — IMPLEMENTED 2026-12-04 (local files only; NOT pushed, NOT deployed,
no live Firebase/MySQL touched, `firestore.rules` NOT changed).**
- App-shell rebrand (Scope 2): `frontend/app.html` — title, meta description,
  Inter font link → Bubblegum Sans (matching `index.html`), header brand
  `MediTrack` → `CareBridge`, side-menu default name, "Log in to MediTrack",
  the "MediTrack AI" safety copy, "Lab reports & MediTrack AI" heading, the
  AI card heading/description/safety notice, and the footer "© 2026 MediTrack"
  are all CareBridge now. `frontend/js/app.js` — auth titles, the
  "MediTrack — Prescription" print title, all AI status/explanation strings,
  and the file-header comments are CareBridge. Unchanged as required:
  `window.MediTrackApi`, the `meditrack-theme` localStorage key, every element
  id, every hash route, the GitHub repo name, and all backend identifiers.
  Grep of `app.html`, `app.js`, `api.js`, `index.html` finds no user-facing
  "MediTrack" left: the only remaining hits are the allowed compat
  identifiers (`window.MediTrackApi`, `meditrack-theme`,
  `MEDITRACK_API_URL` / `MEDITRACK_FIREBASE_CONFIG`, `meditrack_token` /
  `meditrack_user` / `meditrack-local-*` storage keys) and the GitHub repo
  URL. Two backend notification strings (doctor approved/suspended in
  `AdminService`) were also reworded to CareBridge; the remaining backend
  "MediTrack" strings (OpenAPI title, `/api/health` service name, the
  backend prescription PDF text, the AI service's own strings) were left
  untouched — they are API/docs surface, not app-shell copy.
- Hospital admin dashboard (`#admin`, branched in `loadAdminDashboard` on
  `state.user.role`): own hospital only, from `hospitalId` on the admin's
  users doc. Hospital profile card + edit form via `updateDoc` on
  `hospitals/{ownId}` (rules allow; honest error if the doc is missing or no
  hospital is linked). Doctors list from `doctorHospitals` where
  `hospitalId == own`, with Sample badges and per-affiliation fees (fee
  from the affiliation doc, else "Fee on request" — never invented);
  specialties shown from those doctors' specializations. Schedules list +
  create / activate-deactivate / delete via Firestore direct (rules allow).
  Appointments where `hospitalId == own`, status display only. Diagnostic
  services for the admin's own centres via Firestore direct (create or
  update the priced test for a centre+test pair). Affiliations are the one
  Firestore gap (see below), so add / fee-update / remove go through the
  backend API (`api.addHospitalDoctor` / `updateHospitalDoctorFee` /
  `removeHospitalDoctor`) and show an honest "API not reachable, change not
  saved" message when the backend cannot be reached — never a silent apply.
- Doctor dashboard: the two over-broad queries are fixed. Patients are now
  only patients with an appointment with this doctor (ids from the doctor's
  own appointments, names resolved one doc at a time); lab reports are now
  only reports whose `doctorIds` array contains this doctor's UID
  (`array-contains` — the read the rules allow). Added: my hospitals
  (`doctorHospitals` where `doctorId == uid`, with hospital names and
  per-hospital fees) and my weekly schedule (schedules via my affiliation
  links, grouped by weekday). Profile editing reuses the shared `#profile`
  view (owner write on the users doc is allowed) — no backend path was
  needed, so none was built; the doctor nav now links to Profile. The
  Confirm / Decline / Complete buttons still call `updateDoc` on
  appointments (rules allow a doctor to update their own appointments) and
  the backend `AppointmentService.updateStatus` path is untouched.
- Platform admin dashboard: everything `renderAdmin` did is kept (stats,
  pending doctor approvals, users, appointment stats, audit log) and adds:
  hospital approval queue (`hospitals` where `status == PENDING`, Approve /
  Suspend via `updateDoc` — Firestore direct, the live-plane path; the
  `approveHospital` / `suspendHospital` api.js clients already existed for
  the API plane), hospital management list (all hospitals, status + verified
  flag + Sample badges, verified toggle via `updateDoc`), flagged reviews
  list (`reviews` where `status == FLAGGED`, with restore-to-visible), and
  analytics counted client-side from the already-fetched collections
  (hospitals by status, appointments by hospital). No numbers are invented.
- Backend: affiliations in `HospitalService` (`listAffiliations`,
  `addDoctor`, `updateAffiliationFee`, `removeAffiliation` — new
  affiliations are APPROVED, only approved doctors can be added; a hospital
  admin passing another hospital's id gets 403 via `requireManageable`) +
  `listAppointments` (hospital-scoped) + `setVerified` (platform admin
  only), with endpoints under `/api/hospitals/{id}/doctors`,
  `/api/hospitals/{id}/appointments`, `/api/hospitals/{id}/verified`;
  `ScheduleService.create` / `update` (+ `ScheduleDtos`, `ScheduleController`
  under `/api/schedules`) with the same own-hospital scoping and time
  validation; `DiagnosticCatalogService.createService` / `updateService` (+
  DTOs, `DiagnosticController` `POST/PATCH /diagnostics/services`) scoped
  to the admin's own hospital's centres (standalone centres are platform
  admin only; discount above list price is rejected); `ReviewService.
  listFlagged` + `GET /api/reviews/flagged` (platform admin only).
  `SecurityConfig`: the role-scoped GETs (`/api/reviews/flagged`,
  `/api/hospitals/*/doctors`, `/api/hospitals/*/appointments`) are matched
  BEFORE the public GET permitAll lines for `/api/hospitals/**` /
  `/api/diagnostics/**` / `/api/reviews`; `/api/admin/**` stays
  PLATFORM_ADMIN. `AppointmentRepository` gains
  `findByHospitalIdOrderByAppointmentDateDescStartTimeDesc`. Tests:
  `backend/src/test/java/com/meditrack/RoleDashboardsApiTests.java` (H2/MockMvc
  pattern): affiliation add/duplicate/fee-update/remove with cross-hospital
  403s, hospital appointments scoping (own 200 with 1 row, other 403),
  schedule create scoping, diagnostic-service create scoping (own centre ok,
  standalone centre 403 for hospital admin / ok for platform admin),
  flagged reviews platform-admin-only, verified toggle platform-admin-only.
  `ScheduleService` keeps its 4-arg constructor for the existing
  slot-generation test; the 5-arg constructor (with `HospitalAdminRepository`)
  is the `@Autowired` one Spring uses.
- **Rules gaps — APPLIED by the coordinator after the Phase 5 build
  (file only, NOT published):** (1) `doctorHospitals` create/update/delete
  is now allowed for the hospital admin of the affiliation's own hospital
  (create uses `request.resource` hospitalId; update additionally requires
  the hospitalId to be unchanged, so an affiliation cannot be moved to
  another hospital; delete uses `resource.data`), platform admin as before.
  The backend affiliation API remains the validated/audited path and keeps
  working; the rule simply also permits direct client management.
  (2) `users` read now additionally allows a hospital admin to read
  DOCTOR-role user docs, so the hospital-admin dashboard shows doctor
  names instead of "Doctor <id>" labels. This exposes only professional
  directory information (a doctor's doc holds no patient medical data).
  Deliberately NOT added: any doctor-reads-patient clause — a doctor sees
  a patient's name from the appointment doc's `patientName` field, and
  patient docs stay owner/platform-admin only. **Parent step before
  publishing:** test both amended rules in the Firebase emulator / rules
  playground per role (hospital admin can manage only their own
  hospital's affiliations, cannot move one, cannot read patient docs;
  doctor still cannot read patient docs), then
  `firebase deploy --only firestore:rules`.
- **Verification done here:** `node --check` passes on `app.js` and
  `api.js`; every hash route has a matching `<section id="view-...">` and
  vice versa; all 186 element ids referenced in `app.js` exist in
  `app.html` (including every new dashboard id); no user-facing "MediTrack"
  remains in the frontend (see above); no hardcoded ৳ amounts in JS (the
  only "৳0" hits are the "0 or more" bound in validation messages);
  Java review: every new controller method has a matching service method,
  every repository method used exists, no `this::` references to static
  methods (the one `this::toDto` is pre-existing in `AdminService`, where
  `toDto` is an instance method), no unclosed strings, all imports present,
  `SecurityConfig` roles re-checked against the new endpoints.
- **NOT verified here (no JDK/Maven, no live Firebase, no rendering):** the
  backend was not compiled and the tests were not run — CI (`mvn -B verify`)
  is the verification step, as in Phase 0. The dashboards have not been
  exercised signed in as each role against live Firestore (the Phase 5 exit
  criterion), and the affiliation flow has not been exercised against a live
  backend. The working copy has no `.git` directory (snapshot-synced), so
  nothing was pushed from here.
- **Next steps for the parent:** (1) push + watch CI green (note the
  `ScheduleService` two-constructor change — if CI reports an ambiguity,
  keep the `@Autowired` 5-arg constructor and drop the 4-arg one, updating
  `HospitalDiscoveryApiTests` to pass `null` as the 5th argument);
  (2) test the two amended `firestore.rules` (affiliations + hospital-admin
  reads of doctor docs) in the emulator/playground per role, then publish
  with `firebase deploy --only firestore:rules`; (3) sign in as a hospital
  admin, a doctor and a platform admin on the live site and verify each
  dashboard shows only its own data; (4) once a backend host exists,
  verify the affiliation API flow end to end (add / fee / remove,
  cross-hospital 403).

### Phase 6 — AI discovery assistant
- `POST /api/ai/discover` with intent extraction + real queries + grounded recommendations;
  AI page in the frontend; guardrails (no diagnosis/prescribing/invention); unconfigured-key
  fallback to plain search.
- **Exit:** the example query ("cardiologist in Dhaka under ৳1500") returns real matching doctors
  or an honest "no match".

**Phase 6 — IMPLEMENTED 2026-12-04 (local files only; NOT pushed, NOT deployed,
no live Firebase/MySQL touched).**
- Backend: new `AiChatClient` interface + `OpenAiChatClient` (`@Service`, the
  shared RestTemplate chat-completions call on the existing `AI_API_KEY` /
  `AI_API_URL` / `AI_MODEL` env vars, null-safe response parsing) so the
  explain and discover features share one call path; `AiExplanationService`
  now injects it (its `SAFETY_PROMPT`, class comment and not-configured
  message are CareBridge AI now) and keeps its own `app.ai.model` value for
  the stored `modelUsed`. New `AiDtos` (`DiscoverRequest` `{query}`,
  `DiscoverIntent`, `DiscoverResponse` with parsed intent, real doctor /
  hospital / test-price lists, optional `aiSummary`, `aiConfigured` flag and
  plain `message`). New `AiDiscoveryService`: (a) deterministic intent
  extraction first — specialization names/stems ("cardiologist" →
  Cardiology, "oncologist" → Oncology, "pediatrician" → Pediatrics),
  catalogue cities, fee numbers (৳ / tk / BDT / taka, or after
  under/below/less than/up to/max), diagnostic test names and their
  parenthesised codes (CBC, ECG), hospital type, emergency; (b) real
  catalogue queries only via `HospitalService.list` / `DoctorService.search`
  / `DiagnosticCatalogService.comparePrices` (approved only; prices sorted
  by effective price; lists capped at 10); (c) LLM summary only when the
  key is configured, only when there are results, never for a
  diagnosis-style query — the prompt is built ONLY from the retrieved rows
  with the instruction to use ONLY those rows, and the structured results
  never come from the model; a provider failure falls back to plain
  results with a clear message; (d) guardrails in code: diagnosis /
  symptom / treatment queries get the safe refusal ("CareBridge AI can't
  diagnose or advise on treatment — here are specialists you can consult")
  plus any parsed discovery results, and are never sent to the model;
  no-match queries get an honest empty result with concrete suggestions
  (widen the fee, another city/specialty); (e) unconfigured key still
  returns deterministic results with `aiConfigured=false` and the exact
  message "AI summary is not configured on this deployment — showing plain
  search results. Set AI_API_KEY on the backend to enable AI summaries.";
  (f) security: `POST /api/ai/discover` and `GET /api/ai/status` are
  permitAll in `SecurityConfig` (discovery returns catalogue data only, no
  medical records); `POST /api/ai/explain/{id}` stays authenticated; a
  modest per-IP rate limit (30/min, reusing the `OtpRateLimiter` pattern)
  returns 429 via the existing `TooManyRequestsException` handler.
  `AiController` gains `POST /discover` and its status messages are
  CareBridge AI now. Identity rename: the remaining backend user-facing
  "MediTrack AI" strings are renamed (explain service, controller, the
  `AiExplanation` model comment, the `application.properties` comment);
  `GlobalExceptionHandler` had no AI wording to rename. Out of scope as
  required: OpenAPI title, `/api/health` service name, backend
  prescription-PDF text.
- Frontend (`frontend/js/api.js`, `app.js`, `app.html`, `index.html`): new
  `api.discoverAi(query)` client; new `#ai` route + `<section id="view-ai">`
  + patient-nav entry ("Ask CareBridge AI" ✨, alongside Find Hospitals /
  Find Doctors / Diagnostics) + a landing discovery card; search box with
  clickable example queries including the exit example; results rendered
  as provider cards reusing `hospitalCard` / a new `aiDoctorCard` /
  price rows, with Sample badges, real fees ("Fee on request" when
  absent — never invented), and links to `#hospital-detail` /
  `#doctor-profile` / `#compare-tests`. When the backend is unreachable
  the page falls back to a client-side plain search over the Firestore
  catalogue (same deterministic parsing, over the loaders the discovery
  code already uses — no duplicated catalogue fetching) with a clear
  "AI is unavailable right now" message. Backend MySQL ids and Firestore
  UIDs are different planes: where a result matches a Firestore provider
  by name the Firestore id is used so the detail links open the real
  profile; otherwise the detail page shows its honest not-found message.
  The page carries the same safety disclaimer as the lab AI card. The
  `/ai` rewrite already existed in both `vercel.json` copies — verified,
  not duplicated. No "demo"/"test" wording in new user-facing copy.
- Tests: `backend/src/test/java/com/meditrack/AiDiscoveryApiTests.java`
  (same H2/MockMvc pattern; stub `AiChatClient` test bean records the
  prompt and returns a canned summary — no real LLM call ever): no-key
  discover still returns deterministic results with `aiConfigured=false`
  and no LLM call; the exit example returns only the in-cap cardiologist
  (above-cap one excluded, intent specialty/city/fee asserted); a no-match
  query returns honest empty lists; a diagnosis-style query returns the
  safe refusal, no summary and no model call; a CBC query returns the
  real priced centre; with the stub configured, the summary references
  only the provider in the results and the LLM prompt contains only
  retrieved rows (above-cap doctor absent from the prompt).
- Docs: `docs/AI_SETUP.md` renamed to CareBridge AI and gains the discover
  endpoint, the public status endpoint and the fallback behaviour.
- **Verification done here:** `node --check` passes on `app.js` and
  `api.js`; both `vercel.json` files parse (the `/ai` rewrite is present
  in both); every hash route has a matching `<section id="view-...">` and
  vice versa (including the new `ai` route/section); all element ids
  referenced in `app.js` exist in `app.html` (including every new AI-page
  id); no user-facing "MediTrack AI" remains in the backend or frontend
  except the out-of-scope OpenAPI title; no hardcoded ৳ amounts in JS
  (the only ৳ hits are the `fmtMoney` formatter, the fee-parsing regexes
  and the example-query strings in `app.html`); Java review: every new
  controller method has a matching service method, every repository /
  service method used exists, no `this::` references to static methods,
  no unclosed strings, all imports present, `SecurityConfig` re-checked
  (discover + status public, explain still authenticated).
- **NOT verified here (no JDK/Maven, no live Firebase, no real LLM call,
  no rendering):** the backend was not compiled and the tests were not
  run — CI (`mvn -B verify`) is the verification step, as in Phase 0.
  The AI page has not been exercised against a live backend or live
  Firestore, and no real AI summary has been generated.
- **Next steps for the parent:** (1) push + watch CI green; (2) set
  `AI_API_KEY` on the backend host to enable AI summaries — without it,
  discover works but returns plain results with `aiConfigured=false`;
  (3) once a backend host exists, verify the exit example live against
  the real catalogue and confirm an AI summary is generated; (4) verify
  the AI page live (backend reachable → AI summary; backend unreachable
  → plain-search fallback message).

### Phase 7 — Backend hardening & MySQL cutover decision
- Spring Boot deployed (Render/Railway) + managed MySQL; backend test suite green; decide with
  Rubida whether MySQL becomes canonical (with a data migration) or Firestore remains the live
  store with Spring Boot as the trusted service layer. Update docs accordingly.
- **Exit:** deployed API URL verified live (`/api/health`, auth, booking, OTP); docs current.

**Phase 7 — IMPLEMENTED 2026-12-04 (local files only; NOT pushed, NOT deployed,
no live Firebase/MySQL touched, no deployment claimed).**
- Error handling: `GlobalExceptionHandler` gains an `IllegalStateException` →
  503 mapping. Audit result: `AiController.explain` already returned 503 via a
  local try/catch (so the `AiExplanationService` class comment's claim was true
  for that path), but three other `IllegalStateException` paths fell through to
  the generic 500 — SendGrid email-send failure (OTP), OpenAI provider
  unreachable, Firebase password-reset failure. The local catch in
  `AiController` was removed so all of them go through the one global mapping
  (same 503 status, now with the standard `{timestamp, status, error, message,
  path}` body the frontend already keys on — `app.js` only checks the 503
  status, so no frontend change was needed). `PrescriptionService` PDF
  generation was changed from `IllegalStateException` to a plain
  `RuntimeException` so a PDF failure stays a 500, not a 503. Verified: no
  controller returns `e.getMessage()` from a caught low-level exception
  (the only hit was the removed `AiController` catch); the generic 500
  handler still returns a fixed message, no stack trace; the typed handlers
  return only our own curated messages. `JwtAuthFilter` already passed
  invalid/absent tokens through unauthenticated; `SecurityConfig` now has an
  explicit JSON authentication entry point (401) and access-denied handler
  (403) in the `GlobalExceptionHandler` shape — no redirect, no HTML, no
  empty body.
- Validation audit: all 13 controllers already used `@Valid` on every
  `@RequestBody` (verified — the claim in the brief holds; the only body-less
  write is the multipart lab-report upload). Gaps found and fixed in the
  request DTOs: `CreateMedicalRecordRequest.patientId` had no `@NotNull` (a
  missing id reached `findById(null)` and failed with a 500 — now a 400);
  `CreateHospitalRequest.email` had only `@Size` (now also `@Email`),
  `establishedYear` unbounded (now `@Min(1800) @Max(2100)`), `bedCount`
  unbounded (now `@Min(0)`); `RegisterRequest.experienceYears` unbounded
  (now `@Min(0) @Max(80)`), `licenseNumber` uncapped (now `@Size(max=100)`).
  Behaviour changes are limited to rejecting values that were previously
  accepted-and-stored (invalid email, negative bed count / experience,
  missing patient id). `UpdateProfileRequest` / `UpdateHospitalRequest` /
  `UpdateScheduleRequest` / `UpdateDiagnosticServiceRequest` are partial
  updates — all-optional by design, no change. Doctor registration still
  requires specialization + license in `AuthService` (service-level 400).
- JWT secret: `JwtUtil` now has a `@PostConstruct` fail-fast — the backend
  refuses to start (ERROR log + `IllegalStateException`) when the secret is
  blank, still the `CHANGE_ME_AT_LEAST_32_RANDOM_CHARACTERS` placeholder, or
  shorter than 32 characters. Fail-fast (not the warning variant) was safe:
  all six test classes set their own secret via `@TestPropertySource` — but
  two of them were too short (`AiDiscoveryApiTests` 10 chars,
  `RoleDashboardsApiTests` 30 chars), so both were changed to the same
  47-character test secret the other four classes already use; no test
  asserts on the secret value. `JWT_SECRET` is documented as required in
  production in `docs/DEPLOYMENT.md` and `.env.example`.
- CORS: `CorsConfig` verified — allow-list is exactly `FRONTEND_URL` plus
  `http://localhost:5173` / `http://localhost:3000` for local development, no
  `"*"`, credentials allowed only for those origins. No change needed.
- Rate limits: the only public unauthenticated POSTs are the auth endpoints
  (`/api/auth/register`, `/login`, `/forgot-password`, `/reset-password`,
  `/logout`), the OTP endpoints (`send-otp` / `verify-otp` / `resend-otp` /
  `reset-password-with-otp` — limited in `OtpService` by email + IP, plus
  cooldown / attempt / resend caps) and `POST /api/ai/discover` (30/min/IP
  in `AiDiscoveryService`). **Noted, not fixed:** the auth endpoints
  (`register` / `login` / `forgot-password`) have no rate limiting — login
  brute-force and registration spam are unthrottled. No framework was
  invented for this; reusing the `OtpRateLimiter` pattern for auth is the
  open follow-up.
- Rebrand leftovers (small, safe): OpenAPI title/description → CareBridge
  API / CareBridge AI; `/api/health` service name → "CareBridge API";
  prescription-PDF heading → "CareBridge — Prescription" (and "on
  CareBridge" in the footer line; the fictional-data disclaimer is kept
  verbatim — it is accurate for the backend's demo data). Also renamed: the
  `AuthService` dev log prefix `[MediTrack]` → `[CareBridge]`, the
  `pom.xml` `<name>`/`<description>`, and the `MediTrack` headers of
  `application.properties`, `application-prod.properties` and `.env.example`.
  Repo name, package `com.meditrack`, class names, `window.MediTrackApi`,
  `meditrack-theme` key and all identifiers are unchanged.
- Env reconciliation: `api.js` reads `window.MEDITRACK_API_URL` (or a
  `<meta name="meditrack-api-url">` tag), falling back to
  `http://localhost:8080/api`. A Vercel env var alone never reaches this
  static frontend — there is no build step, so `VITE_API_URL` is not
  inlined and setting it on Vercel has no effect. `docs/DEPLOYMENT.md` and
  `.env.example` now say so and give the inline-`<script>` wiring to use
  once a backend exists; no frontend code was changed. Verified
  programmatically: all 24 `${…}` vars in `application.properties` have a
  `.env.example` entry; the 3 extra `.env.example` vars
  (`MEDITRACK_API_URL`, `VITE_API_URL`, `SPRING_PROFILES_ACTIVE`) are
  frontend/host vars, not backend properties — no entries were missing, so
  none were added.
- Tests: new `HardeningApiTests` (H2/MockMvc, same pattern) — missing
  `patientId` on medical-record create → 400 naming the field; unauthenticated
  `GET /api/appointments/mine` → 401 JSON (`status` 401, `error`
  "Unauthorized"); `POST /api/ai/explain/{id}` with no AI key → 503 with the
  standard error body; hospital create with an invalid email → 400. No
  constructor signatures were changed, so all existing test classes still
  compile against the edited services.
- Docs: `docs/DEPLOYMENT.md` rewritten for CareBridge (§1 frontend live on
  Vercel with the real URL and the `MEDITRACK_API_URL` wiring; §2 backend
  Render/Railway steps with the exact env-var table; §3 managed MySQL 8 with
  Flyway V1+V2 auto-apply and the sample-only seed; §4 Firestore rules publish
  step; §5 seed/migration scripts in order; §7 the cutover decision; a
  verification checklist with the explicit warning not to announce a live
  backend URL until every step passes). Nothing in it claims a deployment
  exists.
- **Cutover decision (recorded here and in `docs/DEPLOYMENT.md` §7):
  Firestore (Firestore + Firebase Auth) REMAINS the live data store until a
  managed MySQL + backend host exists. Spring Boot is the trusted service
  layer (OTP, AI discovery, affiliation/approval enforcement). The MySQL
  schema (V1+V2) is deploy-ready, but no live MySQL host exists and no data
  has been migrated. Open items (not done, not invented as done): a backend
  host decision, a managed MySQL host, a Firestore → MySQL data-migration
  runbook (users / appointments / prescriptions / labReports + the new
  catalogue collections, including the Firebase-UID → MySQL-id mapping and
  preservation of live accounts such as `rubidaoishe@gmail.com`), and a
  cutover window with rollback plan.**
- **Verification done here:** `node --check` passes on all 3 frontend JS
  files and both scripts; both `vercel.json` copies parse and are byte-identical;
  Java review of every changed file (every changed method keeps its callers,
  every repository/service method used exists, no `this::` references to
  static methods, no unclosed strings, all imports present — including the
  removed now-unused `HttpStatus` import in `AiController`); `.env.example`
  vs `application.properties` var comparison (24 vs 27, all properties vars
  covered); secret grep (no `SG.` key, no private-key block, no AWS key —
  only `CHANGE_ME` placeholders; the Firebase web config in
  `frontend/js/firebase-config.js` is the documented public-by-design
  exception); whole-repo `MediTrack` grep (see below).
- **NOT verified here (no JDK/Maven, no live backend/MySQL, no deployment):**
  the backend was not compiled and no test was run — CI (`mvn -B verify`)
  is the verification step, as in Phase 0. The 401/400/503 behaviours are
  asserted by the new tests but have not been observed against a running
  server; the JWT fail-fast has not been observed refusing a real startup.
- **Next steps for the parent:** (1) push + watch CI green (6 existing test
  classes + the new `HardeningApiTests`); (2) decide the backend host
  (Render vs Railway) and provision managed MySQL 8; (3) obtain a SendGrid
  API key + verified sender, a Firebase service-account JSON, and an
  `AI_API_KEY`; (4) set `JWT_SECRET` (≥32 random chars) on the host — the
  backend will not start without it; (5) run the Firestore migration
  (dry-run → apply) and seed scripts in order, then test and publish the
  Firestore rules; (6) work the verification checklist in
  `docs/DEPLOYMENT.md` before announcing any backend URL. **Phase 7 exit
  criteria (deployed API verified live) are NOT met — the backend is still
  undeployed by design of this phase; the hardening and the docs are done,
  the deployment itself is the parent's next step.**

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
