# Attendo

Attendo is a capstone project with a React progressive web app (instructor portal and student portal, both installable from the browser), an optional Flutter Android student app, a FastAPI service, and Firebase Authentication/Cloud Firestore. Firebase Authentication provides client identity; the FastAPI backend performs most application data operations using Firebase Admin and Firestore.

## Project structure

- `src/`, root HTML files, `assets/`, and `public/` — React 19 instructor website, styles, static assets, and PWA files. Vite builds the HTML entry points listed in `vite.config.js`.
- `backend/` — FastAPI service using Firebase Admin and Cloud Firestore. See [`backend/README.md`](backend/README.md) for invitation, QR token, and push notification operations.
- `student_mobile_app/` — Flutter Android student app. See [`student_mobile_app/README.md`](student_mobile_app/README.md) for app setup, invite links, and backend-integrated QR attendance check-in.
- `src/student/` and `student.html` — student web portal: registration, class join, camera QR check-in, attendance history and profile. Works in any phone or computer browser; installs as **Attendo Student**.
- `api/index.py`, `vercel.json`, `requirements.txt` — Vercel deployment: static PWA plus the FastAPI app as a Python function under `/api`.
- `firestore.rules` and `firestore.indexes.json` — client access rules and composite index definitions.

## Website pages

- `/` — public front page (`src/landing/`). It loads without Firebase or the app bundle.
- `/demo/` — the instructor app on sample data, with no account (see [Live demo](#live-demo)).
- `index.html` — instructor sign-in and account creation, including email/password and Google sign-in.
- `dashboard.html` — create, edit, archive, restore, delete, and open classes.
- `class-detail.html` — class details, enrolled students, invitation link/code, and attendance session controls with a rotating QR code.
- `attendance-sheet.html` — current or selected attendance records, search, and status filters.
- `attendance-log.html` — finalized session history, filtering, record correction, and CSV/Excel workbook export.
- `archived.html` — archived classes.
- `settings.html` — browser-stored appearance preferences and account actions.
- `review-information.html` — first-time instructor profile completion.
- `verify-email.html`, `reset-password.html` — Firebase email action handlers and verification status UI.
- `student-email-verified.html` — completion page for the Student App's Firebase verification flow.
- `student.html` — student web portal (installable PWA with its own manifest, `student.webmanifest`).
- `/join/<class-code>` — public class invitation preview with *Join on the web* and an optional APK download link.

## Live demo

`/demo/dashboard.html` runs the real instructor pages against an in-memory copy of `backend/main.py`'s instructor routes (`src/demo/demoApi.js`) and invented sample data (`src/demo/demoData.js`). Demo mode is decided once per page load from the URL path (`src/demo/demoMode.js`); `assets/js/firebase.js` then supplies a stand-in auth object and `src/services/api.js` answers locally, so the demo sends nothing to Firebase or the API. Crossing the `/demo/` boundary always reloads the page. When an instructor route or response changes, update `demoApi.js` too.

`vercel.json` and `public/_redirects` rewrite `/demo/*` to `index.html`.

The front page screenshots (`assets/images/tour-*.webp`) and the link preview image (`public/og.png`) are captures of this demo and front page.

## Firebase and data access

The website initializes Firebase Authentication and Firestore in `assets/js/firebase.js`. Website sign-in, Google sign-in, email verification, and password reset use Firebase Authentication. Application data requests from the website use FastAPI with the signed-in user's Firebase ID token; the website does not directly read or write Firestore application data.

The Android app initializes Firebase from `student_mobile_app/lib/firebase_options.dart`; its Android Gradle configuration uses application ID `com.attendo.student` and the Google Services Gradle plugin. Firebase Authentication handles student email/password and Google flows. The app directly reads and creates the signed-in user's initial `users/{uid}` profile in Firestore. `firestore.rules` allows users to read their own profile and create a student profile with a matching student-number format, while blocking client updates and deletes. Later profile updates and account deletion use the backend. Other application data, including classes, enrollments, attendance, and push preferences/device registration, is accessed through the authenticated FastAPI API.

The backend initializes Firebase Admin from the service account path in `GOOGLE_APPLICATION_CREDENTIALS` and uses the Admin SDK for Firestore and Firebase Authentication token verification. The Admin SDK is not constrained by client Firestore rules. The backend checks the verified user's stored role and resource ownership for instructor and student routes. Never put service-account credentials in the website or Android app.

There is a source-level onboarding mismatch to resolve or verify: a first-time Google student sign-in attempts to create a profile with an empty student number, while the checked-in `firestore.rules` permits profile creation only when the number matches `NN-NNNNN`. The app's profile completion form and backend update route exist, but they require the initial profile to exist. Therefore first-time Google onboarding may be rejected by the checked-in client rules; confirm the rules deployed to Firebase and the intended creation flow before relying on it.

## Implemented workflows

### Instructor website

The website supports instructor profile setup, class CRUD and archiving, invitation code rotation, enrolled-student viewing, attendance session start/end, attendance record review and correction, and report exports. While a session is active, the class page and the attendance sheet reload its check-ins every 10 seconds when the tab is visible (one Firestore read per saved check-in, each time). Class/profile/session/record data are stored through the backend in Firestore. The website stores appearance settings in browser local storage and keeps class data in an in-memory cache while open.

The API covers instructor profiles and account deletion; class management and invitations; enrollments; attendance session creation, lookup, QR token issuance, ending/finalization, record listing, correction, and deletion; student enrollment and class views; student profile and email synchronization; push settings/device registration; and public invitation previews. The route implementations are in `backend/main.py`.

### Student app and attendance check-in

The app supports account/profile flows, invitation preview and enrollment, enrolled class and classmate views, attendance history, calendar, QR scanning, settings, and push notification preferences. Theme and accent choices are stored locally. Student email/password accounts must verify their email before accessing the app; Google sign-in does not require that additional verification step.

Student QR attendance check-in is backend-integrated:

1. An instructor starts a session through the website. FastAPI creates the active session in Firestore and creates a notification outbox event.
2. The website requests an attendance QR token from FastAPI. The backend associates the token hash with the class/session and a 30-second expiry. The website refreshes the token every 30 seconds and displays the returned expiry countdown.
3. The Android scanner reads the QR token, checks its expected token format, and calls `POST /student/attendance/check-in` with the token and currently selected class ID using the student's Firebase ID token.
4. The backend verifies the Firebase identity and student role; checks profile/deletion state, token hash and expiry, active session and class association, matching selected class, and current enrollment; then transactionally creates one `Present` record per student/session. Duplicate, expired, inactive-session, class-mismatch, and not-enrolled cases are rejected.
5. The API returns the saved attendance record, and the app displays the check-in result. The student attendance tab and instructor website load records from the backend.

Ending a session invalidates its active token, marks the session ended, creates `Absent` records for enrolled students without a record, and marks finalization complete. This flow is implemented in the source; live availability still depends on correctly configured Firebase and backend services.

### Notifications

The student app uses Firebase Cloud Messaging and local Android notifications for one push type: an instructor starting a QR attendance session. The backend stores device registration, preference, outbox, and delivery records in Firestore, and sends only to current enrollees whose preference is enabled. Session start attempts delivery immediately; transient failures remain in the outbox for retries.

Retry processing is not a background loop inside FastAPI. Configure an external scheduler, such as Cloud Scheduler, to call `POST /internal/notifications/run-scheduler` every minute with the `X-Attendo-Scheduler-Secret` header. Deploy the `pushNotificationOutbox` composite index in `firestore.indexes.json`. The backend process must be available when scheduler requests run; no always-on deployment or scheduler is configured by the source tree itself. See [`backend/README.md`](backend/README.md) for retry behavior and FCM setup.

## Invitation links and Android App Links

The website creates shareable class invitation links. `attendo://join/<class-code>` is handled by the Android manifest and app navigation. Configured HTTPS links at `https://<host>/join/<class-code>` are also handled by an Android `autoVerify` intent filter. The app accepts HTTPS links only when their host matches the `ATTENDO_INVITE_HOST` Dart define. Set the same host using the Gradle `attendoInviteHost` property or `ATTENDO_INVITE_HOST` environment variable when building Android.

The app carries an invitation code in memory through sign-in, registration, and email verification while the app process remains open. It does not implement deferred deep linking after installation or process termination; reopen the original invite in that case. Student verification supports the `attendo://verify-email` callback and an in-app verification refresh flow.

No `assetlinks.json` is present in this repository. For verified HTTPS App Links, publish `/.well-known/assetlinks.json` on the configured host with package ID `com.attendo.student` and the SHA-256 fingerprint of the signing certificate used for that build (Play App Signing certificate for Play distribution). The manifest filter and host parsing are implemented, but domain verification requires the external file, matching host, and signed app to be correctly configured. The public website invitation preview exposes only class name, section, optional subject, and instructor display name; enrollment requires the authenticated app. APK download is shown only when a valid HTTPS URL is configured.

## Requirements and local development

Install Node.js/npm for the website, Python for the backend, and Flutter plus Android build tooling for the app. Firebase project access is required. The backend requires a Firebase Admin service account with Firestore access and FCM send permission if notifications are enabled.

### Instructor website

From the repository root:

```shell
npm install
npm run dev
```

Vite prints the local URL. `npm run build` creates the multi-page production build in `dist/`; `npm run preview` serves that build locally. `npm test` runs the website unit tests. Copy `.env.example` to `.env.local` and fill in the `VITE_FIREBASE_*` values from the Firebase web app.

### FastAPI backend

From the `backend/` directory, install dependencies and configure `GOOGLE_APPLICATION_CREDENTIALS` to point to a valid Firebase Admin service account file. `backend/firebase.py` also loads a `backend/.env` file when present. Then start the API with:

```shell
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload
```

### Student Android app

From `student_mobile_app/`:

```shell
flutter pub get
flutter run --dart-define=ATTENDO_API_BASE_URL=http://10.0.2.2:8000
```

The example API URL targets a backend on the development host when using an Android emulator. For a physical device, use a reachable machine address. Android debug/profile builds permit local HTTP; use HTTPS for a deployed backend.

## Configuration

The website reads these Vite build-time variables:

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | FastAPI base URL for authenticated website requests and public invitation previews. |
| `VITE_PUBLIC_WEBSITE_URL` | Public origin used to build HTTPS class invitation links; defaults to the current browser origin. |
| `VITE_ANDROID_APK_DOWNLOAD_URL` | Optional HTTPS APK URL shown on invitation previews. |
| `VITE_AUTH_DIAGNOSTICS` | `1` enables limited development diagnostics for local API hosts. |
| `VITE_FIREBASE_*` | Firebase web app configuration (API key, auth domain, project ID, storage bucket, sender ID, app ID, measurement ID). |

The student app accepts `ATTENDO_API_BASE_URL` and `ATTENDO_INVITE_HOST` Dart defines. Android invite host configuration can also use the Gradle `attendoInviteHost` property or `ATTENDO_INVITE_HOST` environment variable. The backend uses `GOOGLE_APPLICATION_CREDENTIALS` (or `FIREBASE_SERVICE_ACCOUNT_JSON` with the key's JSON or base64 contents, used on Vercel), `ATTENDO_CORS_ORIGINS`, `ATTENDO_PUBLIC_WEBSITE_URL`, `ATTENDO_SCHEDULE_TIMEZONE`, `ATTENDO_NOTIFICATION_SCHEDULER_SECRET`, and optionally `ATTENDO_ENVIRONMENT`/`ATTENDO_AUTH_DIAGNOSTICS`. The QR token lifetime is fixed at 30 seconds in code. Backend CORS defaults include local Vite origins; add explicit deployed website origins for browser requests. See [`backend/README.md`](backend/README.md) for details. No secret values belong in this document.

Firebase client configuration is present in website and Android source/configuration. Confirm the intended Firebase project, enabled Authentication providers, registered Android app, and deployed service-account permissions for the target environment.

## Build and hosting

### Vercel (recommended: website + API in one project)

```shell
npx vercel login
npx vercel link
npx vercel --prod
```

`vercel.json` builds the site with `npm run build`, serves `dist/`, runs `api/index.py` (the FastAPI app mounted at `/api`), rewrites `/join/<code>`, and sets security headers. In the Vercel project, set the `VITE_FIREBASE_*` variables, `VITE_API_BASE_URL=/api`, `VITE_PUBLIC_WEBSITE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `ATTENDO_CORS_ORIGINS`, `ATTENDO_PUBLIC_WEBSITE_URL`, `ATTENDO_ENVIRONMENT=production` and `ATTENDO_NOTIFICATION_SCHEDULER_SECRET`, then add the Vercel domain to Firebase Authentication → Authorized domains. `.vercelignore` keeps environment files, keys, docs and the Flutter app out of the upload.

### Other hosts

The website uses Vite's multi-page build. For Netlify, run `npm run build` and publish `dist/`; `public/_redirects` routes `/join/*` through the website entry. The service worker is registered in production and caches public static assets under `/assets/`, plus the manifest, icons, and offline message. It does not cache page navigations, authenticated requests, API responses, Firebase data, or instructor records, so authenticated features need a network connection.

No backend hosting manifest or Android App Links association file is included in the repository. The Android Gradle release build reads release signing values from `android/key.properties`; signing credentials and a release keystore must be supplied outside source control. An APK can be built with Flutter/Gradle after that configuration, but the repository does not provide a verified release/distribution pipeline. The APK link is a build-time website setting.

The source verifies implementation, not live service state. Live verification is still needed for the active Firebase project and providers, backend URL/availability and credentials, production CORS and website origins, deployed scheduler and secret, Firestore index deployment, Android host association and certificate fingerprint, and APK release URL.
