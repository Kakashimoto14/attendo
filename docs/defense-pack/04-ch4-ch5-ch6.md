# Attendo Manuscript — Chapters 4, 5 and 6

---

# CHAPTER 4 — SYSTEM IMPLEMENTATION AND TESTING

## 4.1 System Implementation Environment

Table 4.1 lists the environment in which the system was developed and tested, and Table 4.2 lists the languages, frameworks, libraries and services with the versions confirmed in the repository and on the workstation.

Table 4.1. Development and test environment (8 December 2026)

| Item | Specification |
| --- | --- |
| Operating system | Windows 10 Pro 10.0.19045 |
| Hardware | Intel Core i3-6006U processor at 2.00 GHz, 8 GB RAM (7.9 GB usable) |
| Python / FastAPI / Pydantic | 3.12.10 / 0.165.2 / 2.14.4 |
| firebase-admin / google-cloud-firestore | 7.8.0 / 2.34.2 |
| pytest / httpx | 9.2.0 / 0.28.1 |
| Node.js / npm / Vite | 22.23.1 / 10.9.8 / 6.4.5 |
| Firebase CLI | 15.34.1 |
| API test tools | Postman collection v2.1 run with Newman (Postman's command-line collection runner); `run_live_evidence.py` (Python) |
| Browser for live tests | Google Chrome 158 (desktop, and headless mode driven through the Chrome DevTools Protocol); phone-sized screens tested with Chrome device emulation at 390 × 844 px |
| Audit tool | Lighthouse 12.8.2 |
| Flutter | Not installed on the test workstation; the Android tests were not executed (Section 1.5) |
| Production deployment | Vercel, https://attendo-jade.vercel.app; Firebase project on the Spark (no-cost) plan |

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
| Hosting and deployment | Vercel (static PWA + Python serverless function) connected to the GitHub repository; Firebase CLI for rules and indexes | `vercel.json`, `firebase.json` |
| Testing | pytest with FastAPI `TestClient`; Node `node:test`; `flutter_test`; Postman/Newman; Lighthouse | test folders, `docs/defense-pack/` |

## 4.2 System Deployment and Configuration

**Firebase.** A Firebase project was created on the no-cost Spark plan. Email/Password and Google sign-in were enabled, a Firestore database was created in Native mode, and a web app and an Android app (`com.attendo.student`) were registered with the Firebase CLI. The rules and indexes were deployed on 7 December 2026 with `firebase deploy --only firestore`, which reported "rules file firestore.rules compiled successfully", "deployed indexes in firestore.indexes.json successfully for (default) database" and "Deploy complete!".

**Frontend and backend on Vercel.** The source code is published in the GitHub repository https://github.com/Kakashimoto14/attendo (branch `main`), which is imported into one Vercel project; every push to `main` triggers a new production deployment. Vercel runs `npm run build` and serves `dist/` as the static PWA. `api/index.py` is deployed as a Python serverless function that mounts the unchanged FastAPI application at `/api`; `vercel.json` rewrites `/api/*` to this function, rewrites `/join/<code>` to the website, sets security headers, and prevents the service worker from being cached. Python dependencies are installed from the root `requirements.txt`. The following environment variables are set in the Vercel project (values are never committed): the seven `VITE_FIREBASE_*` values, `VITE_API_BASE_URL=/api`, `VITE_PUBLIC_WEBSITE_URL`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `ATTENDO_CORS_ORIGINS`, `ATTENDO_PUBLIC_WEBSITE_URL`, `ATTENDO_ENVIRONMENT=production`, `ATTENDO_LOG_LEVEL` and `ATTENDO_NOTIFICATION_SCHEDULER_SECRET`. The production domain `attendo-jade.vercel.app` was added to Firebase Authentication → Authorized domains so that sign-in and email links work. The production system is available at **https://attendo-jade.vercel.app** (instructor portal), **https://attendo-jade.vercel.app/student.html** (student portal) and **https://attendo-jade.vercel.app/api/docs** (API documentation).

**Test data.** All tests used two dummy accounts created for the purpose — `instructor.demo@cdm.edu.ph` (Demo Instructor) and `student.demo@cdm.edu.ph` (Juan Dela Cruz, student number 24-00001) — and demonstration classes. No real student data was used. For automated browser tests the accounts were signed in with one-time Firebase custom tokens issued by the Admin SDK, so that no password was typed or stored by the test scripts.

**Local development.** The backend runs with `uvicorn main:app --reload` using `backend/.env`, and the website with `npm run dev` using `.env.local` (Appendix H). Signed-in interface screenshots in Chapter 5 were captured from the local development build connected to the production API and database (`VITE_API_BASE_URL=https://attendo-jade.vercel.app/api`); signed-out pages, API tests and audits were run directly against the production URL.

**Service dependencies.** The deployment depends on Firebase Authentication, Cloud Firestore and, for Android push notifications, Firebase Cloud Messaging. The notification retry scheduler is not configured on Vercel (Section 1.5).

## 4.3 Frontend Functional Testing

Automated web tests run with `npm test` (Node's built-in test runner). All 49 tests passed (Table 4.3, Figure 4.1).

Table 4.3. Website unit test results (8 December 2026)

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

The user-facing workflows were then exercised in Chrome against the production API and database (Table 4.4).

Table 4.4. Frontend functional test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-FE-01 | Weak instructor password rejected | Strength meter and requirements shown; any password that fails the policy is blocked | An eight-character password was rated *Weak* (Figure 5.1); a nine-character common password rated *Fair* was refused on *Create account* with "Meet the listed requirements and avoid common passwords…" and no sign-up request reached Firebase (Figure A.15) | Passed |
| TC-FE-03 | Google sign-in duplicate and cancel handling | Duplicates ignored; cancel clears pending state | 4/4 tests passed | Passed |
| TC-FE-04 | QR display and refresh interval | QR shown with countdown; refresh exactly 30 s, equal to token lifetime | Unit test passed; live session showed the QR code with its countdown (Figure 5.4) | Passed |
| TC-FE-05 | Attendance sheet search and filter | Only matching rows | Search "dela cruz" returned the matching student; filter *Present* kept the row; filter *Absent* and search "zzz" returned no rows (Figure A.6) | Passed |
| TC-FE-06 | Attendance log contents and totals | Only finalized sessions; totals from saved records | 4/4 tests passed; live log listed the three finalized sessions with their totals (Figure A.5) | Passed |
| TC-FE-07 | Public invitation page | Only safe details; *Join on the web* link; accessible error for invalid invitations | 2/2 tests passed; on production the valid code showed class name, section and instructor only (Figure 5.7) and an invalid code showed the error state (Figure A.10) | Passed |
| TC-FE-08 | Excel export | Filters respected; one sheet per section; no UID for deleted students | Tests passed; the downloaded workbook contained one worksheet, *BSIT 3-A*, with the student's three session statuses and totals (Figure 5.6) | Passed |
| TC-FE-12 | Responsive layouts at 390, 768 and 1440 px | No horizontal scrolling; controls usable | Instructor dashboard at 390, 768 and 1440 px and student portal at 390 and 1440 px rendered without horizontal scrolling (Figures 3.6, 3.7) | Passed |
| TC-FE-14 | Student sign-up validation | Every invalid field reported at once before any request | Empty form at phone width showed all seven field messages; 5/5 validation unit tests passed (Figure 5.8) | Passed |
| TC-FE-15 | Student portal join and history | Class list, class page and history totals | Enrollment by code returned 201 (Postman); the portal listed the student's three classes and the class page showed Present/Absent totals, rate and per-session history (Figures 5.9, A.13) | Passed |
| TC-FE-16 | Camera QR check-in | Camera opens; valid scan shows "Attendance recorded: Present" | With Chrome's simulated camera feeding the instructor's live QR code, the portal decoded the code and showed "Attendance recorded: Present at Dec 8, 2026, 5:12 PM" (Figure 5.10); a physical phone camera was not tested | Passed (simulated camera) |
| TC-FE-09–11 | Android registration, class views, malformed QR (Flutter) | As specified | Not executed: Flutter is not installed on the test workstation | Not executed |

Two interface defects were found and fixed during frontend testing. The floating "Year level" label overlapped the selected value of the drop-down in the student sign-up form; the label was changed to stay raised for drop-downs. The student class list displayed "Room Room 204" because the word *Room* was prefixed to a room name that already contained it; the prefix was removed (commit `96a84ad`) and the page was re-checked.

The production build (`npm run build`) completed successfully: 105 modules transformed, 12 HTML entry points, and a 945 kB shared JavaScript chunk (Firebase SDK and shared code) with Vite's large-chunk advisory, plus a 191 kB instructor chunk and a 167 kB student chunk (Figure 4.1).

Figure 4.1. Website test (`npm test`) and production build (`npm run build`) output

## 4.4 Backend and API Testing

**Automated tests.** The 116 pytest cases exercise every major backend workflow through FastAPI's `TestClient` against an in-memory Firestore substitute (Table 4.5, Figure E.1).

Table 4.5. Backend automated test results (8 December 2026)

| Test class | Focus | Tests | Result |
| --- | --- | --- | --- |
| `AttendanceEndpointTests` | Classes, invitations, enrollment, sessions, QR tokens, check-in, finalization, corrections, push notifications, profiles | 83 | Passed |
| `FirebaseAuthenticationBoundaryTests` | Token verification, rejection categories, diagnostics, CORS, request logging | 15 | Passed |
| `AccountDeletionTests` | Re-authentication, locking, journaled cleanup, anonymised migration | 18 | Passed |
| **Total** | | **116** | **116 passed, 9 subtests passed, 4 deprecation warnings, 6.94 s** |

**Live API tests on production.** On 8 December 2026 the Postman collection `Attendo_Defense_QA.postman_collection.json` was run with Newman against `https://attendo-jade.vercel.app/api` using the two dummy accounts. All 42 requests returned their expected status codes and all 57 assertions passed, in a total run time of 1 minute 38.5 seconds (Figures 4.2, 4.3 and 4.6). The same workflow was repeated independently with `run_live_evidence.py`, which recorded 26 of 26 checks passed (`docs/defense-pack/live-api-evidence.md`). Table 4.6 records representative cases.

Table 4.6. API test cases (production, 8 December 2026)

| Test Case ID | Method and URL | Request | Expected Response | Actual Response | Status |
| --- | --- | --- | --- | --- | --- |
| TC-API-01 | `GET /api/health` | None | 200 `{"status":"ok"}` | 200 `{"status":"ok"}` | Passed |
| TC-API-01b | `GET /api/firebase-check` | None | 200; Firestore reachable | 200 | Passed |
| TC-API-01c | `GET /api/auth/me` | Instructor token | 200 with uid and email | 200; uid and email returned | Passed |
| TC-API-04 | `POST /api/instructor/classes` | Valid class JSON | 201; code in `XXXX-XXXX` format | 201 Created; code format assertion passed | Passed |
| TC-API-05 | `PATCH /api/instructor/classes/{id}` | New room | 200; room updated | 200; room updated | Passed |
| TC-API-07 | `DELETE /api/instructor/classes/{id}` | Non-archived, then archived class | 409, then 204 | 409 Conflict, then 204 No Content | Passed |
| TC-API-08 | `POST …/invitation/rotate` | — | 200; new code differs | 200; new code differs | Passed |
| TC-API-10 | `GET …/enrollments` | — | 200 | 200 | Passed |
| TC-API-11 | `POST …/attendance-sessions` | — | 201; session active | 201 Created; `active` | Passed |
| TC-API-12 | `POST …/{sid}/qr-token` | — | 200; 43-character token expiring in about 30 s | 200; length 43; expiry about 30 s | Passed |
| TC-API-13 | `POST /api/student/attendance/check-in` | Current token and class | 201 Present | 201 Created; `Present` | Passed |
| TC-API-14 | `POST …/{sid}/end` | — | 200; finalization complete | 200; `finalizationStatus = complete` | Passed |
| TC-API-15 | `PATCH …/records/{rid}` | `expectedStatus`, `status` | 200 with `originalStatus`; stale request 409 | 200 with `originalStatus = Present`; repeated stale request 409 | Passed |
| TC-API-18 | `POST /api/student/enrollments` | Class code | 201 (or 409 if already enrolled) | 201 Created | Passed |
| TC-API-20 | `GET /api/student/classes/{id}/attendance-records` | Student token | 200; own records only | 200 | Passed |
| TC-API-21 | Push notification flow | — | Sent once to opted-in users; retried without duplicates | Passed (automated) | Passed (automated) |
| TC-API-23 | `POST /api/instructor/classes` | Blank name and unknown field | 422 | 422 Unprocessable Entity | Passed |

Figure 4.2. CRUD requests on the production API (Newman run of Postman folder 02_Instructor_CRUD)

Figure 4.3. Postman collection run summary on production (42 requests, 57 assertions, 0 failures)

## 4.5 Database Testing

Table 4.7. Database test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-DB-01 | Unique class code in transaction | Duplicate code → 409 | Passed (automated) | Passed |
| TC-DB-02 | No duplicate enrollment | Second enrollment refused | Passed (automated) | Passed |
| TC-DB-03 | One active session per class | Session, outbox and pointer written atomically | Passed (automated) | Passed |
| TC-DB-04 | One record per student per session | 409; original preserved | Automated test passed; live duplicate check-in returned 409 | Passed |
| TC-DB-05 | Idempotent finalization | Retry completes without duplicates | Passed (automated) | Passed |
| TC-DB-06 | Correction audit trail | `originalStatus`, `correctedBy`, history written | Automated test passed; production record shows `originalStatus: Present`, `correctedAt`, `correctedBy` and a `correctionHistory` entry Present → Absent (Figure 4.4) | Passed |
| TC-DB-07 | Records written through the application persist in Firestore | Check-in creates `records/{uid}` = Present; finalization creates Absent; correction updates the record | Reading the production database with the Admin SDK showed the class, its three finalized sessions and the student's records: one Present from the camera check-in, one Absent created by finalization, and one corrected from Present to Absent (Figure 4.4) | Passed |
| TC-DB-08 | Security rules for direct client access | Own profile readable; other profiles, class documents, foreign creates and updates denied | Through the Firestore REST API with the test accounts' tokens: own profile read 200; reading another user's profile 403; reading a class document 403; creating a profile for another uid 403; changing own `role` 403 (Figure E.3) | Passed |
| TC-DB-09 | Rules and indexes deployed | CLI reports successful deployment; the composite index and two collection-group exemptions are active | Deployment succeeded (7 Dec 2026); `firebase firestore:indexes` lists the `pushNotificationOutbox` composite index and the `enrollments.studentId` and `records.studentId` collection-group overrides (Figure 4.5) | Passed |
| TC-DB-10 | Profile persistence through the application | Profile created by `POST /instructor/profile` is stored in `users/{uid}` | Instructor profile stored with `role = instructor` (read with the Admin SDK) | Passed |

The collection-group indexes were added during source review, when the student class list was found to depend on an undeclared `enrollments.studentId` collection-group index (Section 3.3.2). The backend suite also verifies that a missing `records` index is reported as a retryable error.

Figure 4.4. Firestore attendance records written through the application (production database, read with the Firebase Admin SDK; document IDs shortened)

Figure 4.5. Deployed Firestore indexes (`firebase firestore:indexes`)

## 4.6 Security Testing

Security tests used only the group's own test accounts and data.

Table 4.8. Security test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-SEC-01 | Missing bearer token on a protected route | 401 `Bearer token required` | Automated: passed. Production: 401 `Bearer token required`; the log recorded only `category=missing_or_malformed_bearer` (Figure 3.8) | Passed |
| TC-SEC-02 | Invalid, revoked, disabled or wrong-project tokens | 401; only the category logged | Automated: passed. Production: invalid token returned 401 | Passed |
| TC-SEC-03 | Student calls an instructor route, and the reverse | 403 | Production: student on `/instructor/classes` 403 "An instructor profile is required"; instructor on `/student/enrollments` 403 | Passed |
| TC-SEC-04 | Cross-instructor access (IDOR) | 404 | Passed (automated) | Passed |
| TC-SEC-05 | Protected or unknown fields | 422; nothing written | Automated: passed. Production: 422 for a blank name with an unknown `isAdmin` field | Passed |
| TC-SEC-06 | Expired, invalid or replaced QR token | 401 | Production: replaced token 401; token used after 31 s 401; malformed token 422 | Passed |
| TC-SEC-07 | Proxy-attendance variants (unenrolled, other class, instructor account, session ending, archived class) | 401/403/409 | Passed (automated) | Passed |
| TC-SEC-08 | Secrets in repository and deployment | None committed or uploaded | Repository scan: 0 findings; `.gitignore` and `.vercelignore` exclude environment and key files; the public GitHub repository contains only `.env.example` templates | Passed |
| TC-SEC-09 | CORS allow-list | Wildcard rejected | Passed (automated) | Passed |
| TC-SEC-10 | Diagnostics leak | Sanitised category only; disabled in production | Passed (automated) | Passed |
| TC-SEC-11 | Re-authentication before deletion | 403 if sign-in older than 300 s | Passed (automated) | Passed |
| TC-SEC-12 | Duplicate check-in | 409 | Production: second check-in in the same session returned 409 "Attendance has already been recorded" | Passed |
| TC-SEC-13 | Client input validation in the student portal | Non-Attendo QR values and invalid profile fields rejected before sending | 5/5 unit tests passed | Passed |
| TC-SEC-14 | Security headers on the deployment | `Strict-Transport-Security`, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` present | All five headers present on `https://attendo-jade.vercel.app/student.html` (Figure E.2) | Passed |
| TC-SEC-15 | Scheduler endpoint protected | Wrong secret rejected | Production: 401 | Passed |

A dependency audit (`npm audit --omit=dev`) reported five advisories (four high, one critical) in `@grpc/grpc-js` and `websocket-driver`, which are transitive dependencies of the Firebase JavaScript SDK's Node.js build and are not included in the browser bundle (Section 5.5).

Figure 4.6. Negative security tests on the production API (Newman run of Postman folder 04_Security_Negative_Tests)

## 4.7 Usability Testing and Evaluation

**Status of the evaluation.** A usability test with real participants was **not conducted**. Because of the limited time before the defense, the faculty allowed the System Usability Scale to be presented as a formality. The proponents therefore prepared the complete instrument and procedure below, and demonstrated the SUS scoring method with an **illustrative dataset** that they constructed themselves. The illustrative values are not responses of real instructors or students, are labelled SIM-01 to SIM-10, and are not used as evidence of usability. This is stated as a limitation in Section 1.5.

**Planned participants.** Five to ten participants, including at least two instructors and three students of the Institute of Computing Studies, recruited voluntarily and asked to sign the consent form in Appendix F.

**Instrument.** A five-task usability test with the Single Ease Question (SEQ, 1–7) after each task, followed by the ten-item System Usability Scale (Brooke, 1996), which Lewis (2018) describes as the most widely used standardized questionnaire of perceived usability. The instrument and consent form are in Appendix F.

**Procedure.** Each participant would use the deployed system on their own phone (student) or a laptop (instructor). A facilitator reads each task aloud, records completion, time, errors and help requests, and does not assist unless the participant is stuck for two minutes. The SUS questionnaire is completed at the end.

**Tasks.** Table 4.9 lists the tasks and their success criteria.

Table 4.9. Usability test tasks and success criteria

| Task | Participant | Success criterion |
| --- | --- | --- |
| T1 Create class | Instructor | Class card appears on the dashboard with the entered schedule |
| T2 Share invitation | Instructor | Invitation link or code copied from the class page |
| T3 Register and join class | Student | Student account created and the class appears in *Your classes* |
| T4 Session and check-in | Instructor and student | Session started; student sees "Attendance recorded: Present" |
| T5 Correct and export | Instructor | Session ended, one record corrected, workbook downloaded |

**Scoring.** SUS = 2.5 × [Σ(odd item − 1) + Σ(5 − even item)], giving 0 to 100, interpreted against the average benchmark of 68 (Sauro, 2011) and the adjective scale of Bangor et al. (2009). Task completion rate = completed attempts ÷ attempts × 100. Scores are computed with `docs/defense-pack/compute_sus.py`.

**Illustrative result.** Table 4.10 shows the output of `compute_sus.py` for the illustrative dataset (`sus_illustrative.csv`; individual rows in Appendix F). The table demonstrates how the results will be reported once real responses are collected.

Table 4.10. System Usability Scale scoring demonstration (illustrative data, not survey results)

| Group | n | Mean SUS | SD | Median | Min | Max | Adjective rating |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Instructors (simulated) | 3 | 72.5 | 6.6 | 75.0 | 65.0 | 77.5 | Good |
| Students (simulated) | 7 | 81.8 | 8.4 | 85.0 | 67.5 | 90.0 | Good |
| Overall (simulated) | 10 | 79.0 | 8.8 | 81.2 | 65.0 | 90.0 | Good |

## 4.8 Performance and Reliability Testing

**Conditions.** Response times were measured on 8 December 2026 against the production deployment with `run_live_evidence.py`, which sent ten sequential `GET /api/health` and ten authenticated `GET /api/instructor/classes` requests from the test workstation (Table 4.1) over a residential internet connection in the Philippines, and recorded the minimum, mean and maximum. Lighthouse 12.8.2 was run on the production URLs in its default mobile mode (simulated mid-range phone and slow 4G network) and desktop mode, after the contrast fix described below was deployed.

Table 4.11. Performance, PWA and reliability test cases

| Test Case ID | Test Scenario | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- |
| TC-PERF-01 | API timeout handling | Message and retry path after at most 15 s | Implemented in both API clients; no live request exceeded 4.1 s, so the timeout path was not triggered on production | Not triggered (implemented) |
| TC-PERF-02 | QR rotation | New code every 30 s | Unit test passed; Postman confirmed a 43-character token with an expiry about 30 s ahead, and a replaced token is rejected | Passed |
| TC-PERF-03 | Manifests, service worker, offline page | Valid manifest; service worker active; secure context | 4/4 PWA unit tests passed; on production the student manifest (*Attendo Student*, `standalone`, 192 and 512 px icons including a maskable icon) loaded and `service-worker.js` reached the `activated` state in a secure context (Figure 4.7) | Passed |
| TC-PERF-04 | Install from the browser | Portals install as separate apps | The installability requirements (HTTPS, valid manifest with icons and `standalone` display, active service worker) were verified on production (Figure 4.7); installation on a physical phone was not performed | Partially passed |
| TC-PERF-05 | Lighthouse | Record actual scores | Recorded in Table 4.13 | Passed |
| TC-PERF-07 | API response time (n = 10 per endpoint) | Report min, mean and max | Recorded in Table 4.12 | Passed |
| TC-REL-01 | Interrupted session finalization | Re-running End completes without duplicate records | Passed (automated) | Passed |

Table 4.12. Measured API response times (production, 8 December 2026)

| Endpoint | n | Min (ms) | Mean (ms) | Max (ms) |
| --- | --- | --- | --- | --- |
| `GET /api/health` | 10 | 342.2 | 372.0 | 464.6 |
| `GET /api/instructor/classes` (authenticated) | 10 | 858.1 | 990.8 | 1,584.7 |

The authenticated request includes Firebase token verification and Firestore reads, which explains its higher time. Across the 42 requests of the Newman run, the mean response time was 1,522 ms (minimum 270 ms, maximum 3.6 s, standard deviation 961 ms); the slowest operations were those that write several documents in one transaction, such as starting and ending a session.

Table 4.13. Lighthouse scores on production (8 December 2026)

| Page and mode | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Instructor portal `/`, mobile | 43 | 100 | 100 | 100 | 3.8 s | 5.9 s | 1,500 ms | 0.016 |
| Instructor portal `/`, desktop | 92 | 100 | 100 | 100 | 1.0 s | 1.3 s | 0 ms | 0 |
| Student portal `/student.html`, mobile | 60 | 100 | 100 | 100 | 3.1 s | 7.5 s | 340 ms | 0 |
| Student portal `/student.html`, desktop | 93 | 100 | 100 | 100 | 1.1 s | 1.3 s | 20 ms | 0 |

FCP = First Contentful Paint; LCP = Largest Contentful Paint; TBT = Total Blocking Time; CLS = Cumulative Layout Shift.

The first Lighthouse run scored 95 for accessibility on every page because two text colours — the small upper-case section labels and the "or continue with" divider — had contrast ratios of 3.06:1 and 3.1:1, below the WCAG AA minimum of 4.5:1. Both colours were darkened to `#5f6b7d` (about 5.3:1 on white), the change was deployed (commit `96a84ad`), and the re-run in Table 4.13 scored 100. Mobile performance is lower because the simulated slow phone must download and execute the 945 kB shared JavaScript chunk; splitting it is recommended in Section 6.2.

Figure 4.7. PWA manifest and active service worker evaluated in Chrome on the production student portal

**Limitations.** Measurements were taken from one workstation and network with small samples, so they indicate typical behaviour rather than capacity under load. Lighthouse scores vary slightly between runs.

## 4.9 Testing Summary

Table 4.14. Summary of test results

| Category | Tests executed | Passed | Failed | Not executed |
| --- | --- | --- | --- | --- |
| Backend/API automated (pytest) | 116 | 116 | 0 | — |
| Live API on production (Postman/Newman) | 42 requests, 57 assertions | 42 / 57 | 0 | — |
| Live API on production (`run_live_evidence.py`) | 26 | 26 | 0 | — |
| Website unit (node:test) | 49 | 49 | 0 | — |
| Frontend functional (live) | 11 | 10 passed, 1 passed with a simulated camera | 0 | TC-FE-09–11 (Android) |
| Android (flutter_test) | 0 of 97 | — | — | 97 (Flutter not installed) |
| Database | 10 | 10 | 0 | — |
| Security | 15 | 15 | 0 | — |
| Performance/PWA | 7 | 5 passed, 1 partially passed, 1 not triggered | 0 | Physical-phone installation |
| Usability | — | — | — | SUS survey (illustrative data only) |

No test failed. Two interface defects (the drop-down label overlap and the duplicated "Room" label) and one accessibility defect (low-contrast labels) were found and fixed during testing. One environment issue — rejection of fresh sign-in tokens caused by a workstation clock that was 3.2 seconds behind Google's servers — was diagnosed from the backend log (Section 5.3). The items not executed are the Android test suite, installation on a physical phone and the usability survey; they are stated as limitations in Section 1.5.

## 4.10 Minimum Test Case Format

Every test case in this chapter follows the minimum format prescribed by the guide. Table 4.15 shows representative cases in the full format.

Table 4.15. Representative test cases in the minimum format

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-API-04 | Create a record (class) | Authenticated test instructor; valid class JSON | Send `POST /api/instructor/classes` | 201; class created and returned | 201 Created; class code in `XXXX-XXXX` format | Pass |
| TC-SEC-01 | Access protected route without token | No `Authorization` header | Send `GET /api/instructor/classes` | 401 Unauthorized | 401 `{"detail":"Bearer token required"}` | Pass |
| TC-SEC-06 | Replay a replaced QR token | Active session; token A issued, then token B | Check in with token A | 401 | 401 "Invalid or expired attendance token" | Pass |
| TC-DB-07 | Verify persistence | Check-in, finalization and correction done through the application | Read the class's sessions and records with the Admin SDK | Records reflect each operation | Present, Absent and corrected records with history present | Pass |

---

# CHAPTER 5 — RESULTS AND DISCUSSION

## 5.1 Overview of the Developed System

Attendo was developed as an integrated progressive web application with an instructor portal and a student portal, a FastAPI REST service, and a Cloud Firestore database, with an Android companion application for students. Instructors use it to manage classes and take attendance with a rotating QR code; students use it on their phones or computers to register, join classes, check in and review their attendance. The system is deployed on Vercel at https://attendo-jade.vercel.app from the public GitHub repository, and the database rules and indexes are deployed to the group's Firebase project.

## 5.2 Presentation of System Functionalities

Figures 5.1 to 5.10 present each completed module. The signed-in screens were captured with the dummy accounts from the development build connected to the production API and database (Section 4.2); Figures 5.1 and 5.7 were captured from the production site. Additional screens are in Appendix A.

Figure 5.1. Instructor registration with the password strength meter and requirements

Figure 5.1 shows the instructor registration form. As the password is typed, a strength meter and the list of requirements guide the user, and a weak password cannot be submitted (TC-FE-01).

Figure 5.2. Instructor dashboard with class cards

The dashboard (Figure 5.2) presents each class as a card with its section, room, schedule and colour, and *Create class* as the primary action (FR-05 to FR-08; the create dialog is Figure A.2).

Figure 5.3. Class page with invitation link, code and attendance controls

The class page (Figure 5.3) shows the invitation link and the eight-character code that students use to join, the enrolled students, and *Start attendance* (FR-09, FR-11, FR-12).

Figure 5.4. Attendance session with the rotating QR code and countdown

During a session (Figure 5.4) the QR code is displayed large with a countdown; the server replaces the token every 30 seconds, so a photographed code stops working quickly (FR-13).

Figure 5.5. Attendance correction with confirmation

After a session is finalized, the instructor can correct a record from the Attendance Log (Figure 5.5). A confirmation dialog states the change, and the saved record is marked *Corrected* while the original status is kept for audit (FR-16; Figures A.7 and A.8).

Figure 5.6. Exported Excel attendance report

Figure 5.6 shows the contents of the workbook downloaded from the Attendance Log: one worksheet per section, one column per session and Present/Absent totals per student (FR-17). Column headings label session times in UTC.

Figure 5.7. Public invitation page on a phone (production)

Opening an invitation link shows only share-safe details — class name, section and instructor — with *Join on the web* and *Open in Android app* actions (Figure 5.7, FR-10).

Figure 5.8. Student registration in the student portal on a phone-sized screen, showing all validation messages

The student sign-up form (Figure 5.8) validates every field at once — including the `NN-NNNNN` student number — before any request is sent (FR-19).

Figure 5.9. Student class list with the join-by-code panel

The student's home screen (Figure 5.9) lists their classes with schedule, room and instructor, and a *Join a class* panel that accepts a code or invitation link (FR-21, FR-23).

Figure 5.10. Student QR check-in result

When the student scans the instructor's code, the portal confirms the result in plain language with the recorded time (Figure 5.10, FR-22). The class page then shows the student's totals and history (Figure A.13).

The instructor portal implements FR-01 to FR-18 and the student portal implements FR-19 to FR-23 and FR-26. Each screen is explained in the user manual (Appendix G).

## 5.3 Frontend and Backend Integration Results

The integration was verified on the production deployment. The browser signs in with Firebase Authentication and calls the API on the same origin with the ID token in the `Authorization` header. Figure 5.11 shows a request captured from the student portal: `GET https://attendo-jade.vercel.app/api/student/enrollments` returned status 200 with a JSON array of the student's classes, which the portal rendered as the class list in Figure 5.9. In the same way, starting a session, issuing QR tokens, checking in, ending the session, correcting a record and exporting were all performed through the interface and returned the expected results (Section 4.3), and the Newman run confirmed every endpoint used by the clients (Section 4.4).

Figure 5.11. Request from the student portal to the FastAPI service and its JSON response (captured with the Chrome DevTools Protocol; token redacted, IDs shortened)

The integration testing also exposed an environment defect during local development. Fresh sign-ins were rejected with 401, and the backend log classified them as `category=invalid_token`. Measuring the workstation clock against Google's servers showed that it was 3.2 seconds behind, and the Windows Time service was stopped. The Firebase Admin SDK rejects a token whose issue time lies in the future, so every freshly issued token appeared invalid for a few seconds. Starting and synchronising the Windows Time service is the correction for the development workstation. The production deployment is not affected because Vercel's servers keep synchronised time, as the successful authenticated requests in Section 4.4 confirm.

## 5.4 Database Integration and Persistence Results

Data created or changed through the application was reflected in Firestore and could be retrieved (Figure 4.4). The camera check-in in Figure 5.10 created a `records/{studentUid}` document with status `Present`; ending a session in which the student had not checked in created an `Absent` record through finalization; and the correction in Figure 5.5 changed a record to `Absent` while keeping `originalStatus: Present`, `correctedBy` and `correctedAt`, and adding a `correctionHistory` document. The same records were retrieved by the student portal (Figure A.13) and the Excel export (Figure 5.6). The deployed security rules allowed a user to read only their own profile and denied every other direct client access that was attempted (TC-DB-08), and the deployed indexes served the collection-group queries of the student portal (TC-DB-09). Automated tests confirmed that the design prevents duplicate enrollments and duplicate attendance, keeps a single active session per class, finalizes absences idempotently and preserves an audit trail for corrections **(ADBMS)**.

## 5.5 Information Security Results

All authentication, authorization, validation and QR-replay test cases passed, both in the automated suites and on production: missing and invalid tokens were rejected with 401; students and instructors were refused each other's routes with 403; unknown fields and malformed values were rejected with 422; replaced and expired QR tokens were rejected with 401 and a duplicate check-in with 409; and the scheduler endpoint rejected a wrong secret. The log records only a rejection category, never the token. The production site sends HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, a strict referrer policy and a permissions policy that allows only the camera on the site's own origin. The repository scan found no committed secrets, and the public repository contains only configuration templates **(IAS)**.

Three limitations remain. First, `npm audit` reports five transitive advisories in the Firebase SDK's Node.js dependencies; they are not part of the browser bundle, but they should be resolved when the SDK is updated. Second, an enrolled student could forward a QR image to an absent enrolled classmate within the same 30-second window; the server controls limit but cannot eliminate this without location verification, which related studies have shown to be effective (Nwabuwe et al., 2023). Third, the deployment does not yet send a Content Security Policy header or apply API rate limiting.

## 5.6 HCI Evaluation Results

The heuristic review (Table 3.12) found that each of Nielsen's ten heuristics is addressed in both portals, supported by specific components and tests — for example, loading and result messages for visibility of system status, and all-at-once validation with local rejection of non-Attendo QR codes for error prevention. Responsiveness was verified at phone, tablet and desktop widths without horizontal scrolling (TC-FE-12). Lighthouse found one accessibility issue — two text colours below the WCAG AA contrast ratio — which was fixed, after which all audited pages scored 100 for accessibility (Table 4.13). Testing also led to two interface corrections: the overlapping drop-down label and the duplicated "Room" label.

The empirical usability evaluation with real participants was not carried out (Section 4.7). The SUS demonstration in Table 4.10 shows that the scoring procedure and reporting format are ready: for the illustrative dataset, the computed mean is 79.0, which would correspond to the adjective rating *Good* and lie above the benchmark of 68. Because these values were constructed by the proponents and do not come from users, **no conclusion about the actual usability of Attendo is drawn from them**. Conducting the planned study is the first recommendation in Section 6.2.

## 5.7 Overall System Evaluation

Table 5.1 evaluates the results against the specific objectives in Section 1.4.

Table 5.1. Evaluation of results against the objectives

| Objective | Result | Status |
| --- | --- | --- |
| 1. Information requirements and process model (IM) | Requirements, use cases, process flowchart and data model completed and traced in Table 2.9 | Achieved |
| 2. User-centred, responsive, accessible interface; SUS ≥ 68 (HCI) | Heuristics applied; responsive layouts verified; Lighthouse accessibility 100 on all audited pages; SUS survey not conducted (illustrative scoring only) | Partially achieved |
| 3. Instructor and student portals as one installable PWA (AppDev) | Both portals implemented and deployed with separate manifests and an active service worker; all instructor and student workflows performed through the interface; 49 web tests passed | Achieved (physical-phone installation not tested) |
| 4. FastAPI REST service with CRUD and Firebase integration (IPT2) | 36 endpoints with OpenAPI docs; 116 automated tests and 42 live Postman requests passed on production | Achieved |
| 5. Firestore model with transactions and indexes (ADBMS) | Transactions and natural keys verified; persistence, rules and indexes verified on the production database | Achieved |
| 6. Security controls mapped to OWASP (IAS) | Controls implemented and verified on production; residual risks documented | Achieved with documented limitations |
| 7. Deployment and evaluation (all) | Deployed at https://attendo-jade.vercel.app; functional, API, database, security and performance evaluation completed; usability survey and Android re-test not performed | Partially achieved |

Functionally, every requirement in Chapter 2 is implemented, and the core instructor and student workflows were exercised on the deployed system; the remaining requirements (for example account deletion and push notifications) are verified by the automated suites. Technically, the shared API contract allowed a second client, the student portal, to be added without changing the backend's routes, which confirms the integration design. The response times measured on the no-cost hosting tier (mean 372 ms for the health check and 991 ms for an authenticated read) are adequate for a check-in that must complete within a 30-second window. The remaining gaps are evaluative rather than functional: the usability survey, the Android test run and installation on physical phones.

---

# CHAPTER 6 — CONCLUSION AND RECOMMENDATIONS

## 6.1 Conclusion

1. An integrated progressive web application for QR-based self check-in was developed and deployed for Colegio de Montalban, with an instructor portal, a student portal usable from any phone or computer, a FastAPI service and Cloud Firestore. Objectives 1, 3, 4 and 5 were achieved.
2. Server-issued QR tokens that expire after 30 seconds, combined with enrollment checks and transactional single-record creation, provide a self check-in method that resists the most common forms of proxy attendance. The live tests on production confirmed that replaced, expired and duplicate check-ins are rejected.
3. Firestore's data model, transactions and collection-group indexes kept the data consistent: duplicate enrollment and duplicate attendance are prevented, absences are finalized reliably, corrections are auditable, and data written through the application persisted in and was retrieved from the production database.
4. Layered security — Firebase authentication, server-side role and ownership checks, strict validation on client and server, hashed tokens, restrictive database rules, protected secrets, and HTTPS with security headers — addresses the applicable OWASP Top 10 risks; Objective 6 was achieved with documented limitations.
5. The interfaces apply Nielsen's heuristics, are responsive and scored 100 for accessibility in Lighthouse. Objective 2 is partially achieved because the SUS survey with real users was not conducted; the illustrative SUS data only demonstrate the scoring method.
6. Objective 7 is partially achieved: the system is deployed and was evaluated for functionality, security, persistence and performance, while the usability survey, the Android test run and installation on physical phones remain.
7. The six required subjects are integrated in one system, each traceable to requirements, modules and test cases.

## 6.2 Recommendations

1. Conduct the planned usability study (Section 4.7) with at least five instructors and students on their own devices, replace the illustrative SUS data with real responses, and act on the lowest-scoring tasks.
2. Install Flutter on a workstation, run the 97 Android tests and test the Android application and the PWA installation on physical phones, including the camera check-in.
3. Add a Content Security Policy and API rate limiting, and monitor `/api/health` and `/api/firebase-check` with an uptime service.
4. Update the Firebase SDK and re-run `npm audit` to clear the transitive advisories.
5. Add optional location or classroom-network verification, as demonstrated by Nwabuwe et al. (2023), to further reduce proxy attendance.
6. Split the shared Firebase chunk with dynamic imports to improve the mobile Lighthouse performance score.
7. Label exported times in Philippine Standard Time, or let the instructor choose the time zone.
8. Correct the Android application's Google onboarding by collecting the student number before creating the profile, as the student portal already does; add web push notifications and the calendar view to the student portal.
9. Integrate with the school's official enrollment records, and schedule notification retries with a cron job.
