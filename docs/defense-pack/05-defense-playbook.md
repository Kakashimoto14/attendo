# Phase 5 — Defense Readiness Playbook

**Defense date:** December 9, 2026 · **Status as of:** December 7, 2026

Status legend: **DONE** — complete and verified in the repository · **PENDING LIVE RUN** — needs the live Firebase/backend run, screenshot or device test · **PENDING HUMAN INPUT** — needs information, respondents or assembly work that only the group can provide.

---

## 1. Official 12-area minimum technical demonstration checklist

Table 5.1. CDM minimum technical demonstration checklist — status as of December 7, 2026

| # | Area | CDM requirement | Required evidence | Status | Current evidence / remaining action |
| --- | --- | --- | --- | --- | --- |
| 1 | FastAPI | Server starts without configuration errors | Terminal screenshot + run instructions | DONE (local) · PENDING LIVE RUN (Vercel) | Started locally on 7 Dec 2026 against the live Firebase project: `/health` and `/firebase-check` returned 200. Vercel entry point `api/index.py` tested: `/api/*` routes 200. Screenshot S01 |
| 2 | OpenAPI | Interactive `/docs` accessible | Browser screenshot | PENDING LIVE RUN | 36 routes verified in source; FastAPI default docs enabled. Screenshot S06 |
| 3 | CRUD | `POST`, `GET`, `PATCH`, `DELETE` work for relevant resources | Postman request/response screenshots | PENDING LIVE RUN | Automated CRUD tests passed; Postman folder `02_Instructor_CRUD` and `run_live_evidence.py` ready. Screenshots S08–S11 |
| 4 | Authentication | Valid token accepted; missing/invalid token rejected on protected routes | Postman screenshots | PENDING LIVE RUN | `test_missing_and_malformed_bearer_credentials_are_rejected`, `test_rejects_invalid_revoked_and_disabled_accounts` passed; Postman folder 04 / `run_live_evidence.py`. Screenshot S13 |
| 5 | Authorization | Users cannot perform actions outside assigned permissions | Role-based test results | DONE (automated) · PENDING LIVE RUN (screenshot) | `test_requires_firebase_authentication_and_instructor_role`, `test_all_instructor_operations_hide_classes_owned_by_others`, `test_instructor_account_cannot_check_in_as_student` passed. Live 403 screenshot S14 |
| 6 | Cloud database | Changes persist and are visible in Firestore | Firestore Console screenshots | DONE (deploy, profile persisted) · PENDING LIVE RUN (screenshots) | Rules and indexes deployed 7 Dec 2026 (TC-DB-09); instructor profile persisted (TC-DB-10). Screenshots S18–S22 |
| 7 | External service | At least one external service works (Firebase Auth / FCM) | Request/result evidence | PENDING LIVE RUN | Firebase Auth token verification and FCM delivery implemented and unit-tested with stubs. Live instructor sign-in created the profile through the API (TC-DB-10); capture `GET /auth/me` 200 (S13) and, optionally, a push received on the phone |
| 8 | Logging | Requests and errors recorded appropriately | Redacted log examples | PENDING LIVE RUN | Logging inventory DONE (`02-api-reference.md` §6): categorised token-rejection warnings, exception logs, no tokens or emails. Observed live: `Firebase ID token rejected category=missing_or_malformed_bearer` for a request without a token. Screenshot S36 |
| 9 | Secrets management | Configuration values loaded from environment variables | Redacted config + `.env.example` | DONE | `.env.example`, `backend/.env.example`; `backend/firebase.py` reads `GOOGLE_APPLICATION_CREDENTIALS`; `.gitignore` excludes `.env*` and key files; Phase 1 secrets scan: 0 findings. Optionally screenshot a redacted `backend/.env` |
| 10 | Frontend | Core user workflows operate through the interface | Screenshots + live demo | PENDING LIVE RUN | Production build passes; 49/49 web unit tests passed. Instructor portal and student web portal (`/student.html`: sign-up, join, camera check-in, history, profile). Live demo script §3; screenshots S26–S30 |
| 11 | PWA | Manifest, service worker, installability, offline behaviour as claimed | Browser DevTools evidence | PENDING LIVE RUN | `pwa.test.js` 4/4 passed (instructor and student manifests, static-only caching, production-only registration). Both portals install from the browser as separate apps. DevTools and install screenshots S31–S33 |
| 12 | HCI | Responsive and usable interface with evaluation evidence | Mobile/tablet/desktop screenshots + SUS evaluation | PENDING HUMAN INPUT | Heuristic matrix DONE (Table 3.8); SUS form and `compute_sus.py` ready. Needs 5–10 respondents and screenshots S23–S25 |

