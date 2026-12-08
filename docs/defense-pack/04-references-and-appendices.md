# Attendo Manuscript — References and Appendices

# REFERENCES

> APA 7th edition, alphabetical, 0.5 in hanging indent (applied by the DOCX compiler).

Bangor, A., Kortum, P., & Miller, J. (2009). Determining what individual SUS scores mean: Adding an adjective rating scale. *Journal of Usability Studies, 4*(3), 114–123.

Bondoc, B. C. (2023). Web-based smart attendance monitoring system using QR code and GSM module for SMS notification. *World Journal of Advanced Research and Reviews, 20*(3), 1843–1849. https://doi.org/10.30574/wjarr.2023.20.3.2644

Brooke, J. (1996). SUS: A "quick and dirty" usability scale. In P. W. Jordan, B. Thomas, B. A. Weerdmeester, & I. L. McClelland (Eds.), *Usability evaluation in industry* (pp. 189–194). Taylor & Francis.

Cozmo. (n.d.). *jsQR* [Computer software]. GitHub. https://github.com/cozmo/jsQR

David, A. P. J., Mabanta, M. J. D. L., Ellamil, S. D. S., & Peñalba, E. H. (2021). Acceptability of an attendance monitoring system using QR code among college instructors and students. *Journal of Education Naresuan University, 23*(3). https://so06.tci-thaijo.org/index.php/edujournal_nu/article/view/221450

Fauzan, R., Krisnahati, I., Nurwibowo, B. D., & Wibowo, D. A. (2022). A systematic literature review on progressive web application practice and challenges. *IPTEK The Journal for Technology and Science, 33*(1), 43–58. https://doi.org/10.12962/j20882033.v33i1.13904

Google. (n.d.-a). *Verify ID tokens*. Firebase Documentation. https://firebase.google.com/docs/auth/admin/verify-id-tokens

Google. (n.d.-b). *Firebase Cloud Messaging*. Firebase Documentation. https://firebase.google.com/docs/cloud-messaging

Google. (n.d.-c). *Index types in Cloud Firestore*. Firebase Documentation. https://firebase.google.com/docs/firestore/query-data/index-overview

Google. (n.d.-d). *Get started with Cloud Firestore Security Rules*. Firebase Documentation. https://firebase.google.com/docs/firestore/security/get-started

Google. (n.d.-e). *Transactions and batched writes*. Firebase Documentation. https://firebase.google.com/docs/firestore/manage-data/transactions

Google. (n.d.-f). *Flutter documentation*. https://docs.flutter.dev/

International Organization for Standardization. (2018). *Ergonomics of human-system interaction — Part 11: Usability: Definitions and concepts* (ISO Standard No. 9241-11:2018).

Lewis, J. R. (2018). The System Usability Scale: Past, present, and future. *International Journal of Human–Computer Interaction, 34*(7), 577–590. https://doi.org/10.1080/10447318.2018.1455307

Maleriado, M. A. C., & Carreon, J. R. (2019). The features of quick response (QR) code as an attendance monitoring system: Its acceptability and implication to classroom. In *The Asian Conference on Education & International Development 2019: Official conference proceedings*. The International Academic Forum. https://papers.iafor.org/submission44683/

MDN Web Docs. (n.d.). *Progressive web apps*. Mozilla. https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps

Meta Platforms. (n.d.). *React*. https://react.dev/

Mohd Nasir, M. A. Y., Zakaria, N., Hamzah, N., Rubani, S. N. K., & Ariffin, A. (2021). Student's attendance system using QR code. *Research and Innovation in Technical and Vocational Education and Training, 1*(1). https://doi.org/10.30880/ritvet.2021.01.01.018

Nielsen, J. (1994, April 24). *10 usability heuristics for user interface design*. Nielsen Norman Group. https://www.nngroup.com/articles/ten-usability-heuristics/

Nwabuwe, A., Sanghera, B., Alade, T., & Olajide, F. (2023). Fraud mitigation in attendance monitoring systems using dynamic QR code, geofencing and IMEI technologies. *International Journal of Advanced Computer Science and Applications, 14*(4), 938–945. https://ueaeprints.uea.ac.uk/id/eprint/93712

OWASP Foundation. (2021). *OWASP Top 10:2021*. https://owasp.org/Top10/

Pydantic. (n.d.). *Pydantic documentation*. https://docs.pydantic.dev/

Python Software Foundation. (n.d.). *secrets — Generate secure random numbers for managing secrets*. Python Documentation. https://docs.python.org/3/library/secrets.html

Ramírez, S. (n.d.). *FastAPI*. https://fastapi.tiangolo.com/

Republic Act No. 10173. (2012). *Data Privacy Act of 2012*. Official Gazette of the Republic of the Philippines. https://www.officialgazette.gov.ph/2012/08/15/republic-act-no-10173/

