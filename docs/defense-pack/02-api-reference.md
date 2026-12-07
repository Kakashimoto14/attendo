# Phase 2 — API Reference (Chapter 3.6.2 and Appendix B)

**Source of truth:** `backend/main.py` (36 route decorators, confirmed by `grep -cE "^@app\." main.py` → `36`) and `backend/notifications.py`. Request bodies are the Pydantic models in `backend/main.py` lines 357–638. Status codes were extracted by walking every `HTTPException` raised by each route and the helpers it calls (AST scan), not guessed.

Base URL (local): `http://127.0.0.1:8000`. Interactive OpenAPI docs: `/docs` (Swagger UI) and `/redoc`, generated automatically by FastAPI (`app = FastAPI()` at line 640 — default docs are not disabled).

---

## 1. Authentication and authorization model

| Dependency | Defined at | What it enforces |
| --- | --- | --- |
| `bearer_scheme = HTTPBearer(auto_error=False)` | `main.py:683` | Reads `Authorization: Bearer <Firebase ID token>` |
| `_verified_firebase_identity()` | `main.py:813` | `auth.verify_id_token` (signature, audience, expiry, revocation); user exists and is not disabled; `auth_time` present and not older than `tokens_valid_after`; email verified → else **401** / **403** / **503** |
| `require_instructor()` | `main.py:948` | Verified identity **and** `users/{uid}.role == "instructor"` **and** not `deletionStatus == "pending"` → else **403** |
| `require_student()` | `main.py:981` | Verified identity **and** `users/{uid}.role == "student"` **and** not pending deletion → else **403** |
| `_require_owned_class()` | `main.py:175` | `classes/{id}.instructorId == caller uid` → else **404 "Class not found"** (does not reveal existence) |
| `_require_owned_attendance_session()` | `main.py:182` | Session `classId` and `instructorId` match → else **404** |
| `require_notification_scheduler()` | `main.py:1192` | Header `X-Attendo-Scheduler-Secret` compared with `hmac.compare_digest` → **401** / **503** if unconfigured |

**Common errors for every authenticated route** (from the dependencies above, so not repeated per row):

- `401` — `Bearer token required` (no header), `Invalid or expired Firebase ID token`, `Firebase account not found`; response carries `WWW-Authenticate: Bearer`.
- `403` — `A verified email address is required`; `An instructor profile is required` / `A student profile is required` (wrong role); `Account deletion is in progress`.
- `422` — FastAPI/Pydantic validation error (wrong type, pattern, length, unknown field: every request model uses `extra="forbid"`).
- `503` — Firebase Authentication or Firestore unavailable (`GoogleAPICallError`, `CertificateFetchError`).

Path parameters `class_id`, `session_id`, `record_id` are all declared `Path(min_length=1, max_length=150, pattern=r"^[^/]+$")` (rejects `/` → prevents Firestore path traversal) → `422` on violation.

---

## 2. Endpoint table (all 36)

Table 3.x. Attendo REST API endpoints

### 2.1 System / health (3)

| # | Method | Path | Purpose | Auth | Role | Request | Response & status codes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | GET | `/health` | Liveness probe (no Firebase call) | No | Public | — | `200 {"status":"ok"}` |
| 2 | GET | `/firebase-check` | Firestore connectivity probe (reads `_health` collection, limit 1) | No | Public | — | `200 {"status":"ok"}`; `503 Service temporarily unavailable` |
| 3 | POST | `/internal/notifications/run-scheduler` | Process pending push-notification outbox events (max 100 per call) | Shared secret header | Scheduler | Header `X-Attendo-Scheduler-Secret` | `200 {"eventsDelivered": <int>}`; `401 Scheduler authentication failed`; `503 Notification scheduler is not configured` / `Notification delivery is temporarily unavailable` |

### 2.2 Account / instructor profile (5)

