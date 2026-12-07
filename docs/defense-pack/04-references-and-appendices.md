# Attendo Manuscript — References and Appendices

# REFERENCES

> APA 7th edition, alphabetical, 0.5 in hanging indent (applied by the DOCX compiler).

Bangor, A., Kortum, P., & Miller, J. (2009). Determining what individual SUS scores mean: Adding an adjective rating scale. *Journal of Usability Studies, 4*(3), 114–123.

Brooke, J. (1996). SUS: A "quick and dirty" usability scale. In P. W. Jordan, B. Thomas, B. A. Weerdmeester, & I. L. McClelland (Eds.), *Usability evaluation in industry* (pp. 189–194). Taylor & Francis.

Cozmo. (n.d.). *jsQR* [Computer software]. GitHub. https://github.com/cozmo/jsQR

Google. (n.d.-a). *Verify ID tokens*. Firebase Documentation. https://firebase.google.com/docs/auth/admin/verify-id-tokens

Google. (n.d.-b). *Firebase Cloud Messaging*. Firebase Documentation. https://firebase.google.com/docs/cloud-messaging

Google. (n.d.-c). *Index types in Cloud Firestore*. Firebase Documentation. https://firebase.google.com/docs/firestore/query-data/index-overview

Google. (n.d.-d). *Get started with Cloud Firestore Security Rules*. Firebase Documentation. https://firebase.google.com/docs/firestore/security/get-started

Google. (n.d.-e). *Transactions and batched writes*. Firebase Documentation. https://firebase.google.com/docs/firestore/manage-data/transactions

Google. (n.d.-f). *Flutter documentation*. https://docs.flutter.dev/

International Organization for Standardization. (2018). *Ergonomics of human-system interaction — Part 11: Usability: Definitions and concepts* (ISO Standard No. 9241-11:2018).

MDN Web Docs. (n.d.). *Progressive web apps*. Mozilla. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps

Meta Platforms. (n.d.). *React*. https://react.dev/

Nielsen, J. (1994, April 24). *10 usability heuristics for user interface design*. Nielsen Norman Group. https://www.nngroup.com/articles/ten-usability-heuristics/

OWASP Foundation. (2021). *OWASP Top 10:2021*. https://owasp.org/Top10/

Pydantic. (n.d.). *Pydantic documentation*. https://docs.pydantic.dev/

Python Software Foundation. (n.d.). *secrets — Generate secure random numbers for managing secrets*. Python Documentation. https://docs.python.org/3/library/secrets.html

Ramírez, S. (n.d.). *FastAPI*. https://fastapi.tiangolo.com/

Republic Act No. 10173. (2012). *Data Privacy Act of 2012*. Official Gazette of the Republic of the Philippines. https://www.officialgazette.gov.ph/2012/08/15/republic-act-no-10173/

Sauro, J. (2011). *A practical guide to the System Usability Scale: Background, benchmarks & best practices*. Measuring Usability LLC.

Vercel. (n.d.). *Vercel documentation*. https://vercel.com/docs

Vite. (n.d.). *Vite guide*. https://vite.dev/guide/

> Citation check before submission: every in-text citation in Chapters 1–6 must appear here, and every entry here must be cited at least once. Current in-text uses: Nielsen (1994); Brooke (1996); Bangor et al. (2009); Sauro (2011); OWASP Foundation (2021); Republic Act No. 10173 (2012); Ramírez (n.d.); Pydantic (n.d.); Google (n.d.-a to n.d.-f); Meta Platforms (n.d.); Vite (n.d.); Vercel (n.d.); Cozmo (n.d.); MDN Web Docs (n.d.); Python Software Foundation (n.d.); ISO (2018).

---

# APPENDICES

## Appendix A — System Screenshots

Screenshots are captured from the running system (`capture_screens.py` captures the signed-out screens automatically) with the dummy accounts `instructor.demo@cdm.edu.ph` and `student.demo@cdm.edu.ph` (student number `24-00001`) only. No real student data appears.

Table A.1. Screenshot checklist