Sauro, J. (2011). *A practical guide to the System Usability Scale: Background, benchmarks & best practices*. Measuring Usability LLC.

Vercel. (n.d.). *Vercel documentation*. https://vercel.com/docs

Vite. (n.d.). *Vite guide*. https://vite.dev/guide/

> Citation check (not printed): every in-text citation in Chapters 1–6 appears here and every entry is cited at least once. Related literature and studies (Section 1.2) are dated 2018–2023; the older entries (Nielsen, 1994; Brooke, 1996; Bangor et al., 2009; Sauro, 2011) are the original sources of the evaluation instruments and are cited for the method only.

---

# APPENDICES

## Appendix A — System Screenshots

All screenshots were captured on 8 December 2026 with the dummy accounts `instructor.demo@cdm.edu.ph` (Demo Instructor) and `student.demo@cdm.edu.ph` (Juan Dela Cruz, student number `24-00001`) and demonstration classes only; no real student data appears. Signed-out pages were captured from the production site and signed-in pages from the development build connected to the production API and database. Screens already shown in Chapters 3 and 5 are listed in Table A.1 and not repeated.

Table A.1. Screens presented in the chapters

| Screen | Figure |
| --- | --- |
| Instructor registration with password strength meter | Figure 5.1 |
| Instructor dashboard with class cards | Figure 5.2; responsive views Figure 3.6 |
| Class page with invitation link and code | Figure 5.3 |
| Attendance session with rotating QR code | Figure 5.4 |
| Correction confirmation dialog | Figure 5.5 |
| Exported Excel workbook | Figure 5.6 |
| Public invitation page (valid code, production) | Figure 5.7 |
| Student sign-up with validation messages | Figure 5.8 |
| Student class list | Figure 5.9; responsive views Figure 3.7 |
| Student QR check-in result | Figure 5.10 |

Figure A.1. Instructor sign-in page (production)

Figure A.2. Create class dialog with schedule and colour

Figure A.3. Archived classes page

Figure A.4. Instructor settings: profile, appearance and account deletion

Figure A.5. Attendance Log listing three finalized sessions with totals

Figure A.6. Attendance sheet filtered by the search "dela cruz" and the status *Present* (TC-FE-05)

Figure A.7. Session records before correction (student checked in as Present)

Figure A.8. Session records after the correction, marked *Corrected*

Figure A.9. Export to Excel dialog with class and date selection

Figure A.10. Public invitation page with an invalid code on a phone (production)

Figure A.11. Student portal sign-in on a phone (production)

Figure A.12. Student portal sign-in on a desktop (production)

Figure A.13. Student class page with attendance totals and history (captured before the correction in Figure A.8)

Figure A.14. Student profile page

Figure A.15. Weak password refused on instructor registration, with no request sent (TC-FE-01)

## Appendix B — API Documentation

The API exposes 36 endpoints. The full reference — method, path, purpose, authentication, role, request model, response and every status code, with the CRUD mapping and the logging inventory — is in `docs/defense-pack/02-api-reference.md`. In production every path is served under the `/api` prefix (for example `https://attendo-jade.vercel.app/api/health`), and the interactive OpenAPI documentation is at `https://attendo-jade.vercel.app/api/docs` (Figure 3.9).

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

Sample request and response (captured from the student portal on production, Figure 5.11):

```text
GET https://attendo-jade.vercel.app/api/student/enrollments
Authorization: Bearer <Firebase ID token>
200 OK  application/json
[{"code": "AHXS-M485", "name": "Information Management", "section": "BSIT 3-A", "room": "Room 204",
  "schedule": [{"day": "Monday", "start": "08:00", "end": "10:00"}, ...], "instructor": "Demo Instructor", ...}]
```

## Appendix C — Postman Testing Evidence

The importable collection `Attendo_Defense_QA.postman_collection.json` (42 requests in folders 01 Health and Auth, 02 Instructor CRUD, 03 Attendance Lifecycle, 04 Security Negative Tests) uses the collection variables `baseUrl`, `instructorToken` and `studentToken`. Tokens are obtained by signing in with the dummy accounts and are never saved in the exported collection. On 8 December 2026 the collection was run with Newman against `https://attendo-jade.vercel.app/api`.

Table C.1. Postman results on production (8 December 2026)