## 2. Official 20-item final submission checklist

Table 5.2. CDM final submission checklist — status as of December 7, 2026

| # | CDM checklist item | Status | Evidence / remaining action |
| --- | --- | --- | --- |
| 1 | Title page and all required preliminary pages are complete. | PENDING HUMAN INPUT | Title page, approval sheet, acknowledgment, abstract, TOC/LoF/LoT fields and list of appendices are in the DOCX; member names, approval signatures, acknowledgment text and the SUS value in the abstract are needed |
| 2 | All six chapters follow the prescribed structure. | DONE | Chapters 1–6 compiled; Chapter 2 follows 2.1–2.9 as prescribed |
| 3 | All six subjects have identifiable contributions in the same integrated application. | DONE | Table 1.2; subject tags throughout; Q&A §4 |
| 4 | Requirements in Chapter 2 match implemented features and test cases. | DONE | FR-01–FR-26 and NFR-01–NFR-10 traced in Table 2.9 to modules and TC IDs; NFRs synchronised with `03-qa-and-rtm.md` |
| 5 | Frontend, FastAPI backend, and cloud database are integrated. | PENDING LIVE RUN | Integration implemented and tested in-process; live end-to-end demo needed |
| 6 | API endpoints and CRUD operations are documented and tested. | DONE (documented, automated) · PENDING LIVE RUN (Postman) | Appendix B (36 endpoints), Table 3.10, 116 tests; Postman evidence pending |
| 7 | Authentication and authorization are implemented and tested. | DONE (automated) · PENDING LIVE RUN (screenshots) | TC-SEC-01 to TC-SEC-04 passed |
| 8 | Information security controls are explained and supported by evidence. | DONE · PENDING LIVE RUN (screenshots) | Section 3.7, OWASP table, TC-SEC series |
| 9 | Wireframes, interface screenshots, responsive views, and HCI evaluation are included. | PENDING HUMAN INPUT | Figure slots ready in the DOCX; screenshots, wireframes (if required) and SUS results needed |
| 10 | Database model/schema and data dictionary reflect the actual database. | DONE | Extracted from source (`02-database-design.md`, Section 3.3, Appendix D) |
| 11 | External service integration is documented where applicable. | DONE | Firebase Auth, Firestore, FCM (Sections 2.8, 3.6) |
| 12 | Logging and environment/secrets management are documented. | DONE | Section 3.6.3, Section 3.7.4, `.env.example` files |
| 13 | Testing results include actual observations and status, not assumed results. | DONE (for runs completed) · PENDING LIVE RUN | Only observed results are recorded; every other cell is marked `[PENDING LIVE DATA]` |
| 14 | All figures and tables are numbered, captioned, referenced, and readable. | PENDING HUMAN INPUT | Numbering per chapter, titles above tables, captions below figures (applied by the compiler); insert diagram/screenshot images, update fields (F9), check readability |
| 15 | All borrowed ideas, images, diagrams, and technical information are cited. | DONE · PENDING HUMAN INPUT | All technical sources are cited; cite any external image the group adds |
| 16 | References follow APA 7th Edition. | DONE | Reference list with hanging indent; in-text citations cross-checked |
| 17 | Appendices are complete and properly labeled. | PENDING HUMAN INPUT | A–I labelled with the guide's titles; A (screenshots), C (Postman), E (security screenshots), F (responses) and I (repository URL) need content |
| 18 | No passwords, secret keys, tokens, private credentials, or unauthorized personal data are included. | DONE | Secrets scans of the repository and docs: 0 findings; demo accounts only; `run_live_evidence.py` redacts tokens and IDs |
| 19 | The DOCX file is editable and the final PDF has been checked for layout and page numbering. | PENDING HUMAN INPUT | `Attendo_CDM_Integrated_Manuscript.docx` generated (editable, page numbers in the footer); export to PDF and check after inserting images |
| 20 | The source code repository includes a README and `.env.example`, but excludes actual secrets. | DONE | `README.md`, `.env.example`, `backend/.env.example`; `.gitignore` excludes secrets. Run `git init` and `git status` before pushing |

