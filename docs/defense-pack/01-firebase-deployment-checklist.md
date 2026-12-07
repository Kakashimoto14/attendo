# Phase 1 — Firebase Reconnection and Deployment Checklist

This shared copy ships with Firebase **disabled** (`SHARED_COPY_FIREBASE_DISABLED`). The steps below restore a working environment without committing any secret. Tick each box during setup. Placeholders such as `<your-project-id>` must be replaced locally and never committed.

> **Rule:** Firebase *web* and *Android* client config (API key, app ID) is public by design and is protected by Firebase Auth plus server checks. The **service-account JSON** is a real secret: keep it outside the repository and inject it as a file or secret on the host.

---

## Step 0 — Prerequisites

- [ ] Access to the group's Firebase project (Owner or Editor role).
- [ ] Node.js 22.x + npm, Python 3.12, Flutter SDK (stable) + Android SDK.
- [ ] Firebase CLI: `npm install -g firebase-tools` then `firebase login`.
- [ ] FlutterFire CLI: `dart pub global activate flutterfire_cli`.
- [ ] Initialize git so `.gitignore` takes effect: `git init` then `git status` (confirm no `.env` or `*.json` key file is listed).

## Step 1 — Firebase Console setup

- [ ] **Authentication → Sign-in method:** enable **Email/Password** and **Google**.
- [ ] **Authentication → Settings → Authorized domains:** add `localhost` and the production website domain (e.g. `<your-site>.vercel.app`).
- [ ] **Firestore Database:** create in Native mode (choose a region near the Philippines, e.g. `asia-southeast1`).
- [ ] **Project settings → General:** register a **Web app** (website) and an **Android app** with package name `com.attendo.student`. For Google sign-in on Android, add the debug SHA-1/SHA-256 (`cd student_mobile_app/android; ./gradlew signingReport`).
- [ ] **Cloud Messaging:** confirm FCM is enabled (used for the "session started" push).
- [ ] **Project settings → Service accounts → Generate new private key.** Save the JSON **outside** the repo, e.g. `C:/secure/attendo/firebase-admin-service-account.json`.

## Step 2 — Website Firebase config (`assets/js/firebase.js`)

Replace only the values of the `firebaseConfig` object and the ready flag (copy from *Project settings → Your apps → Web app → SDK setup and configuration → Config*):

```js
const firebaseConfig = {
  apiKey: '<web-api-key>',
  authDomain: '<your-project-id>.firebaseapp.com',
  projectId: '<your-project-id>',
  storageBucket: '<your-project-id>.firebasestorage.app',
  messagingSenderId: '<sender-id>',
  appId: '<web-app-id>',
  measurementId: '<optional-measurement-id>'
};
// …
export const firebaseReady = true;
```

- [ ] Verify: `node --test src/services/api.test.js` → expected to pass (it failed in Phase 1 only because of the blank key). `[LIVE RUN REQUIRED]`

## Step 3 — Android Firebase config

From `student_mobile_app/`:

```powershell
flutterfire configure --project=<your-project-id> --platforms=android --android-package-name=com.attendo.student
```

This regenerates `android/app/google-services.json`, `lib/firebase_options.dart` and `firebase.json`. Alternatively download `google-services.json` from the console and place it at `student_mobile_app/android/app/google-services.json`.

- [ ] `firebase_options.dart` `projectId` no longer reads `SHARED_COPY_FIREBASE_DISABLED`.
- [ ] Decide whether these regenerated client files are committed (normal for Firebase client config) or kept local for the shared copy.

## Step 4 — Backend environment (`backend/.env`)

```powershell
cd backend
Copy-Item .env.example .env
```

Edit `backend/.env`:

- [ ] `GOOGLE_APPLICATION_CREDENTIALS=C:/secure/attendo/firebase-admin-service-account.json` (absolute path).
- [ ] `ATTENDO_CORS_ORIGINS=` the deployed website origin(s), comma-separated, no trailing slash (localhost:5173/5174 are always allowed by code).
- [ ] `ATTENDO_PUBLIC_WEBSITE_URL=` the HTTPS website origin.
- [ ] `ATTENDO_SCHEDULE_TIMEZONE=Asia/Manila`.
- [ ] `ATTENDO_NOTIFICATION_SCHEDULER_SECRET=` generate: `python -c "import secrets; print(secrets.token_urlsafe(48))"`.
- [ ] `ATTENDO_ENVIRONMENT=development` locally, `production` on the host. `ATTENDO_AUTH_DIAGNOSTICS=0`.

## Step 5 — Deploy Firestore rules and indexes

A root `firebase.json` (added 2026-12-07, no secret) points the CLI at both files:

```json
{
  "firestore": {
    "rules": "firestore.rules",
    "indexes": "firestore.indexes.json"
  }
}
```

Then, from the repository root:

```powershell
firebase use <your-project-id>
```

```powershell
firebase deploy --only firestore:rules,firestore:indexes
```

- [ ] Console → Firestore → **Rules** shows the `users/{userId}` rules (create only with role `student` and `studentNumber` matching `^[0-9]{2}-[0-9]{5}$`; update/delete `false`).
- [ ] Console → Firestore → **Indexes** shows the composite `pushNotificationOutbox (status ASC, nextAttemptAt ASC)`; **Single field → Exemptions** shows `records.studentId` and `enrollments.studentId` with collection-group ascending scope. Wait until status is **Enabled**. `[SCREENSHOT: Firestore Indexes tab]`

