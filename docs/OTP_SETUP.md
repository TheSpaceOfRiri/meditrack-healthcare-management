# CareBridge OTP Setup (Phase 4)

Email OTP verification: a 6-digit code is emailed to the user, stored only as a
BCrypt hash, and verified by the Spring Boot backend. The code is never
logged, never returned in any API response, and never readable from a
client (the Firestore `otpVerifications` collection denies all client
access — verified in `firestore.rules`, unchanged by Phase 4).

## How it behaves

| Situation | Behaviour |
|---|---|
| SendGrid key set | `POST /api/auth/send-otp` emails a 6-digit code; verify / resend work as documented below. |
| No SendGrid key (`SENDGRID_API_KEY` empty) | Send/verify/resend answer **503 "Email service not configured"**. Nothing is simulated: no code is generated, stored, or pretended to be sent. The app still starts and every other endpoint keeps working. The frontend verify screen shows the not-configured message and the user can still log in once the service is ready. |
| Backend unreachable (frontend) | The verify screen shows the same not-configured message; password recovery falls back to the Firebase reset link (see below). |
| No Firebase service account | OTP verification itself still works (it only needs email). **Password reset by code** answers **503 "Password reset by code is not configured"** — the reset is never invented. |

## Rules (enforced server-side, see `OtpService`)

- 6-digit numeric code, SecureRandom, BCrypt-hashed with the shared `PasswordEncoder` bean.
- 10-minute expiry (`OTP_EXPIRY_MINUTES`, default 10).
- Max 5 verification attempts per code (`OTP_MAX_ATTEMPTS`, default 5); after that the code is dead.
- 60-second resend cooldown (`OTP_RESEND_COOLDOWN_SECONDS`, default 60); max 3 resends per hour per email+purpose (`OTP_MAX_RESENDS_PER_HOUR`, default 3).
- Rate limits (in-memory, per backend instance, reset on restart — see `OtpRateLimiter`): sends 5/hour per email, 20/hour per IP; verifies 10/hour per email, 30/hour per IP. A distributed deployment needs a shared store (for example Redis) instead.
- Sending a new code invalidates any previous unused code for the same email+purpose. A verified code is marked used with `verifiedAt` and is never reusable.
- Responses never reveal whether an email is registered, and never contain the code — only neutral counters (attempts remaining, resends remaining, cooldown).

## Environment variables

Copy `.env.example` to `.env` and fill in real values. Never commit `.env`
or a real key.

| Variable | Required for | Notes |
|---|---|---|
| `SENDGRID_API_KEY` | Sending OTP emails | SendGrid API key (see setup below). Empty = OTP endpoints answer 503. |
| `SENDGRID_FROM_EMAIL` | Sending OTP emails | Verified sender address in SendGrid (single sender or domain). Empty = 503. |
| `EMAIL_PROVIDER` | — | `sendgrid` (default). Reserved for a future provider switch. |
| `OTP_EXPIRY_MINUTES` | Tuning | Default 10. |
| `OTP_MAX_ATTEMPTS` | Tuning | Default 5. |
| `OTP_RESEND_COOLDOWN_SECONDS` | Tuning | Default 60. |
| `OTP_MAX_RESENDS_PER_HOUR` | Tuning | Default 3. |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | OTP password reset | Service-account JSON for Firebase project `meditrack-3fd6f`, as a single-line env value. Preferred. |
| `FIREBASE_SERVICE_ACCOUNT_PATH` | OTP password reset | Alternative: path to the service-account JSON file on the backend host. |

## SendGrid free-tier setup

1. Create a free SendGrid account at https://sendgrid.com (free tier: 100 emails/day).
2. Verify a sender: **Settings → Sender Authentication → Single Sender Verification** (simplest) or Domain Authentication. The verified address is `SENDGRID_FROM_EMAIL`.
3. Create an API key: **Settings → API Keys → Create API Key**, with **Mail Send → Full Access** (restricted keys are fine as long as Mail Send is allowed). Copy the key once — SendGrid never shows it again.
4. Set `SENDGRID_API_KEY` and `SENDGRID_FROM_EMAIL` on the backend host (environment variables, never in the repo) and restart the backend.
5. Test with a real inbox: register a new account on the site, check the code arrives, verify it, and confirm the account can then log in. Check the 60-second resend cooldown and a wrong code (the error states attempts remaining).

## Firebase service-account setup (OTP password reset only)

