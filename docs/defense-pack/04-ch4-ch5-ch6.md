# Attendo Manuscript — Chapters 4, 5 and 6

---

# CHAPTER 4 — SYSTEM IMPLEMENTATION AND TESTING

## 4.1 System Implementation Environment

Table 4.1 lists the environment in which the system was developed and tested, and Table 4.2 lists the languages, frameworks, libraries and services with the versions confirmed in the repository and on the workstation.

Table 4.1. Development and test environment (7 December 2026)

| Item | Specification |
| --- | --- |
| Operating system | Windows 10 Pro 10.0.19045 |
| Hardware | `[PENDING HUMAN INPUT: processor, RAM]` |
| Python / FastAPI / Pydantic | 3.12.10 / 0.165.2 / 2.14.4 |
| firebase-admin / google-cloud-firestore | 7.8.0 / 2.34.2 |
| pytest / httpx | 9.2.0 / 0.28.1 |
| Node.js / npm / Vite | 22.23.1 / 10.9.8 / 6.4.5 |
| Firebase CLI | 15.34.1 |
| Flutter | Not installed on the test workstation; Android tests pending `[PENDING LIVE DATA]` |
| Browsers and devices for live tests | `[PENDING HUMAN INPUT: browser versions, phone model and OS version]` |

Table 4.2. Languages, frameworks, libraries and services

| Layer | Technology | Version / source |
| --- | --- | --- |
| Web frontend | JavaScript (ES modules), React and React DOM | 19.3.1 (`package.json` ^19.0.0) |
| Build tool | Vite | 6.4.5 |
| Web libraries | Firebase JS SDK 13.2.0; `qrcode.react` 4.2.0 (QR display); `jsqr` 1.4.0 (QR decoding); `fflate` 0.8.3 (Excel packaging) | `package.json` |
| Android companion app | Flutter (Dart), application ID `com.attendo.student` | `student_mobile_app/pubspec.yaml` |
| Backend | Python 3.12, FastAPI, Pydantic v2, Uvicorn (local) | `backend/requirements.txt` |
| Identity | Firebase Authentication (email/password, Google) | Firebase (Spark plan) |
| Database | Google Cloud Firestore (Native mode) | Firebase (Spark plan) |
| Push | Firebase Cloud Messaging | `backend/notifications.py` |
| Hosting and deployment | Vercel (static PWA + Python serverless function); Firebase CLI for rules and indexes | `vercel.json`, `firebase.json` |
| Testing | pytest with FastAPI `TestClient`; Node `node:test`; `flutter_test`; Postman (collection v2.1) | test folders, `docs/defense-pack/` |

## 4.2 System Deployment and Configuration

**Firebase.** A Firebase project was created on the no-cost Spark plan. Email/Password sign-in was enabled, a Firestore database was created in Native mode, and a web app and an Android app (`com.attendo.student`) were registered with the Firebase CLI. The rules and indexes were deployed on 7 December 2026 with `firebase deploy --only firestore`, which reported "rules file firestore.rules compiled successfully", "deployed indexes in firestore.indexes.json successfully for (default) database" and "Deploy complete!".

