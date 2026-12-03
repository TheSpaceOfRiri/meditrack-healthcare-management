# MediTrack — Firebase Setup

The Vercel frontend uses **Firebase Authentication (email/password)**,
**Firestore** and **Firebase Storage** — there are no sample accounts.
Follow these steps once, then sign up with a real email address.

## 1. Create a Firebase project

1. Go to [Firebase Console](https://console.firebase.google.com/) → **Add project**.
2. Name it `meditrack` (or any name), accept the defaults, and create it.
3. In the project, click **Build → Authentication → Get started**.
4. On the **Sign-in method** tab, enable **Email/Password** and save.
5. Click **Build → Firestore Database → Create database** → start in
   **production mode**, choose a region, and create it.
6. Click **Build → Storage → Get started** → start in **production
   mode**, choose the same region, and create it.

## 2. Register the web app and copy the config

1. In **Project settings → Your apps**, click the **Web** (`</>`) icon.
2. Register the app as `meditrack-web`. Firebase shows a config object
   like:
   ```js
   const firebaseConfig = {
     apiKey: "AIza…", authDomain: "your-project.firebaseapp.com",
     projectId: "your-project", storageBucket: "your-project.appspot.com",
     messagingSenderId: "123…", appId: "1:123…:web:abc…"
   };
   ```
3. Open `frontend/js/firebase-config.js` and replace every `REPLACE-ME`
   value with the matching value from that config object.
4. Deploy / redeploy the frontend (Vercel redeploys on push).

Until the config is replaced, the app shows:
> "Firebase is not configured yet — add your Firebase web config to
> `js/firebase-config.js`" — and sign-up / log-in stay disabled.

## 3. Firestore rules (minimum)

In **Firestore → Rules**, use rules that only let a signed-in user read
their own data and let doctors read patients they are linked to via an
appointment. Start with this locked-down baseline and tighten it for
your deployment — never ship `allow read, write: if true;`:

```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{userId} {
      allow read: if request.auth != null && (request.auth.uid == userId || get(/databases/$(database)/documents/users/$(request.auth.uid)).data.role == 'ADMIN');
      allow create: if request.auth != null && request.auth.uid == userId;
      allow update: if request.auth != null && request.auth.uid == userId;
    }
    match /appointments/{id} {
      allow read, create: if request.auth != null;
      allow update: if request.auth != null &&
        (resource.data.patientId == request.auth.uid || resource.data.doctorId == request.auth.uid);
    }
    match /prescriptions/{id} {
      allow read: if request.auth != null &&
        (resource.data.patientId == request.auth.uid || resource.data.doctorId == request.auth.uid);
      allow create: if request.auth != null;
    }
    match /labReports/{id} {
      allow read, create: if request.auth != null && resource.data.patientId == request.auth.uid;
    }
    match /notifications/{id} {
      allow read, update: if request.auth != null && resource.data.userId == request.auth.uid;
      allow create: if request.auth != null;
    }
    match /medicalRecords/{id} {
      allow read: if request.auth != null &&
        (resource.data.patientId == request.auth.uid || resource.data.doctorId == request.auth.uid);
      allow create: if request.auth != null;
    }
    match /auditLogs/{id} {
      allow read: if request.auth != null;
      allow create: if request.auth != null;
    }
  }
}
```

## 4. Storage rules (minimum)

In **Storage → Rules**:

```js
rules_version = '2';
service firebase.storage {
  match /b/{bucket}/o {
    match /profile-photos/{userId}/{file} {
      allow read: if request.auth != null;
      allow write: if request.auth != null && request.auth.uid == userId
        && request.resource.size < 5 * 1024 * 1024
        && request.resource.contentType.matches('image/(jpeg|png|webp)');
    }
    match /lab-reports/{userId}/{file} {
      allow read, write: if request.auth != null && request.auth.uid == userId
        && request.resource.size < 10 * 1024 * 1024;
    }
  }
}
```

## 5. First sign-up flow

1. Open the deployed site → **Register**.
2. Enter your name, email and a password (at least 8 characters), choose
   **Patient** (or **Doctor** — doctors need admin approval first).
3. After registering you are redirected to the **Log in** page with a
   confirmation message. Log in with the same email and password.
4. You land on your role dashboard. Use the hamburger menu (☰) or the
   fixed bottom navigation to move around.
5. Open **Profile & settings** to add your details and upload a profile
   photo (JPG/PNG/WebP, max 5 MB). The photo updates in the header, the
   side menu and your profile immediately.

## 6. Admin approval for doctors

- A doctor who registers has `status: PENDING` in Firestore
  (`users/{uid}`) and cannot log in as a doctor until approved.
- An admin signs in, opens the **Admin dashboard → Pending doctor
  approvals**, and approves the doctor. The doctor can then log in.

## 7. Troubleshooting

| Symptom | Fix |
|---|---|
| "Firebase is not configured yet" | `frontend/js/firebase-config.js` still has `REPLACE-ME` values — replace them and redeploy. |
| `auth/operation-not-allowed` | Email/Password sign-in is not enabled — step 1.4 above. |
| `permission-denied` on Firestore/Storage | Rules are too strict or not published — check steps 3–4, and that the user is signed in. |
| Photo shows only this session | Storage upload failed (rules, or file over 5 MB). The app keeps the photo in the browser session and says so. |
| Password reset email never arrives | Check spam, and that the email is registered. Firebase sends the reset link, not this app. |

## Notes

- Firebase web config values are public-by-design (they identify the
  project; security comes from Auth + Firestore/Storage rules, not from
  hiding the config). Never put backend secrets (`AI_API_KEY`,
  database passwords, `JWT_SECRET`) in `firebase-config.js` or any
  frontend file.
- The Spring Boot backend + MySQL in this repo remain the self-hosted
  API option (see `README.md` and `docs/DEPLOYMENT.md`). The Vercel
  frontend does not need the backend to offer real Firebase sign-up;
  MediTrack AI still needs the backend API key (see `docs/AI_SETUP.md`).