| No. | Request | Expected | Actual | Evidence |
| --- | --- | --- | --- | --- |
| C.1 | `GET /health` | 200 | 200 OK | Newman log |
| C.2 | `POST /instructor/classes` | 201 | 201 Created | Figure 4.2 |
| C.3 | `GET /instructor/classes` | 200 | 200 OK | Figure 4.2 |
| C.4 | `PATCH /instructor/classes/{id}` | 200 | 200 OK | Figure 4.2 |
| C.5 | `DELETE /instructor/classes/{id}` (not archived, then archived) | 409, then 204 | 409 Conflict, then 204 No Content | Figure 4.2 |
| C.6 | `POST /student/attendance/check-in` | 201 | 201 Created | Newman log |
| C.7 | No token / invalid token | 401 | 401 Unauthorized | Figure 4.6 |
| C.8 | Student token on an instructor route | 403 | 403 Forbidden | Figure 4.6 |
| C.9 | Blank name and unknown field | 422 | 422 Unprocessable Entity | Figure 4.6 |
| C.10 | Replaced QR, duplicate check-in, expired QR | 401, 409, 401 | 401, 409, 401 | Figure 4.6 |
| C.11 | Collection run summary | All requests return their expected codes | 42 requests, 57 assertions, 0 failures | Figure 4.3 |

## Appendix D — Database Documentation

The complete collection hierarchy, ERD, data dictionary (field, type, description, constraints, required or automatic) for all 13 collections and subcollections — including the notification outbox, delivery and maintenance collections not detailed in Chapter 3 — the security rules, indexes and transaction catalogue are in `docs/defense-pack/02-database-design.md`. The deployed rules and indexes are `firestore.rules` and `firestore.indexes.json` in the repository root. The production data written during testing is shown in Figure 4.4 and the deployed indexes in Figure 4.5.

## Appendix E — Security Testing Evidence

- Test case tables TC-SEC-01 to TC-SEC-15 (Section 4.6; full detail in `03-qa-and-rtm.md`).
- Live negative tests on production: Figure 4.6 and Table C.1.
- Backend log of a rejected request, showing the category only: Figure 3.8.
- Security architecture and OWASP mapping: `docs/defense-pack/02-security-architecture.md`.

Figure E.1. Backend automated tests: 116 passed

Figure E.2. Security headers returned by the production site

Figure E.3. Firestore security rules tested on production with the test accounts (TC-DB-08)

## Appendix F — HCI Evaluation Instrument and Results

- F.1 Participant consent form (text in `03-hci-usability-kit.md`, Section 2.3).
- F.2 Five-task usability test script and observation sheet (Table 4.9; `03-hci-usability-kit.md`).
- F.3 SUS questionnaire (Table F.1) and scoring formula (Section 4.7).
- F.4 Heuristic compliance matrix (Table 3.12).
- F.5 Illustrative SUS dataset and its computed scores (Tables F.2 and F.3).

Table F.1. System Usability Scale items (Brooke, 1996; "system" replaced by "Attendo"), rated 1 (strongly disagree) to 5 (strongly agree)

| Item | Statement |
| --- | --- |
| Q1 | I think that I would like to use Attendo frequently. |
| Q2 | I found Attendo unnecessarily complex. |
| Q3 | I thought Attendo was easy to use. |
| Q4 | I think that I would need the support of a technical person to be able to use Attendo. |
| Q5 | I found the various functions in Attendo were well integrated. |
| Q6 | I thought there was too much inconsistency in Attendo. |
| Q7 | I would imagine that most people would learn to use Attendo very quickly. |
| Q8 | I found Attendo very cumbersome to use. |
| Q9 | I felt very confident using Attendo. |
| Q10 | I needed to learn a lot of things before I could get going with Attendo. |

**Disclosure.** No usability survey was conducted. The ten response sets below were constructed by the proponents, with the faculty's permission given the time constraints, to demonstrate the scoring procedure. They are labelled SIM-01 to SIM-10, are not responses of real participants, and are not evidence of the system's usability. The scores were computed with `compute_sus.py` from `sus_illustrative.csv`.

Table F.2. Illustrative SUS response sets and computed scores (simulated, not survey data)

| Code | Role | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 | Q8 | Q9 | Q10 | SUS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SIM-01 | Instructor | 4 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 75.0 |
| SIM-02 | Instructor | 4 | 2 | 5 | 2 | 4 | 1 | 4 | 2 | 4 | 3 | 77.5 |
| SIM-03 | Instructor | 3 | 2 | 4 | 3 | 4 | 2 | 4 | 2 | 3 | 3 | 65.0 |
| SIM-04 | Student | 5 | 1 | 5 | 2 | 4 | 1 | 5 | 1 | 4 | 2 | 90.0 |
| SIM-05 | Student | 4 | 2 | 4 | 1 | 5 | 2 | 5 | 2 | 4 | 1 | 85.0 |
| SIM-06 | Student | 4 | 1 | 5 | 2 | 4 | 2 | 4 | 1 | 5 | 2 | 85.0 |
| SIM-07 | Student | 3 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 72.5 |
| SIM-08 | Student | 5 | 2 | 4 | 1 | 4 | 1 | 5 | 2 | 5 | 2 | 87.5 |
| SIM-09 | Student | 4 | 3 | 4 | 2 | 3 | 2 | 4 | 2 | 4 | 3 | 67.5 |
| SIM-10 | Student | 4 | 2 | 5 | 1 | 4 | 2 | 5 | 1 | 4 | 2 | 85.0 |