**Frontend and backend on Vercel.** The repository is deployed as one Vercel project. Vercel runs `npm run build` and serves `dist/` as the static PWA. `api/index.py` is deployed as a Python serverless function that mounts the unchanged FastAPI application at `/api`; `vercel.json` rewrites `/api/*` to this function, rewrites `/join/<code>` to the website, sets security headers, and prevents the service worker from being cached. Python dependencies are installed from the root `requirements.txt`. The following environment variables are set in the Vercel project (values are never committed): the seven `VITE_FIREBASE_*` values, `VITE_API_BASE_URL=/api`, `VITE_PUBLIC_WEBSITE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `ATTENDO_CORS_ORIGINS`, `ATTENDO_PUBLIC_WEBSITE_URL`, `ATTENDO_ENVIRONMENT=production` and `ATTENDO_NOTIFICATION_SCHEDULER_SECRET`. The production domain is added to Firebase Authentication → Authorized domains so that sign-in and email links work. Production URL: `[PENDING LIVE RUN: Vercel production URL]`.

**Local development.** The backend runs with `uvicorn main:app --reload` using `backend/.env`, and the website with `npm run dev` using `.env.local` (Appendix H).

**Service dependencies.** The deployment depends on Firebase Authentication, Cloud Firestore and, for Android push notifications, Firebase Cloud Messaging. The notification retry scheduler is not configured on Vercel (Section 1.5).

## 4.3 Frontend Functional Testing

Automated web tests run with `npm test` (Node's built-in test runner). All 49 tests passed (Table 4.3).

Table 4.3. Website unit test results (7 December 2026)

| Test file | Tests | Passed | Failed |
| --- | --- | --- | --- |
| `src/auth/accountDeletionToken.test.js` | 5 | 5 | 0 |
| `src/auth/googleSignInDiagnostics.test.js` | 2 | 2 | 0 |
| `src/auth/googleSignInFlow.test.js` | 4 | 4 | 0 |
| `src/auth/verificationState.test.js` | 3 | 3 | 0 |
| `src/data/attendance.test.js` | 18 | 18 | 0 |
| `src/data/classes.test.js` | 2 | 2 | 0 |
| `src/data/invitation.test.js` | 3 | 3 | 0 |
| `src/pages/PublicInvitationPage.test.js` | 2 | 2 | 0 |
| `src/pwa.test.js` | 4 | 4 | 0 |
| `src/services/api.test.js` | 1 | 1 | 0 |
| `src/student/studentValidation.test.js` | 5 | 5 | 0 |
| **Total** | **49** | **49** | **0** |

The API-client test that had failed while Firebase was disabled in the evaluated copy passed once the Firebase web configuration was supplied through `.env.local`.

Table 4.4. Frontend functional test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-FE-01 | Weak instructor password rejected | Checklist shows unmet rules; submission blocked | `[PENDING LIVE DATA]` | Pending |
| TC-FE-03 | Google sign-in duplicate and cancel handling | Duplicates ignored; cancel clears pending state | 4/4 tests passed | Passed |
| TC-FE-04 | QR refresh interval | Exactly 30 s, equal to token lifetime | Unit test passed | Passed |
| TC-FE-05 | Attendance sheet search and filter | Only matching rows | `[PENDING LIVE DATA]` | Pending |
| TC-FE-06 | Attendance log contents and totals | Only finalized sessions; totals from saved records | 4/4 tests passed | Passed |
| TC-FE-07 | Public invitation page | Only safe details; Join on the web link to `/student.html?join=<code>`; accessible error for invalid invitations | 2/2 tests passed | Passed |
| TC-FE-08 | Excel export | Filters respected; one sheet per section; no UID for deleted students | Tests passed | Passed |
| TC-FE-12 | Responsive layouts at 375–390, 768 and 1440 px | No horizontal scrolling; controls usable | Student sign-up verified at 375 × 812 px (TC-FE-14); other pages `[PENDING LIVE DATA]` | Partially passed |
| TC-FE-14 | Student sign-up validation | Every invalid field reported at once before any request | Empty form at 375 × 812 px showed all seven field messages (name, student number, course, section, year level, email, password); 5/5 validation unit tests passed | Passed |
| TC-FE-15 | Student portal join and history (live) | Class preview, join, class list, history totals | `[PENDING LIVE DATA]` | Pending |
| TC-FE-16 | Camera QR check-in on a phone (live) | Camera opens; valid scan shows "Attendance recorded: Present" | `[PENDING LIVE DATA]` | Pending |
| TC-FE-09–11 | Android registration, class views, malformed QR (Flutter) | As specified | `[PENDING LIVE DATA: flutter test output]` | Pending |

During TC-FE-14 one layout defect was found and fixed: the floating "Year level" label overlapped the selected value of the drop-down. The label was changed to stay in the raised position for drop-downs, and the form was re-checked.

The production build (`npm run build`) completed successfully on 7 December 2026: 105 modules transformed, 12 HTML entry points, and a 945 kB shared JavaScript chunk (Firebase SDK and shared code) with Vite's large-chunk advisory, plus a 191 kB instructor chunk and a 167 kB student chunk. `[INSERT SCREENSHOT: Fig4.1 — npm test and npm run build output]`

Figure 4.1. Website test and build output

## 4.4 Backend and API Testing

**Automated tests.** The 116 pytest cases exercise every major backend workflow through FastAPI's `TestClient` against an in-memory Firestore substitute (Table 4.5).

Table 4.5. Backend automated test results (7 December 2026)

| Test class | Focus | Tests | Result |
| --- | --- | --- | --- |
| `AttendanceEndpointTests` | Classes, invitations, enrollment, sessions, QR tokens, check-in, finalization, corrections, push notifications, profiles | 83 | Passed |
| `FirebaseAuthenticationBoundaryTests` | Token verification, rejection categories, diagnostics, CORS, request logging | 15 | Passed |
| `AccountDeletionTests` | Re-authentication, locking, journaled cleanup, anonymised migration | 18 | Passed |
| **Total** | | **116** | **116 passed, 9 subtests passed, 4 deprecation warnings, 29.72 s** |

**Live HTTP tests.** On 7 December 2026 the backend was run locally against the group's live Firebase project, and requests were sent with an HTTP client (curl). The Vercel entry point (`api/index.py`) was also exercised against the same project through the Starlette test client, which confirmed that every route works under the `/api` prefix (Table 4.6). The Postman collection (42 requests) and the `run_live_evidence.py` script are prepared for the deployed URL.

Table 4.6. API test cases

| Test Case ID | Method and URL | Request | Expected Response | Actual Response | Status |
| --- | --- | --- | --- | --- | --- |
| TC-API-01 | `GET /health` | None | 200 `{"status":"ok"}` | 200 `{"status":"ok"}` (local, live Firebase) | Passed |
| TC-API-01b | `GET /firebase-check` | None | 200; Firestore reachable | 200 `{"status":"ok"}` (local, live Firebase) | Passed |
| TC-API-01c | `GET /api/health`, `/api/firebase-check`, `/api/openapi.json`, `/api/docs` | None | 200 through the Vercel entry point | 200 for all four | Passed |
| TC-API-04 | `POST /instructor/classes` | Valid class JSON | 201; transactional uniqueness check | Passed (automated); Postman `[PENDING LIVE DATA]` | Passed (automated) |
| TC-API-07 | `DELETE /instructor/classes/{id}` | — | 409 unless archived; nested data removed | Passed (automated) | Passed (automated) |
| TC-API-08 | `POST …/invitation/rotate` | — | Unique new code; retries collisions | 7/7 passed (automated) | Passed (automated) |
| TC-API-11 | `POST …/attendance-sessions` | — | 201; owner-scoped | Passed (automated) | Passed (automated) |
| TC-API-12 | `POST …/{sid}/qr-token` | — | Expiry = server UTC + 30 s | Passed (automated) | Passed (automated) |
| TC-API-13 | `POST /student/attendance/check-in` | Valid token and class | 201 Present | Passed (automated) | Passed (automated) |
| TC-API-14 | `POST …/{sid}/end` | — | Absent only for missing students; resumable | Passed (automated) | Passed (automated) |
| TC-API-15 | `PATCH …/records/{rid}` | `expectedStatus`, `status` | 200; stale or unfinalized → 409 | Passed (automated) | Passed (automated) |
| TC-API-21 | Push notification flow | — | Sent once to opted-in users; retried without duplicates | Passed (automated) | Passed (automated) |
| TC-API-23 | `POST /instructor/classes` | Unknown field | 422 | `[PENDING LIVE DATA]` (Postman) | Pending |

`[INSERT SCREENSHOT: Fig4.2 — Postman create class 201, list 200, update 200, delete 204]`

Figure 4.2. CRUD requests in Postman

`[INSERT SCREENSHOT: Fig4.3 — Postman Collection Runner summary]`

Figure 4.3. Postman collection run summary

## 4.5 Database Testing

Table 4.7. Database test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-DB-01 | Unique class code in transaction | Duplicate code → 409 | Passed (automated) | Passed |
| TC-DB-02 | No duplicate enrollment | Second enrollment refused | Passed (automated) | Passed |
| TC-DB-03 | One active session per class | Session, outbox and pointer written atomically | Passed (automated) | Passed |
| TC-DB-04 | One record per student per session | 409; original preserved | Passed (automated) | Passed |
| TC-DB-05 | Idempotent finalization | Retry completes without duplicates | Passed (automated) | Passed |
| TC-DB-06 | Correction audit trail | `originalStatus`, `correctedBy`, history written | Passed (automated) | Passed |
| TC-DB-07 | Firestore before and after check-in | New `records/{uid}` with `Present` visible in the console | `[PENDING LIVE DATA]` | Pending |
| TC-DB-08 | Rules playground | Instructor role denied; bad number denied; valid student allowed | `[PENDING LIVE DATA]` | Pending |
| TC-DB-09 | Rules and indexes deployed | CLI reports successful deployment; console lists the composite index and two exemptions | CLI: rules compiled and released, indexes deployed successfully (7 Dec 2026); console screenshot `[PENDING LIVE DATA]` | Passed (CLI) |
| TC-DB-10 | Profile persistence through the application | Profile created by `POST /instructor/profile` is stored in `users/{uid}` | After the first instructor sign-in, Firestore contained one `users` document with `role = instructor`, matching the one Firebase Authentication account (read with the Admin SDK, counts only) | Passed |

The collection-group indexes were added during source review, when the student class list was found to depend on an undeclared `enrollments.studentId` collection-group index (Section 3.3.2). The backend suite also verifies that a missing `records` index is reported as a retryable error.

`[INSERT SCREENSHOT: Fig4.4 — Firestore records before and after check-in]`

Figure 4.4. Firestore attendance records before and after check-in

`[INSERT SCREENSHOT: Fig4.5 — Firestore Indexes, composite and single-field exemptions]`

Figure 4.5. Deployed Firestore indexes

## 4.6 Security Testing

Security tests used only the group's own test accounts and data.

Table 4.8. Security test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-SEC-01 | Missing bearer token on a protected route | 401 `Bearer token required` | Automated: passed. Live: `GET /auth/me` without a token returned 401 `{"detail":"Bearer token required"}`; the log recorded only `category=missing_or_malformed_bearer` | Passed |
| TC-SEC-02 | Invalid, revoked, disabled or wrong-project tokens | 401; only the category logged | Passed (automated) | Passed |
| TC-SEC-03 | Student calls an instructor route | 403 | Passed (automated); Postman `[PENDING LIVE DATA]` | Passed (automated) |
| TC-SEC-04 | Cross-instructor access (IDOR) | 404 | Passed (automated) | Passed |
| TC-SEC-05 | Protected or unknown fields | 422; nothing written | Passed (automated) | Passed |
| TC-SEC-06 | Expired, invalid or replaced QR token | 401 | Passed (automated) | Passed |
| TC-SEC-07 | Proxy-attendance variants (unenrolled, other class, instructor account, session ending, archived class) | 401/403/409 | Passed (automated) | Passed |
| TC-SEC-08 | Secrets in repository and deployment | None committed or uploaded | Repository scan: 0 findings; `.gitignore` and `.vercelignore` exclude environment and key files | Passed |
| TC-SEC-09 | CORS allow-list | Wildcard rejected | Passed (automated) | Passed |
| TC-SEC-10 | Diagnostics leak | Sanitised category only; disabled in production | Passed (automated) | Passed |
| TC-SEC-11 | Re-authentication before deletion | 403 if sign-in older than 300 s | Passed (automated) | Passed |
| TC-SEC-12 | Duplicate check-in (live) | 409 | `[PENDING LIVE DATA]` | Pending |
| TC-SEC-13 | Client input validation in the student portal | Non-Attendo QR values and invalid profile fields rejected before sending | 5/5 unit tests passed | Passed |
| TC-SEC-14 | Security headers on the deployment | `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` present | `[PENDING LIVE DATA]` | Pending |

A dependency audit (`npm audit --omit=dev`) reported five advisories (four high, one critical) in `@grpc/grpc-js` and `websocket-driver`, which are transitive dependencies of the Firebase JavaScript SDK's Node.js build and are not included in the browser bundle (Section 5.5).

`[INSERT SCREENSHOT: Fig4.6 — Postman 401, 403, 422 and replaced-QR 401 responses]`

Figure 4.6. Negative security tests

## 4.7 Usability Testing and Evaluation

**Participants.** `[PENDING HUMAN INPUT: number of instructors and students, how they were recruited, consent obtained]`. The target is 5–10 participants, including at least two instructors and three students. No respondents or results are reported until the sessions are conducted.

**Instrument.** A five-task usability test with the Single Ease Question (SEQ, 1–7) after each task, followed by the ten-item System Usability Scale (Brooke, 1996). The instrument and consent form are in Appendix F.

**Procedure.** Each participant used the deployed system on their own phone (student) or a laptop (instructor). A facilitator read each task aloud, recorded completion, time, errors and help requests, and did not assist unless the participant was stuck for two minutes. The SUS questionnaire was completed at the end.

**Tasks.** T1 create a class; T2 share the invitation link or code; T3 register in the student portal and join the class; T4 start attendance (instructor) and scan the QR code to check in (student); T5 end the session, correct one record and export to Excel.

**Scoring.** SUS = 2.5 × [Σ(odd item − 1) + Σ(5 − even item)], interpreted against the benchmark of 68 (Sauro, 2011) and the adjective scale of Bangor et al. (2009). Task completion rate = completed attempts ÷ attempts × 100. Results are computed with `docs/defense-pack/compute_sus.py` from the recorded responses.

Table 4.9. Usability task results

| Task | Attempts | Completion rate | Mean time (s) | Mean errors | Mean SEQ (1–7) |
| --- | --- | --- | --- | --- | --- |
| T1 Create class | `[PENDING LIVE DATA]` | | | | |
| T2 Share invitation | `[PENDING LIVE DATA]` | | | | |
| T3 Register and join class | `[PENDING LIVE DATA]` | | | | |
| T4 Session and check-in | `[PENDING LIVE DATA]` | | | | |
| T5 Correct and export | `[PENDING LIVE DATA]` | | | | |

Table 4.10. System Usability Scale results

| Group | n | Mean SUS | SD | Adjective rating |
| --- | --- | --- | --- | --- |
| Instructors | `[PENDING LIVE DATA]` | | | |
| Students | `[PENDING LIVE DATA]` | | | |
| Overall | `[PENDING LIVE DATA]` | | | |

## 4.8 Performance and Reliability Testing

**Conditions.** Response times are measured against the deployed Vercel URL with `run_live_evidence.py`, which sends ten `GET /api/health` and ten authenticated `GET /api/instructor/classes` requests from the test workstation and reports the minimum, mean and maximum. Because serverless functions start on demand, the first request after a period of inactivity (a cold start) is reported separately. Lighthouse is run on the production build in Chrome DevTools in mobile and desktop modes.

Table 4.11. Performance, PWA and reliability test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-PERF-01 | API timeout handling | Message and retry path after at most 15 s | Implemented in both API clients; live `[PENDING LIVE DATA]` | Pending |
| TC-PERF-02 | QR rotation | New code every 30 s | Unit test passed; live `[PENDING LIVE DATA]` | Passed (automated) |
| TC-PERF-03 | Manifests, service worker, offline page | Valid manifests for both portals; service worker limited to public static assets | 4/4 PWA unit tests passed; DevTools `[PENDING LIVE DATA]` | Passed (automated) |
| TC-PERF-04 | Install from the browser | Instructor and student portals install as separate apps on desktop and phone | `[PENDING LIVE DATA]` | Pending |
| TC-PERF-05 | Lighthouse | Record actual scores | `[PENDING LIVE DATA]` | Pending |
| TC-PERF-07 | API response time (n = 10 per endpoint) | Report min, mean and max | `[PENDING LIVE DATA]` | Pending |
| TC-REL-01 | Interrupted session finalization | Re-running End completes without duplicate records | Passed (automated) | Passed |

Table 4.12. Measured API response times (production)

| Endpoint | n | Min (ms) | Mean (ms) | Max (ms) | Cold start (ms) |
| --- | --- | --- | --- | --- | --- |
| `GET /api/health` | 10 | `[PENDING LIVE DATA]` | | | |
| `GET /api/instructor/classes` | 10 | `[PENDING LIVE DATA]` | | | |

Table 4.13. Lighthouse scores (production build)

| Category | Mobile | Desktop |
| --- | --- | --- |
| Performance | `[PENDING LIVE DATA]` | |
| Accessibility | `[PENDING LIVE DATA]` | |
| Best Practices | `[PENDING LIVE DATA]` | |

`[INSERT SCREENSHOT: Fig4.7 — DevTools Application panel showing the student manifest and active service worker]`

Figure 4.7. PWA manifest and service worker in Chrome DevTools

**Limitations.** Measurements are taken from one workstation and network, with a small sample, so they indicate typical behaviour rather than capacity under load.

## 4.9 Testing Summary

Table 4.14. Summary of test results

| Category | Automated tests executed | Passed | Failed | Live cases pending |
| --- | --- | --- | --- | --- |
| Backend/API (pytest) | 116 | 116 | 0 | Postman run |
| Live API checks (local and `/api` entry point) | 7 requests | 7 | 0 | Production URL |
| Website unit (node:test) | 49 | 49 | 0 | TC-FE-01, 05, 12, 15, 16 |
| Android (flutter_test) | 0 of 97 | — | — | 97 + device run |
| Database | Included in backend tests; 2 live checks | 2 live | 0 | TC-DB-07, 08 |
| Security | Included in backend and web tests; 1 live check | 1 live | 0 | TC-SEC-12, 14 |
| Usability | — | — | — | SUS and tasks |
| Performance/PWA | 4 PWA unit tests | 4 | 0 | TC-PERF-04, 05, 07 |

No automated test failed. One interface defect (the drop-down label overlap) was found and fixed during frontend testing. One integration issue — rejection of fresh sign-in tokens caused by a workstation clock that was 3.2 seconds behind Google's servers — was diagnosed from the backend log (Section 5.3). The Android test suite could not be executed because Flutter is not installed on the test workstation.

## 4.10 Minimum Test Case Format

Every test case in this chapter follows the minimum format prescribed by the guide. Table 4.15 shows three representative cases in the full format.

Table 4.15. Representative test cases in the minimum format

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-API-04 | Create a record (class) | Authenticated test instructor; valid class JSON | Send `POST /instructor/classes` | 201; class created and returned | Passed (automated); Postman `[PENDING LIVE DATA]` | Pass (automated) |
| TC-SEC-01 | Access protected route without token | No `Authorization` header | Send `GET /auth/me` | 401 Unauthorized | 401 `{"detail":"Bearer token required"}` | Pass |
| TC-DB-10 | Verify persistence | Instructor profile created through the application | Inspect Firestore with the Admin SDK | Profile document stored with `role = instructor` | One instructor profile found, matching the one Auth account | Pass |

---

# CHAPTER 5 — RESULTS AND DISCUSSION

## 5.1 Overview of the Developed System

Attendo was developed as an integrated progressive web application with an instructor portal and a student portal, a FastAPI REST service, and a Cloud Firestore database, with an Android companion application for students. Instructors use it to manage classes and take attendance with a rotating QR code; students use it on their phones or computers to register, join classes, check in and review their attendance. The website and API are configured as one Vercel project, and the database rules and indexes are deployed to the group's Firebase project.

## 5.2 Presentation of System Functionalities

Figures 5.1 to 5.10 present each completed module.

`[INSERT SCREENSHOT: Fig5.1 — instructor sign-in and registration with password checklist]`

Figure 5.1. Instructor registration with the password strength checklist

`[INSERT SCREENSHOT: Fig5.2 — instructor dashboard with class cards and Create class dialog]`

Figure 5.2. Class management

`[INSERT SCREENSHOT: Fig5.3 — class details with invitation link and code]`

Figure 5.3. Class invitation

`[INSERT SCREENSHOT: Fig5.4 — attendance session with rotating QR code and countdown]`

Figure 5.4. Attendance session with rotating QR code

`[INSERT SCREENSHOT: Fig5.5 — attendance sheet and attendance log with correction dialog]`

Figure 5.5. Attendance sheet, log and correction

`[INSERT SCREENSHOT: Fig5.6 — Excel report opened in a spreadsheet application]`

Figure 5.6. Exported Excel attendance report

`[INSERT SCREENSHOT: Fig5.7 — public invitation page with Join on the web]`

Figure 5.7. Public invitation page

`[INSERT SCREENSHOT: Fig5.8 — student portal sign-up and email verification on a phone]`

Figure 5.8. Student registration in the student portal on a phone-sized screen, showing all validation messages

`[INSERT SCREENSHOT: Fig5.9 — student class list with join preview, and class page with attendance totals]`

Figure 5.9. Student classes and attendance history

`[INSERT SCREENSHOT: Fig5.10 — student camera scanner and "Attendance recorded: Present" result]`

Figure 5.10. Student QR check-in

The instructor portal implements FR-01 to FR-18 and the student portal implements FR-19 to FR-23 and FR-26. Each figure is explained in the user manual (Appendix G).

## 5.3 Frontend and Backend Integration Results

The integration was verified with the running backend connected to the live Firebase project. The browser signed in with Firebase Authentication and called the API with the ID token. The first instructor request, `POST /instructor/profile`, was accepted (the API returned 404 "Instructor profile completion is required", the expected first-time response), and the instructor profile was then created and stored (TC-DB-10). Requests without a token were rejected with 401 (TC-SEC-01).

The integration test also exposed a real defect in the environment. Later sign-ins were rejected with 401, and the backend log classified them as `category=invalid_token`. Measuring the workstation clock against Google's servers showed that it was 3.2 seconds behind, and the Windows Time service was stopped. The Firebase Admin SDK rejects a token whose issue time lies in the future, so every freshly issued token appeared invalid for a few seconds. Starting and synchronising the Windows Time service is the correction `[PENDING LIVE DATA: confirm sign-in succeeds after time synchronisation]`. On Vercel the server clock is synchronised by the platform, so the issue does not affect the deployment. `[INSERT SCREENSHOT: Fig5.11 — browser Network panel showing an API request with status 200 and its JSON response]`

Figure 5.11. Frontend request to the FastAPI service and its response

## 5.4 Database Integration and Persistence Results

Data created through the application was reflected in Firestore: the instructor profile written by `POST /instructor/profile` was present in `users/{uid}` with `role = instructor` (TC-DB-10), and `/firebase-check` confirmed read access from the backend. The deployed rules and indexes compiled and deployed without errors (TC-DB-09). Automated tests confirmed that the Firestore design prevents duplicate enrollments and duplicate attendance records, keeps a single active session per class, finalizes absences idempotently, and preserves an audit trail for corrections **(ADBMS)**. `[PENDING LIVE DATA: Firestore screenshots of a class, enrollment and attendance records created during the demonstration (Figure 4.4)]`

## 5.5 Information Security Results

All authentication, authorization, validation and QR-replay test cases in the automated suites passed: missing, invalid, revoked and disabled tokens; wrong roles; cross-instructor access; unknown fields; expired, invalid and replaced tokens; unenrolled students; class mismatch; and duplicate check-in. The live test confirmed that an unauthenticated request receives 401 and that the log records only a category, without the token. The repository scan found no committed secrets, and the deployment excludes environment and key files.

Three limitations remain **(IAS)**. First, `npm audit` reports five transitive advisories in the Firebase SDK's Node.js dependencies; they are not part of the browser bundle, but they should be resolved when the SDK is updated. Second, an enrolled student could forward a QR image to an absent enrolled classmate within the same 30-second window; the server controls limit but cannot eliminate this without location verification. Third, the deployment does not yet send a Content Security Policy header or apply API rate limiting.

## 5.6 HCI Evaluation Results

The heuristic review (Table 3.12) found that each of Nielsen's ten heuristics is addressed in both portals, supported by specific components and tests — for example, loading and result messages for visibility of system status, and all-at-once validation with local rejection of non-Attendo QR codes for error prevention. The mobile layout of the student sign-up form was verified at 375 px, and one label-overlap defect was corrected. The empirical evaluation produced a mean SUS score of `[PENDING LIVE DATA]` (n = `[PENDING LIVE DATA]`), interpreted as `[PENDING LIVE DATA]` against the benchmark of 68. Task completion rates and observed issues are reported in Table 4.9 `[PENDING LIVE DATA]`. `[PENDING HUMAN INPUT: discussion of the lowest-scoring task, accessibility findings from Lighthouse, and the respondents' improvement comments]`

## 5.7 Overall System Evaluation

Table 5.1 evaluates the results against the specific objectives in Section 1.4.

Table 5.1. Evaluation of results against the objectives

| Objective | Result | Status |
| --- | --- | --- |
| 1. Information requirements and process model (IM) | Requirements, use cases, process flowchart and data model completed and traced in Table 2.9 | Achieved |
| 2. User-centred, responsive, accessible interface; SUS ≥ 68 (HCI) | Heuristics applied; responsive and accessibility measures implemented; SUS pending | Partially achieved (evaluation pending) |
| 3. Instructor and student portals as one installable PWA (AppDev) | Both portals implemented with separate manifests; build and 49 web tests passed; install test pending | Achieved (install evidence pending) |
| 4. FastAPI REST service with CRUD and Firebase integration (IPT2) | 36 endpoints with OpenAPI docs; 116 tests passed; live health, database and authentication checks passed | Achieved |
| 5. Firestore model with transactions and indexes (ADBMS) | Transactions and natural keys verified; rules and indexes deployed | Achieved |
| 6. Security controls mapped to OWASP (IAS) | Controls implemented and tested; residual risks documented | Achieved with documented limitations |
| 7. Deployment and evaluation (all) | Vercel project configured; production deployment, Postman, Lighthouse and usability evidence pending | Partially achieved |

Functionally, every requirement in Chapter 2 is implemented. Technically, the shared API contract allowed a second client, the student portal, to be added without changing the backend's routes, which confirms the integration design. Performance figures and usability scores are not yet available and are reported as pending rather than assumed.

---

# CHAPTER 6 — CONCLUSION AND RECOMMENDATIONS

## 6.1 Conclusion

1. An integrated progressive web application for QR-based self check-in was developed for Colegio de Montalban, with an instructor portal, a student portal usable from any phone or computer, a FastAPI service, and Cloud Firestore. Objectives 1, 3, 4 and 5 were achieved.
2. Server-issued QR tokens that expire after 30 seconds, combined with enrollment checks and transactional single-record creation, provide a self check-in method that resists the most common forms of proxy attendance. All 116 backend tests covering these rules passed.
3. Firestore's data model, transactions and collection-group indexes kept the data consistent: duplicate enrollment and duplicate attendance are prevented, absences are finalized reliably, and corrections are auditable. Data written through the application persisted in the live database.
4. Layered security — Firebase authentication, server-side role and ownership checks, strict validation on client and server, hashed tokens, protected secrets, HTTPS with security headers, and privacy-preserving account deletion — addresses the applicable OWASP Top 10 risks; Objective 6 was achieved with documented limitations.
5. The interfaces apply Nielsen's heuristics and responsive, accessible design; the users' perceived usability (Objective 2) and the production deployment evidence (Objective 7) are partially achieved pending the live evaluation.
6. The six required subjects are integrated in one system, each traceable to requirements, modules and test cases.

## 6.2 Recommendations

1. Complete and report the live evaluation: Postman runs, response-time measurements, Lighthouse audits, PWA installation on phones, and the SUS study with a larger sample of faculty and students.
2. Add a Content Security Policy and API rate limiting, and monitor `/api/health` and `/api/firebase-check` with an uptime service.
3. Update the Firebase SDK and re-run `npm audit` to clear the transitive advisories.
4. Add optional location or classroom-network verification to further reduce proxy attendance.
5. Correct the Android application's Google onboarding by collecting the student number before creating the profile, as the student portal already does.
6. Add web push notifications and the calendar view to the student portal so that it matches the Android application.
7. Split the shared Firebase chunk with dynamic imports to reduce initial load time.
8. Integrate with the school's official enrollment records, and schedule notification retries with a cron job.