## 3. Ten-minute live demo script

**Roles:** *Presenter* (speaks), *Driver A* (instructor laptop, projector), *Driver B* (student phone, using the installed **Attendo Student** web app). Accounts are created the day before and kept signed in: instructor `instructor.demo@cdm.edu.ph`; student `student.demo@cdm.edu.ph` with student number `24-00001`, **registered with Email/Password, not Google**. Pre-create one class, *Demo Class*, and enroll the student account. Passwords are kept by the group and never shown on screen.

Table 5.3. Demo timeline

| Time | Action (Driver) | What the presenter says | Subjects shown |
| --- | --- | --- | --- |
| 0:00–0:45 | Title slide → architecture diagram (Figure 2.3) | Problem, solution, three components and one API | AppDev, IPT2 |
| 0:45–1:45 | A: open dashboard (signed in) → *Create class* "Information Management", BSIT 3-A, Room 204, Monday 08:00–10:00 → Save | Validation mirrors the server (lengths, time range). The class code is generated in `XXXX-XXXX` form and checked for uniqueness in a transaction. | IM, HCI, ADBMS |
| 1:45–2:30 | A: open *Demo Class* → show invitation link and code; B: show the class already joined | A student joins once with a code; the enrollment document ID is the student's UID, so duplicates are impossible | IM, ADBMS |
| 2:30–3:45 | A: *Start attendance* → QR with countdown. B: open the class → *Scan attendance QR code* → "Attendance recorded: Present". A: attendance sheet shows *Present* | The token is random, 30 seconds, stored only as a hash; the check-in is one transaction | IAS, ADBMS, IPT2 |
| 3:45–4:30 | B: scan the **same** code again → "already recorded". (Optional) show a screenshot of an old QR → "invalid or expired" | Duplicate and replay protection | IAS |
| 4:30–5:15 | A: *End attendance* → absent students created → open *Attendance Log* | Finalization is idempotent and resumable | ADBMS |
| 5:15–6:00 | A: correct a record → confirmation dialog → saved; *Export to Excel* → open the workbook | Audit trail (`correctionHistory`); report per section | IM, HCI |
| 6:00–7:15 | A: switch to Postman → run `04_Security_Negative_Tests`: 401 no token, 403 student on instructor route, 422 invalid payload | Server-side authentication, RBAC and validation | IAS, IPT2 |
| 7:15–8:00 | A: Firestore Console → `classes/…/attendanceSessions/…/records` and `correctionHistory`; Indexes → Exemptions | The document model and collection-group indexes | ADBMS |
| 8:00–8:45 | A: DevTools → device toolbar 390 px → dashboard; Application → Manifest | Responsive PWA; Nielsen heuristics | HCI, AppDev |
| 8:45–9:30 | Slide: test results (116/116 backend; 49/49 web) + SUS result | Honest evidence | All |
| 9:30–10:00 | Slide: limitations (no location check, Android Google onboarding, no web push) + recommendations | Scope honesty | All |

**Fallbacks**