Table F.3. Mean response per SUS item (illustrative data)

| Item | Polarity | Mean response | Mean contribution (0–4) |
| --- | --- | --- | --- |
| Q1 | Positive | 4.00 | 3.00 |
| Q2 | Negative | 1.90 | 3.10 |
| Q3 | Positive | 4.40 | 3.40 |
| Q4 | Negative | 1.80 | 3.20 |
| Q5 | Positive | 4.00 | 3.00 |
| Q6 | Negative | 1.70 | 3.30 |
| Q7 | Positive | 4.40 | 3.40 |
| Q8 | Negative | 1.70 | 3.30 |
| Q9 | Positive | 4.10 | 3.10 |
| Q10 | Negative | 2.20 | 2.80 |

Worked example (SIM-01): odd items contribute (4 − 1) × 5 = 15 and even items (5 − 2) × 5 = 15; SUS = 2.5 × 30 = 75.0.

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

1. **Open the portal.** Go to `https://attendo-jade.vercel.app/student.html`, or tap *Join on the web* on the invitation link your instructor shared. Install it from the browser if you wish (G.1).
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

Screens for each step are shown in Figures 5.1 to 5.10 and Appendix A.

## Appendix H — Installation and Deployment Guide

No secret values appear in this guide. Detailed Firebase steps: `docs/defense-pack/01-firebase-deployment-checklist.md`.

**H.1 Prerequisites.** Node.js 22, Python 3.12, the Firebase CLI (`npm install -g firebase-tools`), a Vercel account, and access to the Firebase project. Flutter with the Android SDK is needed only for the optional Android app.

**H.2 Firebase project.** Enable Email/Password and Google sign-in. Create Firestore in Native mode. Register a Web app (and optionally an Android app, `com.attendo.student`). Generate an Admin SDK service-account key and store it **outside** the repository.

**H.3 Database rules and indexes.**

```powershell
firebase use attendo-9bae7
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

**H.5 Deploying to Vercel.** The repository deploys as one Vercel project (website + API). The production deployment was created through the Vercel website:

1. Push the repository to GitHub (https://github.com/Kakashimoto14/attendo, branch `main`).
2. In the Vercel dashboard choose *Add New → Project*, import the GitHub repository, and keep the detected settings (build command `npm run build`, output directory `dist`; `vercel.json` defines the `/api` function and rewrites).
3. Before the first deployment, add the environment variables in Table H.1 under *Settings → Environment Variables* for the Production environment.
4. Choose *Deploy*. Every later push to `main` redeploys automatically.

Table H.1. Vercel environment variables

| Variable | Value |
| --- | --- |
| `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID` | From the Firebase web app configuration |
| `VITE_API_BASE_URL` | `/api` |
| `VITE_PUBLIC_WEBSITE_URL` | `https://attendo-jade.vercel.app` |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Contents of the service-account key file (raw JSON or base64); never committed |
| `ATTENDO_CORS_ORIGINS` | `https://attendo-jade.vercel.app` |
| `ATTENDO_PUBLIC_WEBSITE_URL` | `https://attendo-jade.vercel.app` |
| `ATTENDO_ENVIRONMENT` | `production` |
| `ATTENDO_LOG_LEVEL` | `INFO` |
| `ATTENDO_NOTIFICATION_SCHEDULER_SECRET` | A long random value |

Finally, add the Vercel domain (`attendo-jade.vercel.app`) to Firebase Console → Authentication → Settings → Authorized domains. Verify `https://attendo-jade.vercel.app/api/health`, `/api/firebase-check`, `/api/docs` and `/student.html`. The Vercel CLI (`npx vercel --prod`) can be used instead of the website for the same deployment.

**H.6 Android app (optional).** In `student_mobile_app/`, run `flutterfire configure --project=attendo-9bae7 --platforms=android`, then `flutter build apk --release --dart-define=ATTENDO_API_BASE_URL=https://attendo-jade.vercel.app/api --dart-define=ATTENDO_INVITE_HOST=attendo-jade.vercel.app`. Signing settings in `android/key.properties` are not committed.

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

**Repository URL:** https://github.com/Kakashimoto14/attendo (public; branch `main`)

**Deployed system URL:** https://attendo-jade.vercel.app (instructor portal), https://attendo-jade.vercel.app/student.html (student portal), https://attendo-jade.vercel.app/api/docs (API documentation)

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
