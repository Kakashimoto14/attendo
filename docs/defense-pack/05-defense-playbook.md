# Phase 5 — Defense Readiness Playbook

**Defense date:** December 9, 2026 · **Status as of:** December 8, 2026 · **Production:** https://attendo-jade.vercel.app · **Repository:** https://github.com/Kakashimoto14/attendo

Status legend: **DONE** — complete and verified (live = on the production deployment) · **LIMITATION** — not performed; stated honestly in Section 1.5 of the manuscript.

---

## 1. Official 12-area minimum technical demonstration checklist

Table 5.1. CDM minimum technical demonstration checklist — status as of December 8, 2026

| # | Area | CDM requirement | Required evidence | Status | Evidence in the manuscript |
| --- | --- | --- | --- | --- | --- |
| 1 | FastAPI | Server starts without configuration errors | Terminal screenshot + run instructions | DONE (live) | Figure 3.8 (uvicorn startup and request log); production `/api/health` 200 (TC-API-01); Appendix H |
| 2 | OpenAPI | Interactive `/docs` accessible | Browser screenshot | DONE | Figure 3.9; production `https://attendo-jade.vercel.app/api/docs` |
| 3 | CRUD | `POST`, `GET`, `PATCH`, `DELETE` work | Postman request/response | DONE (live) | Figure 4.2; Table C.1 (201, 200, 200, 409 → 204) |
| 4 | Authentication | Valid token accepted; missing/invalid rejected | Postman evidence | DONE (live) | `GET /auth/me` 200; no token 401; invalid token 401 (Figure 4.6) |
| 5 | Authorization | No actions outside permissions | Role-based results | DONE (live) | Student → instructor route 403; instructor → student route 403; Firestore rules denials (Figure E.3) |
| 6 | Cloud database | Changes persist and are visible in Firestore | Database evidence | DONE (live) | Figure 4.4 (records read with the Admin SDK), Figure 4.5 (indexes) |
| 7 | External service | Firebase Auth / FCM works | Request/result evidence | DONE (live) | Firebase Authentication sign-in and token verification on every authenticated request; FCM unit-tested |
| 8 | Logging | Requests and errors recorded | Redacted log examples | DONE | Figure 3.8: request log lines and `category=missing_or_malformed_bearer` |
| 9 | Secrets management | Configuration from environment variables | Redacted config + `.env.example` | DONE | `.env.example` files; Vercel environment variables (Table H.1); TC-SEC-08 |
| 10 | Frontend | Core workflows through the interface | Screenshots + live demo | DONE (live) | Figures 5.1–5.10, Appendix A |
| 11 | PWA | Manifest, service worker, installability | DevTools evidence | DONE (live) · physical-phone install not tested | Figure 4.7 (manifest, service worker `activated`, secure context) |
| 12 | HCI | Responsive and usable, with evaluation | Responsive screenshots + SUS | DONE (responsive, Lighthouse a11y 100) · LIMITATION (SUS survey not conducted; illustrative scoring) | Figures 3.6, 3.7; Table 4.13; Section 4.7; Appendix F |

## 2. Official 20-item final submission checklist

Table 5.2. CDM final submission checklist — status as of December 8, 2026

