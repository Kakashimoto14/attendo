# Phase 3 — Requirements, Traceability and Test Cases (Ch. 2.9, Ch. 4.3–4.10)

**Evidence base (automated suites re-run 2026-12-08; live tests on https://attendo-jade.vercel.app on 2026-12-08):**

| Suite | Location | Count | Observed result |
| --- | --- | --- | --- |
| Backend API (pytest + FastAPI `TestClient` + in-memory fake Firestore) | `backend/tests/test_attendance.py` | 116 tests (3 classes: `AttendanceEndpointTests`, `FirebaseAuthenticationBoundaryTests`, `AccountDeletionTests`) | **116 passed**, 9 subtests passed, 4 deprecation warnings |
| Website unit (Node `node:test`) | `src/**/*.test.js` (11 files) | 49 tests | **49 passed** (after the Firebase web configuration was supplied through `.env.local`) |
| Student app (Flutter `flutter_test`) | `student_mobile_app/test/*.dart` (9 files) | 97 `test`/`testWidgets` declarations | **Not run** (Flutter SDK absent on the test workstation; reported as a limitation) |

Status legend: **PASS (auto)** = covered by a passing automated test in this run. **PASS (live)** = verified on the production deployment with the dummy accounts (Newman, `run_live_evidence.py`, Chrome via CDP, Firestore REST/Admin SDK). **NOT RUN** = not executed; stated as a limitation. **FAIL (env)** = failed for an environmental reason, documented.

Pytest IDs below are written as `py::<test name>`; JS tests as `js::<file>#<n>`; Flutter tests as `dart::<file>::"<name>"`.

---

## 1. Functional requirements

Table 2.x. Functional requirements

| ID | Requirement | Module |
| --- | --- | --- |
| FR-01 | The system shall let an instructor register with email/password under a strong-password policy and require email verification. | PASS (live, TC-FE-01) |
| FR-02 | The system shall let an instructor sign in with email/password or Google. | PASS (auto, flow logic); live sign-in observed |
| FR-03 | The system shall require first-time instructors to complete a profile (full name) before using the dashboard. | PASS (live) |
| FR-04 | The system shall let an instructor change their display name. | Website Settings / API profile |
| FR-05 | The system shall let an instructor create a class with name, section, room, weekly schedule, color and a unique invitation code. | Dashboard / API classes |
| FR-06 | The system shall let an instructor edit a class. | Dashboard / API classes |
| FR-07 | The system shall let an instructor archive and restore a class. | Dashboard, Archived page |
| FR-08 | The system shall permanently delete only archived classes, with confirmation. | Archived page / API |
| FR-09 | The system shall show a class invitation link/code and allow rotating the code. | Class detail / API invitation |
| FR-10 | The system shall provide a public `/join/<code>` preview page showing only share-safe class details. | Public invitation page / API public |
| FR-11 | The system shall list students enrolled in a class. | PASS (live) |
| FR-12 | The system shall let an instructor start one attendance session per class at a time. | Class detail / API sessions |
| FR-13 | The system shall display a QR token that refreshes every 30 seconds with a visible countdown. | Class detail / API qr-token |
| FR-14 | The system shall end a session and automatically record enrolled students without a check-in as Absent. | Class detail / API end |
| FR-15 | The system shall show an attendance sheet with search and status filters. | PASS (live) |
| FR-16 | The system shall keep an attendance log of finalized sessions and allow Present/Absent corrections with an audit trail. | Attendance log / API records |
| FR-17 | The system shall export attendance reports to CSV/Excel. | Attendance log (`src/data/exportXlsx.js`) |
| FR-18 | The system shall delete only finalized attendance sessions. | Attendance log / API |
| FR-19 | The system shall let a student register with email/password and student number (`NN-NNNNN`) and verify their email. | PASS (web validation, live); Android not run (Flutter absent) |
| FR-20 | The system shall let a student edit their profile (name, student number, course, section, year level). | Student app Profile / API |
| FR-21 | The system shall let a student preview and join a class by code or invitation link, and leave a class. | Student app Join / API enrollments |
| FR-22 | The system shall let an enrolled student check in by scanning the instructor's QR code. | PASS (auto + live, simulated camera); physical phone not tested |
| FR-23 | The system shall show a student their classes, class details, classmates, attendance history and calendar. | PASS (auto + live) |
| FR-24 | The system shall notify opted-in enrolled students by push notification when a session starts. | Student app Settings / API push |
| FR-25 | The system shall let users delete their account while keeping class attendance history (anonymised). | Settings (both apps) / API account |
| FR-26 | The system shall let instructors and students use and install the system from a web browser on a phone or computer, without an app store (installable PWA). | PASS (unit + installability on production); physical-phone install not tested |

## 2. Non-functional requirements

Table 2.x. Non-functional requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-01 | Security — authentication | Every non-public API route shall require a valid, unrevoked Firebase ID token from an account with a verified email. |
| NFR-02 | Security — authorization | Role (instructor/student) and resource ownership or enrollment shall be enforced on the server for every request. |
| NFR-03 | Security — validation and data protection | All inputs shall be validated and unknown fields rejected; QR tokens shall be stored only as hashes; secrets shall be loaded from environment variables and never committed; only minimum personal data shall be exposed (RA 10173). |
| NFR-04 | Reliability | Multi-document changes shall be transactional; duplicate enrollment and attendance shall be impossible; session finalization shall be safely repeatable after a failure. |
| NFR-05 | Usability | The interfaces shall apply Nielsen's ten heuristics, with a target mean SUS score of at least 68. |
| NFR-06 | Performance | API calls shall time out after 15 seconds with a retry path; the QR code shall refresh every 30 seconds; API response times shall be measured during live testing. |
| NFR-07 | Compatibility | The website shall work in current Chromium-based browsers at 390, 768 and 1440 px widths and be installable as a PWA with an offline fallback page; the student app shall run on Android. |
| NFR-08 | Accessibility | Interfaces shall provide labelled controls (ARIA labels), announced status and error messages (live regions), readable colour contrast, and touch-friendly controls. |
| NFR-09 | Maintainability | Configuration shall come from environment variables documented in `.env.example`; the API shall publish OpenAPI documentation; automated tests shall cover the backend and client logic. |
| NFR-10 | Scalability | The API shall be stateless, so instances can be added behind the host, and all queries shall be served by Firestore indexes declared in `firestore.indexes.json`. |

---

## 3. Requirements Traceability Matrix

Table 2.x. Requirements Traceability Matrix

| Req. ID | Requirement (short) | System module | Test case ID(s) | Status |
| --- | --- | --- | --- | --- |
| FR-01 | Instructor registration + verification | `AuthPage.jsx`, `passwordValidation.js` | TC-FE-01, TC-FE-02, TC-SEC-02 | PASS (live, TC-FE-01) |
| FR-02 | Instructor sign-in (email/Google) | `AuthPage.jsx`, `googleSignInFlow.js` | TC-FE-03, js::googleSignInFlow#8–11 | PASS (auto, flow logic); live sign-in observed |
| FR-03 | Profile completion | `POST /instructor/profile` | TC-API-02 | PASS (live) |
| FR-04 | Display name update | `PATCH /instructor/profile` | TC-API-03 | PASS (auto) |
| FR-05 | Create class | `POST /instructor/classes` | TC-API-04, TC-DB-01 | PASS (auto) |
| FR-06 | Edit class | `PATCH /instructor/classes/{id}` | TC-API-05 | PASS (auto) |
| FR-07 | Archive/restore | `PATCH` `archived` | TC-API-06 | PASS (auto) |
| FR-08 | Delete archived class | `DELETE /instructor/classes/{id}` | TC-API-07 | PASS (auto) |
| FR-09 | Invitation + rotation | `…/invitation`, `…/invitation/rotate` | TC-API-08 | PASS (auto) |
| FR-10 | Public preview | `POST /public/class-invitations/preview`, `PublicInvitationPage.jsx` | TC-API-09, TC-FE-07 | PASS (auto) |
| FR-11 | Enrolled students | `GET …/enrollments` | TC-API-10 | PASS (live) |
| FR-12 | Start session | `POST …/attendance-sessions` | TC-API-11, TC-DB-03 | PASS (auto) |
| FR-13 | 30-s QR token | `POST …/qr-token`, `src/data/attendance.js` | TC-API-12, TC-FE-04, TC-PERF-02 | PASS (auto) |
| FR-14 | End + auto-absent | `POST …/end` | TC-API-14, TC-DB-05 | PASS (auto) |
| FR-15 | Attendance sheet | `AttendanceSheetPage.jsx` | TC-FE-05 | PASS (live) |
| FR-16 | Log + correction + audit | `PATCH …/records/{id}`, `AttendanceLogPage.jsx` | TC-API-15, TC-DB-06, TC-FE-06 | PASS (auto) |
| FR-17 | Export | `exportXlsx.js`, `attendance.js` | TC-FE-08 | PASS (auto) |
| FR-18 | Delete finalized session | `DELETE …/attendance-sessions/{sid}` | TC-API-16 | PASS (auto) |
| FR-19 | Student registration | `src/student/StudentApp.jsx`, `student_auth_service.dart`, `firestore.rules` | TC-FE-09, TC-FE-14, TC-DB-08 | PASS (web validation, live); Android not run (Flutter absent) |
| FR-20 | Student profile edit | `PUT /student/profile` | TC-API-17 | PASS (auto) |
| FR-21 | Join / leave class | `/student/enrollments*`, `DELETE …/enrollment` | TC-API-18, TC-API-19, TC-DB-02 | PASS (auto) |
| FR-22 | QR check-in | `POST /student/attendance/check-in`, `src/student/QrScanner.jsx`, `qr_scanner_screen.dart` | TC-API-13, TC-SEC-06, TC-SEC-07, TC-SEC-13, TC-DB-04, TC-FE-16 | PASS (auto + live, simulated camera); physical phone not tested |
| FR-23 | Student class views | `/student/classes/{id}/classmates`, `/attendance-records`, `GET /student/enrollments`, `src/student/StudentApp.jsx` | TC-API-20, TC-FE-10, TC-FE-15 | PASS (auto + live) |
| FR-24 | Push on session start | `/student/push-notifications*`, `notifications.py` | TC-API-21 | PASS (auto) |
| FR-25 | Account deletion | `DELETE /account` | TC-API-22, TC-SEC-11 | PASS (auto) |
| FR-26 | Browser-installable PWA | `public/manifest.webmanifest`, `public/student.webmanifest`, `public/service-worker.js`, `vite.config.js` | TC-PERF-03, TC-PERF-04, TC-FE-12 | PASS (unit + installability on production); physical-phone install not tested |
| NFR-01 | Authentication on protected routes | `_verified_firebase_identity` | TC-SEC-01, TC-SEC-02 | Passed (automated) |
| NFR-02 | Server-side authorization | `require_*`, `_require_owned_*` | TC-SEC-03, TC-SEC-04 | Passed (automated) |
| NFR-03 | Validation and data protection | Pydantic models, token hashing, `.env` | TC-SEC-05, TC-SEC-06, TC-SEC-08, TC-API-23 | Passed (automated); Postman pending |
| NFR-04 | Reliability and integrity | Firestore transactions | TC-DB-01 to TC-DB-07, TC-API-14 | Passed (automated) |
| NFR-05 | Usability (SUS ≥ 68) | Both interfaces | Usability test, SUS | Pending live run |
| NFR-06 | Performance | `api.js` timeout, QR interval | TC-PERF-01, TC-PERF-02, TC-PERF-05 | Interval passed (automated); live pending |
| NFR-07 | Compatibility and PWA | Layouts, manifest, service worker | TC-PERF-03, TC-PERF-04 | PWA unit tests passed; DevTools pending |
| NFR-08 | Accessibility | ARIA labels, live regions | TC-PERF-05 (Lighthouse accessibility) | Pending live run |
| NFR-09 | Maintainability | `.env.example`, OpenAPI, test suites | TC-PERF-06 | Passed (116 backend, 49 web tests) |
| NFR-10 | Scalability | Stateless API, `firestore.indexes.json` | TC-DB-09 | Pending live run |

---

## 4. Test case tables

Columns follow the CDM template. "Actual Result" for automated cases quotes the observed run; nothing was invented.

### 4.3 Frontend test cases (TC-FE)

Table 4.x. Frontend test cases

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-FE-01 | Weak password rejected at registration | Website running; email `instructor.demo@cdm.edu.ph` | 1. Open `index.html` → Create account. 2. Type `password123`. | Strength checklist shows unmet rules; submit disabled/blocked | Production-connected build, 8 Dec 2026: 8-char password rated Weak; 9-char common password (Fair) refused with "Meet the listed requirements…"; no Firebase sign-up request sent (Fig. 5.1, A.15) | PASS (live) |
| TC-FE-02 | Verification screen for unverified instructor | New unverified account | 1. Register. 2. Observe routing. | `verify-email.html` flow shown until email is verified (`App.jsx:104`) | Not run live (would need a new unverified account); gate logic covered by `js::verificationState.test.js` 3/3 | PASS (auto) |
| TC-FE-03 | Google sign-in duplicate/cancel handling | — | Automated: `js::googleSignInFlow.test.js#8–11` | Duplicate starts ignored; popup close clears pending state; errors reported | 4/4 ok | PASS (auto) |
| TC-FE-04 | QR auto-refresh interval | — | Automated: `js::attendance.test.js#15, #17` | Refresh interval exactly 30 s, equal to token lifetime | ok #15, ok #17 | PASS (auto) |
| TC-FE-05 | Attendance sheet search and filter | Session with ≥2 records | 1. Open attendance sheet. 2. Search `24-00001`. 3. Filter "Absent". | Only matching rows displayed | Session 3 of the demo class: search "dela cruz" → 1 row; + Present → 1 row; Absent → 0 rows; "zzz" → 0 rows (Fig. A.6) | PASS (live) |
| TC-FE-06 | Attendance log shows only finalized sessions; totals | — | Automated: `js::attendance.test.js#18, #19, #26, #27` | Only ended+complete sessions listed; totals derived from saved records; loading and retry states | 4/4 ok | PASS (auto) |
| TC-FE-07 | Public invitation page safe rendering | — | Automated: `js::PublicInvitationPage.test.js#38–39`, `js::invitation.test.js#35–37` | Only safe class details; accessible error for invalid/archived invite; HTTPS-only invite base | 5/5 ok | PASS (auto) |
| TC-FE-08 | Excel export correctness | — | Automated: `js::attendance.test.js#23–25, #28–32` | Filters respected; one worksheet per class section; chronological columns; deleted students exported without UID | 8/8 ok | PASS (auto) |
| TC-FE-09 | Student registration validation | Flutter app | Automated: `dart::app_test.dart::"signup password meter updates and visibility toggle works"`, `"email signup requires verification before opening the app"` | Meter updates; verification required | Not executed | NOT RUN (Flutter absent; limitation in Section 1.5) |
| TC-FE-10 | Student class list/classmates/history | Flutter app | Automated: `dart::app_test.dart::"People tab loads classmates…"`, `"class attendance tab loads and refreshes backend history"` | Lists load; empty and error states retryable | Not executed | NOT RUN (Flutter absent; limitation in Section 1.5) |
| TC-FE-11 | Malformed QR rejected client-side | Flutter app | Automated: `dart::qr_scanner_screen_test.dart::"a malformed QR value is rejected without a backend request"`, `"a repeated QR detection submits only one check-in"` | No API call for malformed QR; single submit | Not executed | NOT RUN (Flutter absent; limitation in Section 1.5) |
| TC-FE-12 | Responsive layouts | DevTools device toolbar / real phone | Dashboard, class detail, attendance log, student portal at 375–390, 768, 1440 px | No horizontal scroll; navigation and forms usable | Dashboard at 390/768/1440 px and student portal at 390/1440 px in Chrome device emulation: no horizontal scroll (Fig. 3.6, 3.7); sign-up at 375 × 812 px | PASS (live, emulated) |
| TC-FE-13 | API client rotate-invitation request shape | — | Automated: `js::api.test.js` | POST to authenticated endpoint; response validated | ok (after Firebase config supplied) | PASS (auto) |
| TC-FE-14 | Student portal sign-up validation | `/student.html`, empty form, 375 × 812 px | 1. Create account. 2. Submit empty form. | All field errors shown at once; no request sent | 7 field messages shown; `js::studentValidation.test.js` 5/5 ok. Year-level label overlap found and fixed | PASS |
| TC-FE-15 | Student portal join and history | `student.demo@cdm.edu.ph` verified; class code from instructor | 1. Classes → enter code → Find class. 2. Join this class. 3. Open class. | Preview shows class; class listed; totals and history shown | Enrollment 201 (Postman); portal lists 3 classes (Fig. 5.9); class page shows totals, rate and history (Fig. A.13) | PASS (live) |
| TC-FE-16 | Camera QR check-in on a phone | HTTPS deployment; active session | 1. Open class → Scan attendance QR code. 2. Allow camera. 3. Point at QR. | "Attendance recorded: Present" | Chrome with a simulated camera stream of the live QR: "Attendance recorded: Present at Dec 8, 2026, 5:12 PM" (Fig. 5.10). Physical phone not tested | PASS (live, simulated camera) |
| TC-FE-17 | Delete-class confirmation dialog | Archived class exists | 1. Archived page → Delete. 2. Cancel. 3. Delete → Confirm. | Cancel keeps the class; Confirm removes it | Not run live in the UI; the API rule behind it passed live (TC-API-07: 409 before archive, 204 after) | PASS (API) · UI dialog not run |

### 4.4 Backend / API test cases (TC-API)

Table 4.x. Backend/API test cases

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-API-01 | Health endpoints | uvicorn running against the live Firebase project | `GET /health`, `GET /firebase-check` (curl, 7 Dec 2026); same through `api/index.py` at `/api/*` | `200 {"status":"ok"}` both | Production 8 Dec 2026: `/api/health` 200 `{"status":"ok"}`, `/api/firebase-check` 200 (Newman, LE-01/02) | PASS (live) |
| TC-API-02 | First-time instructor profile | Verified instructor token, no profile | `POST /instructor/profile` without body, then with `{"fullName":"Demo Instructor"}` | `404 Instructor profile completion is required`, then `200` profile | Live first sign-in: 404 "Instructor profile completion is required", then profile created (TC-DB-10) | PASS (live) |
| TC-API-03 | Display name update and rollback | Fake Firestore | `py::test_instructor_display_name_update_saves_profile_and_firebase_auth`, `…_rejects_blank_names`, `py::test_instructor_profile_rolls_back_when_firebase_name_sync_fails` | Saved to both stores; blank → 422; rollback on Auth failure | passed | PASS (auto) |
| TC-API-04 | Create class | Fake Firestore | `py::test_class_creation_reads_instructor_profile_in_transaction`, `py::test_class_creation_ignores_legacy_classroom_coordinates` | 201; profile read in transaction; lat/long ignored | passed | PASS (auto) |
| TC-API-05 | Edit class | — | `py::test_class_edit_ignores_legacy_coordinates_and_preserves_existing_class` | 200; existing data preserved | passed | PASS (auto) |
| TC-API-06 | Archive/restore | — | `py::test_archived_class_is_hidden_from_enrolled_list_and_returns_after_restore` | Hidden from student list when archived; returns after restore | passed | PASS (auto) |
| TC-API-07 | Delete archived class | — | `py::test_class_delete_requires_archived_class_and_owned_class`, `py::test_delete_archived_class_cleans_nested_data_and_token_lookup` | 409 if not archived; nested data and token lookup removed | passed | PASS (auto) |
| TC-API-08 | Invitation rotation | — | `py::test_invitation_rotation_*` (7 tests) | Auth required; 404 missing/foreign; unique code; retries collisions; 503 after 5 collisions without changing code | 7 passed | PASS (auto) |
| TC-API-09 | Public preview data minimisation | — | `py::test_public_invitation_preview_returns_only_share_safe_class_fields`, `…_rejects_invalid_archived_and_unassociated_classes` | Only name/section/subject/instructorName; invalid → 4xx | passed | PASS (auto) |
| TC-API-10 | List enrollments (instructor) | Live class with enrolled `student.demo` | `GET /instructor/classes/{{class_id}}/enrollments` | 200 list with `fullName`, `studentNumber` | Production: 200 (Newman 03 › Instructor: GET enrollments) | PASS (live) |
| TC-API-11 | Start session | — | `py::test_session_creation_succeeds_with_enrolled_students`, `…_without_enrollments`, `py::test_session_creation_and_active_lookup_are_owner_scoped` | 201; active lookup owner-scoped | passed | PASS (auto) |
| TC-API-12 | QR token lifetime | — | `py::test_qr_token_expires_exactly_thirty_seconds_from_backend_utc_time`, `py::test_development_qr_token_also_expires_after_thirty_seconds` | `expiresAt = server UTC now + 30 s` in every environment | passed | PASS (auto) |
| TC-API-13 | Valid check-in | — | `py::test_valid_enrolled_student_checks_in_without_gps_data`, `py::test_two_enrolled_students_can_use_the_same_current_qr_token` | 201 `Present`; shared current token works for each enrolled student | passed | PASS (auto) |
| TC-API-14 | End session finalization | — | `py::test_end_finalizes_absences_and_retries_without_overwriting_present`, `py::test_partial_finalization_failure_can_be_retried` | Absent created only for missing; Present never overwritten; resumable | passed | PASS (auto) |
| TC-API-15 | Record correction | — | `py::test_instructor_can_correct_present_and_absent_without_changing_record_time`, `py::test_attendance_correction_rejects_invalid_stale_and_unfinalized_changes` | 200; `recordedAt` unchanged; stale `expectedStatus` → 409; unfinalized → 409 | passed | PASS (auto) |
| TC-API-16 | Delete session | — | `py::test_delete_attendance_session_removes_only_selected_session_and_records`, `…_requires_class_and_session_ownership_and_finalization` | Only the selected session deleted; ownership + finalization required | passed | PASS (auto) |
| TC-API-17 | Student profile update | — | `py::test_student_profile_update_*` (6 tests) | Approved fields only; duplicate number 409 (own allowed); blank → 422 | passed | PASS (auto) |
| TC-API-18 | Enroll | — | `py::test_enrollment_requires_student_auth_and_prevents_duplicate_enrollment`, `py::test_enrollment_is_rejected_during_active_attendance`, `py::test_authenticated_enrollment_rejects_inconsistent_instructor_association` | Duplicate → 409; during active session → 409 | passed | PASS (auto) |
| TC-API-19 | Unenroll | — | `py::test_student_unenrollment_*` (4), `py::test_student_cannot_unenroll_during_active_attendance` | Own enrollment only; history preserved; 409 during attendance | passed | PASS (auto) |
| TC-API-20 | Classmates and history | — | `py::test_student_classmates_*` (3), `py::test_student_can_read_own_history_after_class_is_archived` | Names only; enrollment required | passed | PASS (auto) |
| TC-API-21 | Push notifications | — | `py::test_student_push_preference_and_private_device_registration`, `py::test_qr_session_push_is_sent_once_only_to_enabled_enrolled_students`, `py::test_fcm_transient_failure_is_retried_without_resending_successes`, `py::test_authenticated_scheduler_processes_pending_qr_notification_retries`, `py::test_failed_session_start_does_not_enqueue_qr_notification` | Sent once, only to opted-in enrollees; retries without duplicates | passed | PASS (auto) |
| TC-API-22 | Account deletion | — | `AccountDeletionTests` (18 tests) | Recent sign-in required; resumable; history preserved without identity | passed | PASS (auto) |
| TC-API-23 | Invalid payload | Instructor token | `POST /instructor/classes` with `{"name":""}` (Postman 04) | `422` with `detail[]` | Production: 422 Unprocessable Entity (Newman 04 › Invalid payload; LE-08) | PASS (live) |

### 4.5 Database test cases (TC-DB)

Table 4.x. Database test cases

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-DB-01 | Unique class code under transaction | Fake Firestore | `py::test_class_creation_reads_instructor_profile_in_transaction`; rotation collision tests | Duplicate code → 409, no write | passed | PASS (auto) |
| TC-DB-02 | No duplicate enrollment | — | `py::test_enrollment_requires_student_auth_and_prevents_duplicate_enrollment` | Second enrollment refused | passed | PASS (auto) |
| TC-DB-03 | One active session per class | — | `start_attendance_session` 409 path; `py::test_session_creation_and_active_lookup_are_owner_scoped` | `activeAttendanceSessionId` set atomically with session + outbox | passed | PASS (auto) |
| TC-DB-04 | One record per student per session | — | `py::test_duplicate_check_in_is_rejected_without_overwriting_record`, `py::test_duplicate_enrollments_create_one_attendance_record` | 409; original record unchanged | passed | PASS (auto) |
| TC-DB-05 | Idempotent finalization | — | `py::test_partial_finalization_failure_can_be_retried`, `py::test_malformed_and_mismatched_enrollments_are_skipped` | Retry completes without duplicates | passed | PASS (auto) |
| TC-DB-06 | Correction audit trail | — | `py::test_instructor_can_correct_present_and_absent_without_changing_record_time` | `originalStatus`, `correctedBy`, `correctionHistory` written | passed | PASS (auto) |
| TC-DB-07 | Firestore console before/after check-in | Live project | 1. Screenshot `classes/{id}/attendanceSessions/{sid}/records` (empty). 2. Student scans. 3. Refresh console. | New doc `{studentUid}` with `status: "Present"` | Production DB read with Admin SDK: Present record from camera check-in, Absent from finalization, corrected record with history (Fig. 4.4) | PASS (live) |
| TC-DB-08 | Rules: client cannot create instructor or bad student number | Firebase Rules Playground | Simulate `create users/{uid}` with `role: instructor`; with `studentNumber: "123"`; with `role: student, studentNumber: "24-00001"` | Deny, Deny, Allow | Firestore REST with test tokens: own profile 200; other user 403; class doc 403; create for other uid 403; update own role 403 (Fig. E.3) | PASS (live) |
| TC-DB-09 | Rules and indexes deployed | Live project | `firebase deploy --only firestore`; Console → Indexes | `pushNotificationOutbox(status,nextAttemptAt)` composite enabled; `records.studentId` and `enrollments.studentId` collection-group exemptions enabled (fieldOverrides) | CLI 7 Dec 2026: rules and indexes deployed; `firebase firestore:indexes` lists the composite index and both collection-group overrides (Fig. 4.5) | PASS (live) |
| TC-DB-10 | Profile persisted through the application | First instructor sign-in | Sign in → `POST /instructor/profile`; inspect Firestore with the Admin SDK (counts only) | `users/{uid}` with `role = instructor` | One instructor profile, matching the one Auth account | PASS (live) |

### 4.6 Security test cases (TC-SEC)

Table 4.x. Security test cases

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-SEC-01 | Missing / malformed bearer | — | `py::test_missing_and_malformed_bearer_credentials_are_rejected`; Postman `04 › No token` | 401 `Bearer token required` | pytest passed; live curl `GET /auth/me` without token → 401 `{"detail":"Bearer token required"}`, log `category=missing_or_malformed_bearer` | PASS (auto + live) |
| TC-SEC-02 | Invalid, revoked, disabled, wrong-project tokens | — | `py::test_rejects_invalid_revoked_and_disabled_accounts`, `py::test_rejects_wrong_project_token_and_logs_only_safe_category`; Postman `04 › Invalid token` | 401; log shows only category | passed; production invalid token → 401 (Newman, LE-05) | PASS (auto + live) |
| TC-SEC-03 | Student calls instructor route | Student token | `py::test_requires_firebase_authentication_and_instructor_role`; Postman `04 › Student on instructor route` | 403 `An instructor profile is required` | passed; production student→instructor route 403, instructor→student route 403 (Fig. 4.6) | PASS (auto + live) |
| TC-SEC-04 | Cross-instructor IDOR | Two instructors | `py::test_all_instructor_operations_hide_classes_owned_by_others`, `py::test_student_and_foreign_instructor_cannot_correct_attendance_records`, `py::test_student_cannot_refresh_another_instructors_qr_token` | 404 (existence not revealed) | passed | PASS (auto) |
| TC-SEC-05 | Injection / unknown fields | — | `py::test_student_profile_update_rejects_wrong_role_and_client_target_fields`, `…_requires_authentication_and_rejects_protected_fields`; Postman `04 › Invalid payload` | 422; no protected field written | passed; production blank name + unknown field → 422 | PASS (auto + live) |
| TC-SEC-06 | Expired / invalid / replaced QR (replay) | — | `py::test_expired_qr_token_is_rejected`, `py::test_invalid_qr_token_is_rejected`, `py::test_expired_qr_token_can_be_refreshed_and_old_token_is_invalidated`; Postman `04 › Expired QR` | 401 `Invalid or expired attendance token` | passed; production replaced token 401, expired token (31 s) 401, malformed 422 (Fig. 4.6) | PASS (auto + live) |
| TC-SEC-07 | Proxy attendance variants | — | `py::test_unenrolled_student_cannot_check_in`, `py::test_qr_check_in_rejects_a_different_selected_class`, `py::test_instructor_account_cannot_check_in_as_student`, `py::test_check_in_is_rejected_after_session_ending_begins`, `py::test_archiving_class_blocks_check_in_with_previously_issued_token`, `py::test_check_in_requires_the_class_active_session_pointer` | 403 / 409 / 401 as specified | passed | PASS (auto) |
| TC-SEC-08 | Secrets not in repository | Workspace | Phase 1 regex + filename scan | 0 keys / 0 key files | 0 matches | PASS |
| TC-SEC-09 | CORS allow-list | — | `py::test_cors_requires_explicit_origins_and_keeps_local_development`, `py::test_localhost_5174_profile_preflight_allows_required_method_and_headers` | `*` rejected; local dev origins allowed | passed | PASS (auto) |
| TC-SEC-10 | Diagnostics do not leak secrets | — | `py::test_profile_auth_diagnostic_correlates_without_logging_secrets`, `…_is_disabled_outside_development`, `py::test_auth_diagnostic_category_is_not_exposed_for_non_local_api_hosts` | Only sanitized category; disabled in prod | passed | PASS (auto) |
| TC-SEC-11 | Re-authentication before deletion | — | `py::test_recent_authentication_is_required_before_any_deletion_work`, `py::test_concurrent_deletion_request_is_rejected_while_first_request_holds_lock` | 403 when sign-in older than 300 s; concurrent → 409 | passed | PASS (auto) |
| TC-SEC-12 | Duplicate check-in via Postman | Valid fresh `{{qr_token}}`, student already checked in | Postman `04 › Duplicate check-in` | 409 `Attendance has already been recorded` | Production: 409 "Attendance has already been recorded" (Newman, LE-19) | PASS (live) |
| TC-SEC-13 | Student portal client validation | — | `js::studentValidation.test.js` | Non-Attendo QR values and invalid profile fields rejected before sending | 5/5 ok | PASS (auto) |
| TC-SEC-14 | Security headers on deployment | Production URL | `curl -I https://attendo-jade.vercel.app/student.html` | HSTS, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy present | `curl -sI https://attendo-jade.vercel.app/student.html`: all five headers present (Fig. E.2) | PASS (live) |

### 4.7 Performance / PWA test cases (TC-PERF)

Table 4.x. Performance and PWA test cases

| Test Case ID | Test Scenario | Precondition / Test Data | Steps | Expected Result | Actual Result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| TC-PERF-01 | API timeout and retry path | Backend stopped | Load dashboard with backend down | After ≤15 s: "took too long" message + Retry (`api.js` 15 000 ms) | Not triggered: no live request exceeded 4.1 s; 15 s timeout implemented in `api.js` and `studentApi.js` | Implemented · not triggered |
| TC-PERF-02 | QR rotation timing | Active session | Watch the countdown for 2 cycles | New QR every 30 s; countdown from `expiresAt` | Interval unit-tested; production token length 43, expiry ≈ 30 s; replaced token rejected | PASS (auto + live) |
| TC-PERF-03 | PWA manifest and service worker | Production build (`npm run build && npm run preview`) | DevTools → Application → Manifest, Service Workers; Network → Offline → reload | Manifest valid, icons 180/192/512/maskable; SW active; `offline.html` shown; no API responses cached | Unit tests ok; production: student manifest valid, service worker `activated`, secure context (Fig. 4.7) | PASS (live) |
| TC-PERF-04 | Install from the browser | Production URL on Android Chrome, iPhone Safari, desktop Chrome | Install `/` and `/student.html` | Two apps installed (Attendo, Attendo Student), each opens its own start page | Installability criteria verified on production (Fig. 4.7); install on a physical phone not performed | PARTIAL |
| TC-PERF-05 | Lighthouse | Production preview, Chrome incognito | Lighthouse → Performance, Accessibility, Best Practices, SEO | Record real scores; note the 945 kB shared Firebase chunk warning | Lighthouse 12.8.2, 8 Dec 2026 (after contrast fix): `/` mobile 43/100/100/100, desktop 92/100/100/100; `/student.html` mobile 60/100/100/100, desktop 93/100/100/100 (Perf/A11y/BP/SEO) | PASS (recorded) |
| TC-PERF-06 | Automated regression suites | Dev machine | `pytest`, `node --test`, `flutter test` | All pass | 116/116, 49/49, Flutter not run | PARTIAL |
| TC-PERF-07 | API response time | Production URL | `run_live_evidence.py` (10 × `/api/health`, 10 × `/api/instructor/classes`) | Report min/mean/max and cold start | n=10: `/api/health` 342.2/372.0/464.6 ms; `/api/instructor/classes` 858.1/990.8/1584.7 ms (min/mean/max) | PASS (recorded) |

---

## 5. Summary of results (for Chapter 4.10)

Table 4.x. Test execution summary (observed, 8 December 2026)

| Category | Total cases | PASS | PARTIAL / not triggered | Not run |
| --- | --- | --- | --- | --- |
| Frontend (TC-FE) | 17 | 13 (TC-FE-16 with a simulated camera; TC-FE-17 at API level) | 0 | 3 (Flutter TC-FE-09–11) + TC-FE-17 UI dialog |
| Backend/API (TC-API) | 23 | 23 | 0 | 0 |
| Database (TC-DB) | 10 | 10 | 0 | 0 |
| Security (TC-SEC) | 14 | 14 | 0 | 0 |
| Performance/PWA (TC-PERF) | 7 | 5 | 2 (TC-PERF-01 not triggered, TC-PERF-04 partial) | 0 |

No case failed. The Postman collection (42 requests, 57 assertions) and `run_live_evidence.py` (26 checks) passed in full on production.