1. Firebase Console → project `meditrack-3fd6f` → **Project settings → Service accounts → Generate new private key**. This downloads a JSON file.
2. Set it as `FIREBASE_SERVICE_ACCOUNT_JSON` (the whole JSON as one env value) or save the file on the backend host and set `FIREBASE_SERVICE_ACCOUNT_PATH` to it. Never commit the file or paste the JSON into the repo, chat, or a ticket.
3. Restart the backend. Without it, `POST /api/auth/reset-password-with-otp` answers 503 and password recovery still works via the frontend's Firebase reset-link fallback.

## Endpoints

All under `/api/auth`, all public (they run before login), all rate-limited.

| Endpoint | Body | Success | Errors |
|---|---|---|---|
| `POST /api/auth/send-otp` | `{email, purpose}` | 200, code sent | 503 not configured · 429 cooldown / rate limit / resend cap · 400 invalid email/purpose |
| `POST /api/auth/verify-otp` | `{email, purpose, code}` | 200, `data.verified: true` | 400 wrong / expired / exhausted code · 429 rate limit |
| `POST /api/auth/resend-otp` | `{email, purpose}` | 200, new code sent | Same as send-otp |
| `POST /api/auth/reset-password-with-otp` | `{email, code, newPassword}` | 200, password reset | 400 wrong/expired code · 503 Firebase Admin not configured |
| `GET /api/auth/verification-status?email=&purpose=` | — | 200, `{verified: true/false}` | `false` for unknown and unverified emails alike |

`purpose` is `REGISTRATION` or `PASSWORD_RESET`.

## Frontend flow

- **Registration:** creating an account writes `emailVerified: false` and
  `verificationPending: true` on the Firestore `users` doc and routes to the
  `#verify` screen, which sends the code (or shows the not-configured
  message). On successful verify the marker is cleared and the user is sent
  to log in.
- **Login gate:** if a `users` doc has `verificationPending: true` (only the
  new registration flow writes this marker), login signs the user out and
  routes to `#verify` with the email prefilled. Accounts **without** the
  marker — including Rubida's real patient account `rubidaoishe@gmail.com`
  and all existing accounts — log in exactly as before, even if
  `emailVerified` is false or absent. No existing account is ever locked out.
- **Password recovery:** the forgot-password form first tries the OTP code
  flow. If the backend is unreachable or answers 503, it falls back to the
  existing Firebase reset link and tells the user plainly:
  "Email codes are not set up yet, so a reset link has been sent instead."
  Recovery therefore keeps working at all times.

## First-run platform-admin setup

There is **no self-registration path for admins and no backdoor endpoint**:
`AuthService.register` rejects `HOSPITAL_ADMIN` and `PLATFORM_ADMIN`
self-registration. The very first `PLATFORM_ADMIN` account is created
manually by someone with Firebase Console access (the project owner):

1. Firebase Console → project `meditrack-3fd6f` → **Authentication → Add user**.
   Enter the admin's email and a strong temporary password. Note the new
   user's UID.
2. Firebase Console → **Firestore Database → `users` → the new UID** (create
   the document if it is missing) and set:
   - `fullName`: the admin's name
   - `email`: the same email as step 1
   - `role`: `PLATFORM_ADMIN`
   - `status`: `ACTIVE`
   - `emailVerified`: `true`
   - `createdAt`: server timestamp
   - Do **not** set `verificationPending` — the login gate only applies to
     accounts that carry that marker, so the admin logs in immediately.
3. The admin signs in at the site with that email and password, then changes
   the temporary password via Forgot password.
4. The admin can now approve doctors and manage hospitals from the admin
   dashboard. Further admins are created the same way, or by an existing
   platform admin once that management UI exists (Phase 5).

Backend (MySQL/JWT) plane, if it is in use: the same person is a row in the
`users` table with role `PLATFORM_ADMIN` and a BCrypt password hash. Generate
the hash with the backend's `PasswordEncoder` (do not paste a placeholder
hash — the legacy `seed.sql` hashes are `$2a$10$REPLACE-ME-...` placeholders
and do not work as logins). The Firebase-plane steps above are the ones that
matter for the live site.

## Troubleshooting

- **"Email service not configured" (503):** `SENDGRID_API_KEY` or
  `SENDGRID_FROM_EMAIL` is empty on the backend. Set both and restart.
- **Code never arrives:** check the SendGrid sender is verified, the key has
  Mail Send permission, and the recipient's spam folder. SendGrid's Activity
  feed shows whether the message was delivered, bounced, or blocked.
- **"Please wait N seconds" (429):** the 60-second resend cooldown — wait it out.
- **"Too many incorrect attempts" (400):** the code is dead; request a new one.
- **Password reset answers 503:** the Firebase service account is missing —
  set `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_SERVICE_ACCOUNT_PATH` and
  restart. The frontend falls back to the Firebase reset link.