| # | CDM checklist item | Status | Evidence / note |
| --- | --- | --- | --- |
| 1 | Title page and all required preliminary pages are complete. | DONE | Members' names are left as blank lines to be written by hand (by request); instructors and course codes filled in; approval table, acknowledgment and abstract written |
| 2 | All six chapters follow the prescribed structure. | DONE | Chapters 1–6 |
| 3 | All six subjects have identifiable contributions. | DONE | Table 1.1; subject tags throughout |
| 4 | Requirements match implemented features and test cases. | DONE | Table 2.9 with live statuses |
| 5 | Frontend, FastAPI backend and cloud database are integrated. | DONE (live) | Sections 5.3–5.4; Figure 5.11 |
| 6 | API endpoints and CRUD are documented and tested. | DONE (live) | Appendix B; Postman 42/42 requests, 57/57 assertions |
| 7 | Authentication and authorization are tested. | DONE (live) | TC-SEC-01 to TC-SEC-03; TC-DB-08 |
| 8 | Information security controls are supported by evidence. | DONE | Section 3.7; Table 4.8; Appendix E |
| 9 | Wireframes, screenshots, responsive views and HCI evaluation are included. | DONE · SUS illustrative only | Figures 3.4–3.7, Chapter 5, Appendix A; Section 4.7 discloses that no survey was run |
| 10 | Database model and data dictionary reflect the actual database. | DONE | Section 3.3, Appendix D |
| 11 | External service integration is documented. | DONE | Sections 2.8, 3.6 |
| 12 | Logging and secrets management are documented. | DONE | Sections 3.6, 3.7.4 |
| 13 | Testing results are actual observations. | DONE | Only observed results are reported; items not run are stated as not run |
| 14 | Figures and tables are numbered, captioned and readable. | DONE | 48 figures embedded; lists generated |
| 15 | Borrowed ideas and technical information are cited. | DONE | APA 7 in-text citations |
| 16 | References follow APA 7th Edition. | DONE | Reference list; related literature 2018–2023 |
| 17 | Appendices are complete and labelled. | DONE | Appendices A–I |
| 18 | No passwords, keys, tokens or unauthorized personal data. | DONE | Dummy accounts only; tokens redacted in every figure |
| 19 | DOCX is editable and the PDF has been checked. | DONE (DOCX) · export the final PDF from Word | `Attendo_CDM_Integrated_Manuscript.docx` (120 pages, fields updated) |
| 20 | Repository includes README and `.env.example`, no secrets. | DONE | https://github.com/Kakashimoto14/attendo |

## 3. Ten-minute live demo script

**Roles:** *Presenter* (speaks), *Driver A* (instructor laptop, projector), *Driver B* (student phone, using the installed **Attendo Student** web app). Accounts are created the day before and kept signed in: instructor `instructor.demo@cdm.edu.ph`; student `student.demo@cdm.edu.ph` with student number `24-00001`, **registered with Email/Password, not Google**. The demo classes *Information Management*, *Advanced Database Management System* and *Human-Computer Interaction* (BSIT 3-A) already exist in production with the student enrolled; for the live demo create a new class named *Demo Class* so that existing evidence is not changed. Passwords are kept by the group and never shown on screen.

Table 5.3. Demo timeline

| Time | Action (Driver) | What the presenter says | Subjects shown |
| --- | --- | --- | --- |
| 0:00–0:45 | Title slide → architecture diagram (Figure 2.3) | Problem, solution, three components and one API | AppDev, IPT2 |
| 0:45–1:45 | A: open dashboard (signed in) → *Create class* "Demo Class", BSIT 3-A, Room 204, Monday 08:00–10:00 → Save | Validation mirrors the server (lengths, time range). The class code is generated in `XXXX-XXXX` form and checked for uniqueness in a transaction. | IM, HCI, ADBMS |
| 1:45–2:30 | A: open *Demo Class* → show invitation link and code; B: show the class already joined | A student joins once with a code; the enrollment document ID is the student's UID, so duplicates are impossible | IM, ADBMS |
| 2:30–3:45 | A: *Start attendance* → QR with countdown. B: open the class → *Scan attendance QR code* → "Attendance recorded: Present". A: attendance sheet shows *Present* | The token is random, 30 seconds, stored only as a hash; the check-in is one transaction | IAS, ADBMS, IPT2 |
| 3:45–4:30 | B: scan the **same** code again → "already recorded". (Optional) show a screenshot of an old QR → "invalid or expired" | Duplicate and replay protection | IAS |
| 4:30–5:15 | A: *End attendance* → absent students created → open *Attendance Log* | Finalization is idempotent and resumable | ADBMS |
| 5:15–6:00 | A: correct a record → confirmation dialog → saved; *Export to Excel* → open the workbook | Audit trail (`correctionHistory`); report per section | IM, HCI |
| 6:00–7:15 | A: switch to Postman → run `04_Security_Negative_Tests`: 401 no token, 403 student on instructor route, 422 invalid payload | Server-side authentication, RBAC and validation | IAS, IPT2 |
| 7:15–8:00 | A: Firestore Console → `classes/…/attendanceSessions/…/records` and `correctionHistory`; Indexes → Exemptions (fallback: Figure 4.4 and 4.5) | The document model and collection-group indexes | ADBMS |
| 8:00–8:45 | A: DevTools → device toolbar 390 px → dashboard; Application → Manifest | Responsive PWA; Nielsen heuristics | HCI, AppDev |
| 8:45–9:30 | Slide: test results (116/116 backend; 49/49 web; Postman 42/42 on production; Lighthouse accessibility 100) + SUS status (not conducted; illustrative scoring only) | Honest evidence | All |
| 9:30–10:00 | Slide: limitations (no location check, Android Google onboarding, no web push) + recommendations | Scope honesty | All |