## Step 6 — Run the backend locally

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn main:app --reload
```

Verification (each one is a defense screenshot):

- [ ] Terminal shows `Uvicorn running on http://127.0.0.1:8000`. `[SCREENSHOT: terminal]`
- [ ] `GET http://127.0.0.1:8000/health` → `{"status":"ok"}` (no Firebase call).
- [ ] `GET http://127.0.0.1:8000/firebase-check` → `{"status":"ok"}` (reads `_health` collection; `503 "Service temporarily unavailable"` means credentials/Firestore are wrong).
- [ ] `http://127.0.0.1:8000/docs` lists **36** operations (Swagger UI). `[SCREENSHOT: /docs]`
- [ ] `GET /auth/me` without a token → `401`.

## Step 7 — Run the website locally

```powershell
Copy-Item .env.example .env.local
```

Set `VITE_API_BASE_URL=http://127.0.0.1:8000`, then:

```powershell
npm ci
```

```powershell
npm run dev
```

- [ ] Sign up as `instructor.demo@cdm.edu.ph` (dummy account created for the demo; password kept by the group, not written in docs), verify email, complete *Review information*, reach the dashboard.

## Step 8 — Run the student app

```powershell
cd student_mobile_app
flutter pub get
flutter run --dart-define=ATTENDO_API_BASE_URL=http://10.0.2.2:8000
```

(Physical phone: use the laptop LAN IP, e.g. `http://192.168.x.x:8000`, and start uvicorn with `--host 0.0.0.0`.)

- [ ] Register with **Email/Password** as `student.demo@cdm.edu.ph`, student number `24-00001`, verify email. **Do not use first-time Google sign-in for the demo** — see Known Limitation below.

## Step 9 — Deploy the backend (Render)

No hosting manifest is in the repository; configure through the Render dashboard:

| Render setting | Value |
| --- | --- |
| Service type | Web Service, Python |
| Root directory | `backend` |
| Build command | `pip install -r requirements.txt` |
| Start command | `uvicorn main:app --host 0.0.0.0 --port $PORT` |
| Secret file | Upload the service-account JSON as a *Secret File* named `firebase-admin.json` (mounted at `/etc/secrets/firebase-admin.json`) |
| Env vars | `GOOGLE_APPLICATION_CREDENTIALS=/etc/secrets/firebase-admin.json`, `ATTENDO_CORS_ORIGINS=https://<your-site>.vercel.app`, `ATTENDO_PUBLIC_WEBSITE_URL=https://<your-site>.vercel.app`, `ATTENDO_SCHEDULE_TIMEZONE=Asia/Manila`, `ATTENDO_NOTIFICATION_SCHEDULER_SECRET=<generated>`, `ATTENDO_ENVIRONMENT=production` |

- [ ] `https://<backend>.onrender.com/health` → `{"status":"ok"}`; `/firebase-check` → `{"status":"ok"}`.
- [ ] Free Render instances sleep when idle: open `/health` 2–3 minutes before the defense to wake it.
- [ ] Optional: Cloud Scheduler job → `POST https://<backend>/internal/notifications/run-scheduler` every minute with header `X-Attendo-Scheduler-Secret: <secret>` (retries only; first delivery happens on session start).

## Step 10 — Deploy the website (Vercel)

The repo includes `public/_redirects` (Netlify syntax: `/join/* /index.html 200`). Vercel ignores that file; the root `vercel.json` (added 2026-12-07) provides the equivalent rewrite:

```json
{
  "rewrites": [{ "source": "/join/:code", "destination": "/index.html" }]
}
```

Vercel project settings: Framework **Vite**, Build `npm run build`, Output `dist`. Environment variables: `VITE_API_BASE_URL=https://<backend>.onrender.com`, `VITE_PUBLIC_WEBSITE_URL=https://<your-site>.vercel.app`, `VITE_ANDROID_APK_DOWNLOAD_URL=<optional https APK URL>`, `VITE_AUTH_DIAGNOSTICS=0`.

- [ ] Add the Vercel domain to Firebase **Authorized domains** (Step 1) and to `ATTENDO_CORS_ORIGINS` on Render (Step 9).
- [ ] Open `https://<your-site>.vercel.app/join/<class-code>` → invitation preview renders (proves the rewrite).
- [ ] Chrome DevTools → Application → Manifest / Service Workers registered (service worker registers in production builds only, `src/main.jsx`). `[SCREENSHOT]`

*Netlify alternative:* publish `dist/`; `public/_redirects` already handles `/join/*`.

## Step 11 — Android release APK (for the student app)

```powershell
cd student_mobile_app
flutter build apk --release --dart-define=ATTENDO_API_BASE_URL=https://<backend>.onrender.com --dart-define=ATTENDO_INVITE_HOST=<your-site>.vercel.app
```

Release signing reads `android/key.properties` (git-ignored); create the keystore locally. Without it, demo with a debug build.

---

## Known limitation to state honestly (do not fix before defense)

First-time **Google** sign-in in the student app attempts to create `users/{uid}` with an empty `studentNumber`; the deployed `firestore.rules` accepts creation only when `studentNumber` matches `^[0-9]{2}-[0-9]{5}$`, so that first write is rejected. **Student Email/Password sign-up is the supported demo path.** Document under Chapter 5 Limitations / Recommendations.

## Pre-defense smoke test (T-30 minutes)

- [ ] `/health` and `/firebase-check` → ok on the deployed backend.
- [ ] Instructor login → dashboard loads classes.
- [ ] Start session → QR rotates every 30 s with countdown.
- [ ] Student app (Email/Password account) scans → "Present" appears on the attendance sheet.
- [ ] End session → absent students finalized; record visible in Attendance Log; export works.
- [ ] Phone hotspot ready as Wi-Fi fallback; local uvicorn + `npm run dev` ready as offline-LAN fallback.