| # | Method | Path | Purpose | Auth | Role | Request | Response & status codes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 4 | GET | `/auth/me` | Return the signed-in instructor identity | Yes | Instructor | — | `200 {"uid","email"}` |
| 5 | POST | `/instructor/profile` | Load the instructor profile, or create it when a body is sent (first-time setup) | Yes (verified Firebase identity; no role yet) | Any verified user | Optional `InstructorProfileCompletion {fullName: 1–120 chars, trimmed, not blank}` | `200` stored profile document (`uid, fullName, email, role, photoURL, createdAt, updatedAt`); `403 A student profile already exists for this account`; `404 Instructor profile completion is required` (no body and no profile); `409 An incompatible profile already exists`; `503` |
| 6 | PATCH | `/instructor/profile` | Change instructor display name (Firestore + Firebase Auth, with rollback on Auth failure) | Yes | Instructor | `InstructorProfileUpdate {fullName: 1–120}` | `200 {"fullName","role":"instructor"}`; `403`; `503 The display name could not be synchronized with Firebase Authentication` |
| 7 | DELETE | `/account` | Delete the caller's account (instructor or student) with journaled cleanup | Yes (verified identity; sign-in within the last 300 s) | Instructor or Student | — | `204`; `403 Recent authentication is required. Sign in again to delete your account.`; `409` deletion already in progress / cannot be resumed; `500` invalid deletion task; `503` retryable |
| 8 | POST | `/student/profile/email-sync` | Copy the verified Firebase Auth email into `users/{uid}.email` | Yes | Student | — | `200 {"email"}`; `401 Firebase account not found`; `403 A verified email address is required before synchronization`; `503` |

### 2.3 Instructor — classes and invitations (7)

| # | Method | Path | Purpose | Auth | Role | Request | Response & status codes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 9 | GET | `/instructor/classes` | List classes where `instructorId == uid` | Yes | Instructor | — | `200 [class…]`; `503` |
| 10 | POST | `/instructor/classes` | Create a class (transaction checks unique code) | Yes | Instructor | `ClassFields` (see §3) | `201 {…class, id}`; `403` account deleting; `409 Class code is already in use`; `503` (incl. invalid server timezone) |
| 11 | PATCH | `/instructor/classes/{class_id}` | Edit / archive / restore a class | Yes | Instructor (owner) | `ClassPatch` (≥1 field, no nulls) | `200 {…class}`; `404 Class not found`; `409 Class code is already in use`; `503` |
| 12 | DELETE | `/instructor/classes/{class_id}` | Permanently delete an **archived** class | Yes | Instructor (owner) | — | `204`; `404`; `409 Only archived classes can be permanently deleted` / `A class with attendance in progress cannot be deleted`; `503` |
| 13 | GET | `/instructor/classes/{class_id}/invitation` | Get class code + invitation URL | Yes | Instructor (owner) | — | `200 {classId, code, invitationUrl, archived}`; `404`; `503` |
| 14 | POST | `/instructor/classes/{class_id}/invitation/rotate` | Generate a new `XXXX-XXXX` code (`secrets.choice`, alphabet without 0/O/1/I) | Yes | Instructor (owner) | — | `200`; `404`; `503 Unable to generate a unique class invitation code` |
| 15 | GET | `/instructor/classes/{class_id}/enrollments` | List enrolled students (`id, studentId, fullName, studentNumber, …`) | Yes | Instructor (owner) | — | `200 [...]`; `404`; `503` |

### 2.4 Instructor — attendance sessions and records (8)

| # | Method | Path | Purpose | Auth | Role | Request | Response & status codes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 16 | POST | `/instructor/classes/{class_id}/attendance-sessions` | Start a session (transaction) + write push outbox event | Yes | Instructor (owner) | — | `201 AttendanceSessionResponse`; `404`; `409 Archived classes cannot start attendance sessions` / `An attendance session is active or being finalized` / `An enrolled student account is being deleted`; `503` |
| 17 | GET | `/instructor/classes/{class_id}/attendance-sessions` | List sessions of a class | Yes | Instructor (owner) | — | `200 [AttendanceSessionResponse]`; `404`; `503` |
| 18 | GET | `/instructor/classes/{class_id}/attendance-sessions/active` | Get the active session or `null` | Yes | Instructor (owner) | — | `200 AttendanceSessionResponse \| null`; `404`; `503` |
| 19 | POST | `/instructor/classes/{class_id}/attendance-sessions/{session_id}/qr-token` | Issue a new 30-second QR token (old token lookup deleted) | Yes | Instructor (owner) | — | `200 {classId, sessionId, token (43 chars), expiresAt}`; `404`; `409 QR tokens are available only for active attendance sessions` / `Archived classes cannot issue attendance QR tokens`; `503` |
| 20 | POST | `/instructor/classes/{class_id}/attendance-sessions/{session_id}/end` | End session, delete token, create `Absent` records, finalize (idempotent/resumable) | Yes | Instructor (owner) | — | `200 {session, absentRecordsCreated}`; `404`; `409 The attendance session cannot be ended`; `500` invalid record data; `503` |
| 21 | DELETE | `/instructor/classes/{class_id}/attendance-sessions/{session_id}` | Delete a **finalized** session | Yes | Instructor (owner) | — | `204`; `404`; `409 Only finalized attendance sessions can be deleted`; `503` |
| 22 | GET | `/instructor/classes/{class_id}/attendance-sessions/{session_id}/records` | List attendance records of a session | Yes | Instructor (owner) | — | `200 [AttendanceRecordResponse]`; `404`; `500`; `503` |
| 23 | PATCH | `/instructor/classes/{class_id}/attendance-sessions/{session_id}/records/{record_id}` | Correct Present↔Absent with optimistic concurrency + audit history | Yes | Instructor (owner) | `AttendanceRecordCorrectionRequest {expectedStatus, status ∈ Present/Absent}` | `200 AttendanceRecordResponse`; `404 Attendance record not found`; `409 Only finalized attendance records can be corrected` / `The attendance record changed. Reload it before correcting.`; `500`; `503` |