| No. | Screen | Device | Status |
| --- | --- | --- | --- |
| A.1 | Instructor sign-in and registration with password checklist | Laptop | Captured 8 Dec 2026: `A_instructor_signin.png`, Figure 5.1 |
| A.2 | Instructor dashboard with class cards | Laptop | `[INSERT SCREENSHOT]` |
| A.3 | Create class dialog | Laptop | `[INSERT SCREENSHOT]` |
| A.4 | Class details with invitation link and code | Laptop | `[INSERT SCREENSHOT]` |
| A.5 | Attendance session with rotating QR code | Laptop | `[INSERT SCREENSHOT]` |
| A.6 | Attendance sheet with search and filter | Laptop | `[INSERT SCREENSHOT]` |
| A.7 | Attendance log with correction dialog | Laptop | `[INSERT SCREENSHOT]` |
| A.8 | Exported Excel workbook | Laptop | `[INSERT SCREENSHOT]` |
| A.9 | Archived classes and settings | Laptop | `[INSERT SCREENSHOT]` |
| A.10 | Public invitation page (Join on the web) | Phone | Invalid-code state captured: `A_invitation_invalid_mobile.png`; valid invitation `[INSERT SCREENSHOT]` |
| A.11 | Student portal sign-in and sign-up with validation messages | Phone and laptop | Captured 8 Dec 2026: `A_student_signin_mobile.png`, `A_student_signin_desktop.png`, Figure 5.8 |
| A.12 | Student email verification screen | Phone | `[INSERT SCREENSHOT]` |
| A.13 | Student class list and join preview | Phone | `[INSERT SCREENSHOT]` |
| A.14 | Student class page with attendance totals | Phone | `[INSERT SCREENSHOT]` |
| A.15 | Student camera scanner and "Attendance recorded: Present" | Phone | `[INSERT SCREENSHOT]` |
| A.16 | Student profile page | Phone | `[INSERT SCREENSHOT]` |
| A.17 | Browser install prompt and installed app icons (instructor and student) | Phone and laptop | `[INSERT SCREENSHOT]` |
| A.18 | Responsive views at 375, 768 and 1440 px | Browser DevTools | `[INSERT SCREENSHOT]` |

## Appendix B — API Documentation

The API exposes 36 endpoints. The full reference — method, path, purpose, authentication, role, request model, response and every status code, with the CRUD mapping and the logging inventory — is in `docs/defense-pack/02-api-reference.md`. In production every path is served under the `/api` prefix (for example `https://<site>/api/health`), and the interactive OpenAPI documentation is at `/api/docs`.

Table B.1. Student endpoints used by the student web portal

| Method | Path | Purpose | Success | Main errors |
| --- | --- | --- | --- | --- |
| GET | `/student/enrollments` | List the student's classes | 200 | 401, 403 |
| POST | `/student/enrollments/preview` | Preview a class by invitation code | 200 | 404, 422 |
| POST | `/student/enrollments` | Join a class | 201 | 404, 409, 422 |
| DELETE | `/student/classes/{classId}/enrollment` | Leave a class | 204 | 404, 409 |
| GET | `/student/classes/{classId}/attendance-records` | Own attendance history | 200 | 404 |
| POST | `/student/attendance/check-in` | Check in with `{token, classId}` | 201 | 401, 403, 409, 422 |
| PUT | `/student/profile` | Update name, student number, course, section, year level | 200 | 409, 422 |

`[INSERT SCREENSHOT: Swagger UI /api/docs — operation list]`

Figure B.1. OpenAPI documentation (Swagger UI)

## Appendix C — Postman Testing Evidence

The importable collection `Attendo_Defense_QA.postman_collection.json` (42 requests in folders 01 Public, 02 Instructor, 03 Student, 04 Negative/Security) uses the collection variables `baseUrl` (set to `https://<site>/api`), `instructorToken` and `studentToken`. Tokens are obtained by signing in with the dummy accounts and are never saved in the exported collection.

Table C.1. Postman evidence checklist

| No. | Request | Expected | Status |
| --- | --- | --- | --- |
| C.1 | `GET /health` | 200 | `[INSERT SCREENSHOT]` |
| C.2 | `POST /instructor/classes` | 201 | `[INSERT SCREENSHOT]` |
| C.3 | `GET /instructor/classes` | 200 | `[INSERT SCREENSHOT]` |
| C.4 | `PUT /instructor/classes/{id}` | 200 | `[INSERT SCREENSHOT]` |
| C.5 | `DELETE /instructor/classes/{id}` (archived) | 204 | `[INSERT SCREENSHOT]` |
| C.6 | `POST /student/attendance/check-in` | 201 | `[INSERT SCREENSHOT]` |
| C.7 | No token | 401 | `[INSERT SCREENSHOT]` |
| C.8 | Student token on an instructor route | 403 | `[INSERT SCREENSHOT]` |
| C.9 | Unknown field | 422 | `[INSERT SCREENSHOT]` |
| C.10 | Duplicate check-in | 409 | `[INSERT SCREENSHOT]` |
| C.11 | Collection Runner summary | All requests return their expected codes | `[INSERT SCREENSHOT]` |

## Appendix D — Database Documentation

The complete collection hierarchy, ERD, data dictionary (field, type, description, constraints, required or automatic) for all 13 collections and subcollections — including the notification outbox, delivery and maintenance collections not detailed in Chapter 3 — the security rules, indexes and transaction catalogue are in `docs/defense-pack/02-database-design.md`. The deployed rules and indexes are `firestore.rules` and `firestore.indexes.json` in the repository root.