- **Wi-Fi lags or fails:** switch both devices to the group's phone hotspot (pre-paired). If the deployed backend is unreachable, run local `uvicorn --host 0.0.0.0` and `npm run dev` on the laptop. Camera access in the browser needs HTTPS, so for a local fallback use the Postman check-in below.
- **Serverless cold start:** open `https://<site>/api/health` 3 minutes before the defense; keep a tab open.
- **QR scan fails (glare or brightness):** increase screen brightness, zoom the QR, or rescan; a new code appears every 30 s, so wait for a fresh one.
- **Phone camera or permission problem:** run the Postman `03_Attendance_Lifecycle` check-in with the student token instead and show the same `Present` result.
- **ID token expired (one hour):** sign out and in again, or refresh the token, before the Postman segment; store tokens only in the Postman environment, never on a slide.
- **Everything offline:** play the recorded backup video of the full flow (record it on December 8).

**Do not demo:** first-time Google sign-in in the Android app (known limitation), deleting the demo accounts, or any screen showing `.env` or keys.

## 4. Top 12 panelist questions and answers (2 per subject)

### Information Management (IM)

**Q1. How does Attendo turn raw check-ins into usable information?**
A. Every check-in and every automatic absence becomes a record that carries the class, session, student name and number, status and server time. The Attendance Sheet filters a single session by name, number or status. The Attendance Log lists only finalized sessions and computes Present/Absent totals from the saved records. The Excel export produces one worksheet per class section with chronological date and session columns, so the instructor obtains a section report without re-encoding anything.

**Q2. If an instructor changes a student's status, how do you know what the original data was?**
A. A correction is allowed only after a session is finalized. The server keeps the first status in `originalStatus`, records `correctedBy` and `correctedAt`, and adds an append-only `correctionHistory` document with the from/to status. The request must state the status the instructor saw (`expectedStatus`); if someone else changed it meanwhile, the server returns 409 instead of silently overwriting.

### Information Assurance and Security (IAS)

**Q3. How does the 30-second QR token prevent proxy attendance?**
A. The server generates a 43-character token with `secrets.token_urlsafe(32)`, stores only its SHA-256 hash, and sets its expiry to server time plus 30 seconds. Issuing a new code deletes the old one, so only one code is valid per session. At check-in, one transaction verifies that the hash matches the session's current code, that it has not expired by the **server** clock, that the session is active, that the scanned class matches the selected class, that the student is enrolled, and that no record exists yet. An old photo, a code from another class, a non-enrolled person or a second scan all fail. The honest residual risk is an enrolled classmate who receives a forwarded image within the same 30 seconds; location verification is our recommendation for that.

**Q4. What stops a student from calling instructor APIs directly, for example with Postman?**
A. Every instructor route depends on `require_instructor`. It verifies the Firebase ID token's signature, expiry and revocation, requires a verified email, then reads the role from the user's Firestore profile; a student receives 403. Ownership is also checked: a class whose `instructorId` is not the caller's UID returns 404, even for another instructor. Clients cannot set their own role, because the Firestore rules allow a client to create only a `student` profile, and updates are denied.

### Human-Computer Interaction (HCI)

**Q5. Which usability standard did you apply, and where can we see it?**
A. Nielsen's ten heuristics were a required standard for both applications. Examples: visibility of system status through skeleton loaders and the QR countdown; error prevention through input limits that match the server, a password checklist, delete only after archive plus confirmation, and the phone rejecting malformed QR codes before sending; and recovery through specific error messages with Retry buttons. Table 3.8 maps every heuristic to a component or test.

**Q6. How did you measure usability, and what was the result?**
A. With five representative tasks and the System Usability Scale. SUS is ten Likert items: odd items score (response − 1), even items (5 − response), and the sum × 2.5 gives 0–100. Our mean was `[PENDING LIVE DATA]` from `[n]` respondents, compared with the 68 benchmark. The lowest-scoring task was `[PENDING LIVE DATA]`, and we addressed it by `[GROUP]`.