### 2.5 Student — profile, enrollment, attendance (9)

| # | Method | Path | Purpose | Auth | Role | Request | Response & status codes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 24 | PUT | `/student/profile` | Update student profile (unique student number) | Yes | Student | `StudentProfileUpdateRequest` (see §3) | `200 {fullName, studentNumber, course, section, yearLevel}`; `403`; `409 Student number is already in use`; `503` |
| 25 | POST | `/student/enrollments/preview` | Preview a class before joining | Yes | Student | `StudentEnrollmentRequest {code}` | `200 {class details}`; `404 Class code not found`; `409 Class code is ambiguous` / `already enrolled` / `archived` / `invitation unavailable`; `503` |
| 26 | POST | `/student/enrollments` | Enroll by class code (transaction) | Yes | Student | `StudentEnrollmentRequest {code}` | `201 {classId, studentId}`; `403`; `404`; `409` already enrolled / archived / attendance active / ambiguous / unavailable; `503` |
| 27 | GET | `/student/enrollments` | List the student's non-archived classes (collection-group query) | Yes | Student | — | `200 [class details + instructor name]`; `503` |
| 28 | DELETE | `/student/classes/{class_id}/enrollment` | Leave a class | Yes | Student (enrolled) | — | `204`; `404 Class not found` / `Student is not enrolled in this class`; `409 You cannot leave while attendance is active or being finalized`; `503` |
| 29 | GET | `/student/classes/{class_id}/classmates` | List classmates' names only | Yes | Student (enrolled) | — | `200 ["Full Name", …]`; `403 Student is not enrolled in this class`; `404`; `503` |
| 30 | GET | `/student/classes/{class_id}/attendance-records` | The student's own records in a class | Yes | Student (enrolled) | — | `200 [AttendanceRecordResponse]`; `403`; `404`; `500`; `503` |
| 31 | POST | `/student/attendance/check-in` | QR self check-in (transaction) | Yes | Student (enrolled) | `StudentAttendanceCheckInRequest {token: exactly 43 chars [A-Za-z0-9_-], classId}` | `201 AttendanceRecordResponse (status "Present")`; `401 Invalid or expired attendance token`; `403 Student is not enrolled in this class`; `409 Attendance has already been recorded` / `The attendance session is no longer active` / `The scanned QR code does not match the selected class` / `This class is archived`; `503` |
| 32 | POST | `/public/class-invitations/preview` | Public invitation page preview (name, section, subject, instructorName only) | **No** | Public | `StudentEnrollmentRequest {code}` | `200 {name, section, subject, instructorName}`; `404`; `409` ambiguous / unavailable / `This class is no longer accepting invitations.`; `503` |

### 2.6 Student — push notifications (4)

| # | Method | Path | Purpose | Auth | Role | Request | Response & status codes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 33 | GET | `/student/push-notifications` | Read the "session started" push preference | Yes | Student | — | `200 {"enabled": bool}`; `403`; `503` |
| 34 | PUT | `/student/push-notifications` | Set the preference | Yes | Student | `{enabled: bool}` | `200 {"enabled"}`; `403`; `503` |
| 35 | PUT | `/student/push-notifications/device` | Register/refresh an FCM device token | Yes | Student | `{deviceId: ^[A-Za-z0-9_-]{16,80}$, token: 20–4096 chars, no whitespace}` | `200 {"registered": true}`; `403`; `409 Enable push notifications first`; `503` |
| 36 | DELETE | `/student/push-notifications/device` | Deactivate a device token | Yes | Student | `{deviceId}` | `204`; `403`; `503` |