`[INSERT SCREENSHOT: Firestore Data view showing users, classes, enrollments and records with dummy data]`

Figure D.1. Firestore collections

## Appendix E — Security Testing Evidence

- E.1 Test case tables TC-SEC-01 to TC-SEC-14 (Section 4.6; full detail in `03-qa-and-rtm.md`).
- E.2 Terminal output of `pytest` (116 passed), showing the authentication, authorization and QR-replay tests. `[INSERT SCREENSHOT]`
- E.3 Live 401 response and the matching backend log line (`category=missing_or_malformed_bearer`). `[INSERT SCREENSHOT]`
- E.4 Postman negative tests C.7–C.10 (Appendix C).
- E.5 Response headers of the deployed site (`Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`). `[INSERT SCREENSHOT]`
- E.6 Security architecture and OWASP mapping: `docs/defense-pack/02-security-architecture.md`.

## Appendix F — HCI Evaluation Instrument and Results

- F.1 Participant consent form (text in `03-hci-usability-kit.md`, Section 2.3).
- F.2 Five-task usability test script and observation sheet.
- F.3 SUS questionnaire and scoring formula.
- F.4 Raw SUS responses (`sus_responses_template.csv`) and scores computed with `compute_sus.py` `[PENDING LIVE DATA]`.
- F.5 Heuristic compliance matrix (Table 3.12).

Source: `docs/defense-pack/03-hci-usability-kit.md`.

## Appendix G — User Manual

### G.1 Installing Attendo from the browser

Attendo needs no app store. Open the website in Chrome or Edge (Android, Windows, macOS) or Safari (iPhone).

- **Android / desktop Chrome or Edge:** choose *Install app* in the address bar or browser menu (*Add to Home screen* on Android).
- **iPhone / iPad (Safari):** tap *Share*, then *Add to Home Screen*.

The instructor portal installs as **Attendo**, and the student portal (`/student.html`) installs separately as **Attendo Student**.

### G.2 Instructor (website)

1. **Create an account.** Open the Attendo website and choose *Create account*. Enter your email and a password that satisfies every rule on the checklist (at least 12 characters, with uppercase, lowercase, number and symbol, and no common words or sequences). You may instead use the Google sign-in button.
2. **Verify your email.** Open the verification link sent to your inbox, then sign in.
3. **Complete your profile.** On *Review Information*, enter your full name and continue to the dashboard.
4. **Create a class.** Choose *Create class*, then enter the class name, section, room, one or more meeting days and times, and a card colour. Save.
5. **Invite students.** Open the class. Copy the invitation link or code and share it with your students. To stop an old code from being used, generate a new invitation code from the same panel.
6. **Take attendance.** On the class page choose *Start attendance*. Display the QR code to the class; it changes every 30 seconds and shows a countdown. Students scan it with the student portal or the Android app.
7. **Monitor attendance.** Open *Attendance Sheet* to see who is present. Use the search box (name or student number) and the status filter.
8. **End the session.** Choose *End attendance*. Students who did not check in are recorded as *Absent* automatically.
9. **Correct a record.** In *Attendance Log*, open a finalized session, choose a student's status, confirm, and save. The original status and the time of the correction are kept.
10. **Export a report.** In *Attendance Log*, choose *Export to Excel*, select classes and a date range, and download the workbook.
11. **Archive, restore or delete a class.** Archive a class from its card menu; restore or permanently delete it from the *Archived* page.
12. **Settings.** Change your display name or appearance, sign out, or delete your account. Account deletion requires a recent sign-in.

### G.3 Student (web portal — phone or computer)

1. **Open the portal.** Go to `https://<site>/student.html`, or tap *Join on the web* on the invitation link your instructor shared. Install it from the browser if you wish (G.1).
2. **Create an account.** Choose *Create account*. Enter your full name, student number (format `24-00001`), course, section, year level, email and a password, then confirm the password. Every field with a problem is highlighted at once.
3. **Verify your email.** Open the link sent to your inbox, then return and choose *I’ve verified my email*.
4. **Join a class.** On *Classes*, enter the class code or paste the invitation link, choose *Find class*, check the class details, then choose *Join this class*. If you opened an invitation link, the code is filled in for you.
5. **Check in.** When your instructor starts attendance, open the class and choose *Scan attendance QR code*. Allow camera access and point the camera at the code on screen. "Attendance recorded: Present" confirms your check-in. If the code expired, scan the newest one.
6. **View your attendance.** The class page shows your present and absent totals, your attendance rate and each session's status.
7. **Profile.** Choose *Profile* to update your details or sign out. To leave a class, open it and choose *Leave class*; you cannot leave while attendance is in progress.

### G.4 Student (Android app, optional)