### Integrative Programming and Technologies 2 (IPT2)

**Q7. Why is there a student web portal and an Android app?**
A. The student web portal is the main student client: it runs in any phone or computer browser, installs from the browser as a PWA, and uses the phone camera for QR scanning, so nobody has to install anything from an app store. The Android app is an optional companion that adds push notifications and a calendar. All clients are thin clients of the **same** FastAPI service with the same tokens, validation and authorization — the student portal was added without changing a single backend route, which shows the integration is through one contract and no business logic is duplicated.

**Q8. How do the components integrate, and how is the API documented?**
A. Both clients sign in with Firebase Authentication and send the ID token as a Bearer header. FastAPI verifies it with the Admin SDK, validates JSON with Pydantic, reads and writes Firestore with the Admin SDK, and sends push messages through Firebase Cloud Messaging. FastAPI generates OpenAPI documentation at `/docs`; it lists our 36 endpoints. We also provide a Postman collection covering CRUD, the full attendance lifecycle and negative security tests.

### Advanced Database Management System (ADBMS)

**Q9. Firestore is NoSQL — how do you guarantee there are no duplicate attendance records?**
A. In two ways. First, the record's document ID **is** the student's UID inside the session's `records` subcollection, so there is only one possible location for a student's record. Second, check-in runs in a Firestore transaction that reads that location and uses `create`, which fails if the document exists. Concurrent scans are serialised by the transaction, so one succeeds and the other returns 409. Enrollment uses the same natural-key pattern.

**Q10. What indexes does the system need, and why did you change `firestore.indexes.json`?**
A. Two queries span all subcollections with the same name (collection-group queries): a student's classes (`enrollments` where `studentId == uid`) and, during account deletion, a student's records (`records` where `studentId == uid`). Firestore automatically indexes single fields only at collection scope, so both need collection-group single-field indexes. We declared them as `fieldOverrides` exemptions; one had been missing and the other was declared in a form the CLI treats differently. The notification scheduler filters on `status` and range-orders by `nextAttemptAt`, which needs the one composite index.

### Application Development (AppDev)

**Q11. How did you test the system, and what were the results?**
A. 116 automated backend tests ran against an in-memory Firestore substitute and all passed. They cover classes, invitations, enrollment, sessions, QR tokens, check-in, finalization, corrections, notifications, authentication boundaries and account deletion. 49 website unit tests ran and all passed, including the student portal's validation tests. The production build succeeds. The 97 Flutter tests and the live Postman, Firestore and Lighthouse checks are documented in Chapter 4 `[update with live results]`.

**Q12. What are the system's limitations, and what would you do next?**
A. First-time Google sign-in in the Android app conflicts with the rule that requires a student number (the web portal collects it first). Check-in does not verify location. The web portal has no push notifications yet. Notification retries need an external scheduler. Next steps: collect the student number before creating the Google profile, add optional location or classroom-network verification, apply `npm audit fix` with regression tests, add rate limiting and a Content Security Policy, and add web push to the student portal.

## 5. Final 24-hour action list

1. Restore the Firebase configuration locally (checklist steps 1–4); do **not** commit the service-account key.
2. `firebase deploy --only firestore`; wait until the indexes and exemptions show *Enabled*.
3. `npx vercel login`, `npx vercel link`, set the environment variables (Appendix H.5), `npx vercel --prod`; add the Vercel domain to Firebase Authorized domains; smoke-test `/api/health`, `/api/firebase-check`, `/student.html`.
4. Run `flutter test` and `flutter analyze`; update Chapter 4.
5. Run the Postman collection; capture screenshots S06–S17.
6. Collect SUS responses (5–10 people); compute scores; fill Tables 4.8–4.9 and the abstract.
7. Capture screenshots S18–S36; assemble the DOCX; apply CDM formatting; generate the table of contents and lists.
8. Record the backup demo video; rehearse the 10-minute script twice with a timer.