**Count check:** 3 + 5 + 7 + 8 + 9 + 4 = **36**.

---

## 3. Request/response models (Pydantic, `backend/main.py`)

| Model | Fields and validation |
| --- | --- |
| `ClassScheduleMeeting` (357) | `day ∈ Monday…Sunday`; `start`, `end` match `^(?:[01]\d|2[0-3]):[0-5]\d$`; `end > start` |
| `ClassFields` (379) | `name` 1–80, `section` 1–40, `room` 1–50, `schedule` ≥1 meeting, `color` 1–64, `code` exactly 9 chars in `XXXX-XXXX` format from `[A-HJ-NP-Z2-9]`, `archived: bool`, `scheduleTimezone` optional valid IANA zone; text is trimmed and must not be blank; legacy `latitude`/`longitude` silently dropped |
| `ClassPatch` (428) | Same fields, all optional; at least one required; none may be `null` |
| `StudentEnrollmentRequest` (486) | `code` 4–24 chars, upper-cased, `^[A-Z0-9-]{4,24}$` |
| `StudentProfileUpdateRequest` (497) | `fullName` 1–120 (whitespace collapsed); `studentNumber` `^\d{2}-\d{5}$`; `course` 1–120; `section` 1–80; `yearLevel ∈ {1st…5th Year}` |
| `StudentPushPreferenceRequest` (531) | `enabled: bool` |
| `StudentPushDeviceRequest` (537) | `deviceId` `^[A-Za-z0-9_-]{16,80}$`; `token` 20–4096, no whitespace |
| `StudentPushDeviceRemovalRequest` (551) | `deviceId` |
| `AttendanceSessionResponse` (557) | `id, classId, instructorId, status ∈ {active, ended}, startedAt, endedAt?, finalizationStatus ∈ {not_started, pending, complete}, finalizedAt?` |
| `AttendanceRecordResponse` (568) | `id, classId, sessionId, studentId?, studentName?, studentNumber?, status ∈ {Present, Absent}, recordedAt, originalStatus?, correctedAt?, correctedBy?` (nulls excluded from JSON) |
| `AttendanceRecordCorrectionRequest` (582) | `expectedStatus`, `status` ∈ {Present, Absent} |
| `EndAttendanceSessionResponse` (589) | `session`, `absentRecordsCreated: int` |
| `AttendanceQRTokenResponse` (594) | `classId, sessionId, token, expiresAt` |
| `StudentAttendanceCheckInRequest` (601) | `token` exactly 43 chars `^[A-Za-z0-9_-]{43}$`; `classId` 1–150, no `/` |
| `InstructorProfileCompletion` (612) / `InstructorProfileUpdate` (627) | `fullName` 1–120, trimmed, not blank |

All request models set `model_config = ConfigDict(extra="forbid")` → unknown JSON keys return `422`.

---

## 4. CRUD mapping summary

Table 3.x. CRUD operations by resource

| Resource (Firestore) | Create (POST/PUT) | Read (GET) | Update (PATCH/PUT) | Delete (DELETE) |
| --- | --- | --- | --- | --- |
| Instructor profile `users/{uid}` | `POST /instructor/profile` (with body) | `POST /instructor/profile` (no body), `GET /auth/me` | `PATCH /instructor/profile` | `DELETE /account` |
| Student profile `users/{uid}` | Client SDK create (Flutter, gated by `firestore.rules`) | Client SDK read (own doc) | `PUT /student/profile`, `POST /student/profile/email-sync` | `DELETE /account` |
| Class `classes/{id}` | `POST /instructor/classes` | `GET /instructor/classes` | `PATCH /instructor/classes/{id}`, `POST …/invitation/rotate` | `DELETE /instructor/classes/{id}` |
| Enrollment `classes/{id}/enrollments/{uid}` | `POST /student/enrollments` | `GET /instructor/classes/{id}/enrollments`, `GET /student/enrollments`, `GET /student/classes/{id}/classmates` | — | `DELETE /student/classes/{id}/enrollment` |
| Attendance session | `POST …/attendance-sessions` | `GET …/attendance-sessions`, `GET …/active` | `POST …/qr-token`, `POST …/end` | `DELETE …/attendance-sessions/{sid}` |
| Attendance record | `POST /student/attendance/check-in` (Present), `POST …/end` (Absent) | `GET …/records`, `GET /student/classes/{id}/attendance-records` | `PATCH …/records/{rid}` | Cascades with session delete |
| Push preference / device | `PUT /student/push-notifications[/device]` | `GET /student/push-notifications` | `PUT` (upsert) | `DELETE /student/push-notifications/device` (sets `active=false`) |