**Fallbacks**

- **Wi-Fi lags or fails:** switch both devices to the group's phone hotspot (pre-paired). If the deployed backend is unreachable, run local `uvicorn --host 0.0.0.0` and `npm run dev` on the laptop. Camera access in the browser needs HTTPS, so for a local fallback use the Postman check-in below.
- **Serverless cold start:** open `https://attendo-jade.vercel.app/api/health` 3 minutes before the defense; keep a tab open.
- **QR scan fails (glare or brightness):** increase screen brightness, zoom the QR, or rescan; a new code appears every 30 s, so wait for a fresh one.
- **Phone camera or permission problem:** run the Postman `03_Attendance_Lifecycle` check-in with the student token instead and show the same `Present` result.
- **ID token expired (one hour):** sign out and in again, or refresh the token, before the Postman segment; store tokens only in the Postman environment, never on a slide.
- **Everything offline:** present Figures 5.1–5.11 and 4.2–4.6 from the manuscript, which were captured from the live system on December 8.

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
A. We prepared five representative tasks and the System Usability Scale: ten Likert items where odd items score (response − 1), even items (5 − response), and the sum × 2.5 gives 0–100, compared with the benchmark of 68. Because of the time limit we did **not** run the survey with real users; with our instructors' permission the manuscript demonstrates the scoring on clearly labelled simulated data (mean 79.0) and states plainly that this is not a usability finding. What we did measure is accessibility: Lighthouse scored 100 on both portals after we fixed two low-contrast labels it reported, and we verified the layouts at phone, tablet and desktop widths. Running the real SUS study is our first recommendation.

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
A. 116 automated backend tests ran against an in-memory Firestore substitute and all passed. They cover classes, invitations, enrollment, sessions, QR tokens, check-in, finalization, corrections, notifications, authentication boundaries and account deletion. 49 website unit tests ran and all passed, including the student portal's validation tests. The production build succeeds. On the production deployment, the 42-request Postman collection passed all 57 assertions, the Firestore rules denied every unauthorized client access we tried, and Lighthouse scored 100 for accessibility. The 97 Flutter tests were not run because Flutter was not installed on our test workstation; we state that as a limitation.

**Q12. What are the system's limitations, and what would you do next?**
A. First-time Google sign-in in the Android app conflicts with the rule that requires a student number (the web portal collects it first). Check-in does not verify location. The web portal has no push notifications yet. Notification retries need an external scheduler. Next steps: collect the student number before creating the Google profile, add optional location or classroom-network verification, apply `npm audit fix` with regression tests, add rate limiting and a Content Security Policy, and add web push to the student portal.

## 5. Final action list (December 8–9)

1. Write the members' names on the title page blank lines; obtain the instructors' signatures on the approval table if required.
2. Open the DOCX in Word, press Ctrl+A then F9 to refresh the lists, and export the PDF; check page numbers.
3. Thirty minutes before the defense, open `https://attendo-jade.vercel.app/api/health` to warm the serverless function, and sign in both demo accounts.
4. Rehearse the 10-minute script twice with a timer; keep Postman tokens only in the Postman environment.
5. After the defense, delete the demo accounts and classes if the faculty no longer needs them, and delete the local `.env.vercel` file.