1. Install the Attendo APK from the invitation page if your instructor provides it.
2. Register with email and password (first-time Google sign-in is not supported in the Android app), verify your email, then sign in.
3. Join, check in and view records as in G.3. The app also offers a calendar view and push notifications when a session starts (*Settings*).

`[INSERT SCREENSHOT: one image per major step]`

## Appendix H — Installation and Deployment Guide

No secret values appear in this guide. Detailed Firebase steps: `docs/defense-pack/01-firebase-deployment-checklist.md`.

**H.1 Prerequisites.** Node.js 22, Python 3.12, the Firebase CLI (`npm install -g firebase-tools`), a Vercel account, and access to the Firebase project. Flutter with the Android SDK is needed only for the optional Android app.

**H.2 Firebase project.** Enable Email/Password and Google sign-in. Create Firestore in Native mode. Register a Web app (and optionally an Android app, `com.attendo.student`). Generate an Admin SDK service-account key and store it **outside** the repository.

**H.3 Database rules and indexes.**

```powershell
firebase use <project-id>
```

```powershell
firebase deploy --only firestore
```

**H.4 Local development.**

```powershell
cd backend
Copy-Item .env.example .env
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m uvicorn main:app --reload
```

Set `GOOGLE_APPLICATION_CREDENTIALS` in `backend/.env`. Verify `http://127.0.0.1:8000/health`, `/firebase-check` and `/docs`. In the repository root, copy `.env.example` to `.env.local`, fill in the `VITE_FIREBASE_*` values from the Firebase web app, then run `npm ci` and `npm run dev`. The student portal is at `http://localhost:5173/student.html`.

**H.5 Deploying to Vercel.** The repository deploys as one Vercel project (website + API).

```powershell
npx vercel login
```

```powershell
npx vercel link
```

Set these environment variables for the Production environment (Vercel dashboard → Settings → Environment Variables, or `npx vercel env add <NAME> production`):

Table H.1. Vercel environment variables

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID` | From the Firebase web app configuration |
| `VITE_API_BASE_URL` | `/api` |
| `VITE_PUBLIC_WEBSITE_URL` | `https://<site>` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Contents of the service-account key file (raw JSON or base64) |
| `ATTENDO_CORS_ORIGINS` | `https://<site>` |
| `ATTENDO_PUBLIC_WEBSITE_URL` | `https://<site>` |
| `ATTENDO_ENVIRONMENT` | `production` |
| `ATTENDO_NOTIFICATION_SCHEDULER_SECRET` | A long random value |

Then deploy:

```powershell
npx vercel --prod
```

Finally, add the Vercel domain to Firebase Console → Authentication → Settings → Authorized domains. Verify `https://<site>/api/health`, `/api/firebase-check`, `/api/docs` and `/student.html`.

**H.6 Android app (optional).** In `student_mobile_app/`, run `flutterfire configure --project=<project-id> --platforms=android`, then `flutter build apk --release --dart-define=ATTENDO_API_BASE_URL=https://<site>/api --dart-define=ATTENDO_INVITE_HOST=<site-host>`. Signing settings in `android/key.properties` are not committed.

**H.7 Automated tests.**

```powershell
cd backend; .\.venv\Scripts\python -m pytest tests -q
```

```powershell
npm test
```

```powershell
cd student_mobile_app; flutter test; flutter analyze
```

## Appendix I — Repository and Project Files

**Repository URL:** `[PENDING HUMAN INPUT: GitHub repository URL]`

**Deployed system URL:** `[PENDING LIVE RUN: Vercel production URL]`

Table I.1. Repository structure

| Path | Contents |
| --- | --- |
| `index.html`, `dashboard.html`, … `student.html` | Page entry points (instructor portal and student portal) |
| `src/` | React components, pages, data helpers and tests; `src/student/` is the student portal |
| `assets/` | Shared CSS and the Firebase web client |
| `public/` | Manifests (`manifest.webmanifest`, `student.webmanifest`), service worker, offline page, icons |
| `api/index.py` | Vercel serverless entry point that mounts the FastAPI app at `/api` |
| `backend/` | FastAPI application (`main.py`, `firebase.py`, `notifications.py`) and tests |
| `student_mobile_app/` | Flutter Android companion app |
| `firestore.rules`, `firestore.indexes.json`, `firebase.json` | Database rules and indexes |
| `vercel.json`, `requirements.txt`, `.vercelignore` | Deployment configuration |
| `.env.example`, `backend/.env.example` | Environment variable templates (no real values) |
| `docs/defense-pack/` | Manuscript sources, API and database references, QA, HCI kit, Postman collection |

Configuration templates (`.env.example`, `backend/.env.example`) list every variable with an explanation and no real values. Files holding real keys (`.env.local`, `backend/.env`, `google-services.json`, `firebase_options.dart`, the service-account key) are excluded by `.gitignore` and `.vercelignore`.