Website client functions calling these routes are in `src/services/api.js` (e.g. `startAttendanceSession`, `requestAttendanceQrToken`, `endAttendanceSession`, `correctAttendanceRecord`, `createInstructorClass`, `rotateInstructorClassInvitation`, `deleteAccount`) and `src/services/publicApi.js` (`requestPublicClassInvitationPreview`). The Flutter client is `student_mobile_app/lib/services/student_class_api.dart`.

---

## 5. OpenAPI `/docs` verification notes

- FastAPI generates the OpenAPI 3 schema at `/openapi.json`, Swagger UI at `/docs`, ReDoc at `/redoc`.
- Expected: **36 operations** grouped under the `default` tag (no `tags=` are declared on routes). Request schemas listed above appear under *Schemas*.
- `HTTPBearer` appears as the security scheme; use **Authorize** → paste a Firebase ID token (without the `Bearer ` prefix).
- `[LIVE RUN REQUIRED: uvicorn main:app --reload → open http://127.0.0.1:8000/docs → screenshot full operation list and one expanded endpoint]`
- To obtain an ID token for Swagger/Postman: in the signed-in website, open DevTools Console and run `await (await import('/assets/js/firebase.js')).auth.currentUser.getIdToken()` (dev server), or capture the `Authorization` header from the Network tab. Tokens expire after 1 hour. Never paste tokens into the manuscript.

---

## 6. Logging and monitoring inventory

**Mechanism:** standard-library `logging` — `logger = logging.getLogger(__name__)` in `main.py:24` and `notifications.py:12`. No `logging.basicConfig`, file handler, or external monitoring service is configured in source; output goes to the process stderr captured by uvicorn / the host (Render log viewer). 62 `logger.*` calls in `main.py`.

Table 3.x. Logged events

| Level | Events (exact message prefixes) | Data included |
| --- | --- | --- |
| `WARNING` | `Firebase ID token rejected category=<missing_or_malformed_bearer \| invalid_token \| expired_token \| revoked_token \| audience_or_issuer_mismatch \| invalid_signature \| disabled_account \| missing_auth_time \| revoked_or_stale_auth_time>` | Category only — **no token, no email, no uid** |
| `WARNING` | `Skipping enrollment without a valid student profile during attendance finalization` | None |
| `WARNING` (notifications) | `Push delivery failed event=%s student=%s device=%s category=firebase` | Event id, student **Firebase UID**, device id (no FCM token) |
| `ERROR`/`EXCEPTION` (stack trace) | One per failing service, e.g. `Attendance session creation failed`, `Attendance QR token generation failed`, `Student attendance check-in failed`, `Attendance session finalization failed`, `Attendance record correction failed`, `Instructor class creation/update/deletion failed`, `Student class enrollment failed`, `Firestore health check failed`, `Firebase ID token verification is unavailable`, `Firebase user lookup failed`, `Student notification scheduler run failed`, `QR session notification delivery deferred session=%s`, account-deletion journal/lock/recovery messages | Exception trace from Google/Firebase client; session id where noted |
| `ERROR` | `Instructor profile was not available after saving for uid %s` (`main.py:3514`) | Firebase UID |
| `INFO` (opt-in, local only) | `Auth diagnostic request_id=… result=token_verified\|token_rejected project_id=… exception_class=… reason=…` | Only when `ATTENDO_ENVIRONMENT ∈ {local, dev, development}` **and** `ATTENDO_AUTH_DIAGNOSTICS=1` **and** host is localhost; request id must be a UUID |

**Secrets/PII assessment (evidence-based):**

- No log statement formats an ID token, QR token, scheduler secret, FCM token, password, email address, or student name/number. QR tokens are stored and compared only as SHA-256 hashes.
- Firebase **UIDs** (pseudonymous identifiers) and document ids appear in three messages. They are not secrets, but they are linkable identifiers; state this honestly under the Data Privacy Act discussion.
- `logger.exception` includes upstream exception text from Google client libraries; this is not controlled by Attendo and should be reviewed in host logs. `[LIVE RUN REQUIRED: screenshot of uvicorn console showing a 401 warning line]`
- Error responses to clients use fixed, generic `detail` strings (e.g. `Service temporarily unavailable`); stack traces are never returned to clients.
- Monitoring: `/health` (liveness) and `/firebase-check` (dependency) are suitable targets for an uptime monitor; none is configured in the repository.
