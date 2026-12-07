# Phase 2 — Database Design (Chapter 3.3 and Appendix D)

**Database:** Google Cloud Firestore (Native mode, NoSQL document store).
**Sources:** collection/field writes in `backend/main.py` and `backend/notifications.py`; student profile creation in `student_mobile_app/lib/auth/student_auth_service.dart` (lines 247–254, 328–335); `firestore.rules`; `firestore.indexes.json`. Every field below appears in a write or a read in that code; nothing was added from assumption.

---

## 1. Collection hierarchy

Figure 3.x. Attendo Firestore collection and subcollection hierarchy

```mermaid
flowchart TD
    ROOT[(Firestore root)]
    ROOT --> U[users/{uid}]
    U --> PNS[pushNotificationSettings/preferences]
    U --> PND[pushNotificationDevices/{deviceId}]
    ROOT --> C[classes/{classId}]
    C --> E[enrollments/{studentUid}]
    C --> S[attendanceSessions/{sessionId}]
    S --> R[records/{studentUid}]
    R --> CH[correctionHistory/{autoId}]
    ROOT --> T[attendanceTokenLookup/{sha256(token)}]
    ROOT --> O[pushNotificationOutbox/qr-session-{sessionId}]
    ROOT --> D[pushNotificationDeliveries/{stableId}]
    ROOT --> J[_accountDeletionJobs/{sha256(uid)}]
    J --> JR[records/{taskId}]
    ROOT --> H[_health]
```

## 2. Logical ERD (relationships expressed as document references)

Figure 3.x. Attendo logical entity-relationship diagram

```mermaid
erDiagram
    USERS ||--o{ CLASSES : "instructorId (instructor teaches)"
    USERS ||--o{ ENROLLMENTS : "studentId (student joins)"
    CLASSES ||--o{ ENROLLMENTS : "subcollection"
    CLASSES ||--o{ ATTENDANCE_SESSIONS : "subcollection"
    CLASSES ||--o| ATTENDANCE_SESSIONS : "activeAttendanceSessionId"
    ATTENDANCE_SESSIONS ||--o{ RECORDS : "subcollection"
    USERS ||--o{ RECORDS : "studentId"
    RECORDS ||--o{ CORRECTION_HISTORY : "subcollection"
    ATTENDANCE_SESSIONS ||--o| ATTENDANCE_TOKEN_LOOKUP : "qrTokenHash"
    USERS ||--o| PUSH_NOTIFICATION_SETTINGS : "subcollection"
    USERS ||--o{ PUSH_NOTIFICATION_DEVICES : "subcollection"
    ATTENDANCE_SESSIONS ||--|| PUSH_NOTIFICATION_OUTBOX : "qr-session-{sessionId}"
    PUSH_NOTIFICATION_OUTBOX ||--o{ PUSH_NOTIFICATION_DELIVERIES : "eventId + student + device"
    USERS ||--o| ACCOUNT_DELETION_JOBS : "sha256(uid)"

    USERS {
        string uid PK
        string role "instructor | student"
        string fullName
        string email
        string studentNumber "student only, NN-NNNNN"
        string deletionStatus "pending (optional)"
    }
    CLASSES {
        string classId PK
        string instructorId FK
        string code "XXXX-XXXX unique"
        string name
        array schedule
        bool archived
        string activeAttendanceSessionId FK
    }
    ENROLLMENTS {
        string studentUid PK
        string classId FK
        string studentId FK
        timestamp joinedAt
    }
    ATTENDANCE_SESSIONS {
        string sessionId PK
        string classId FK
        string instructorId FK
        string status "active | ended"
        string finalizationStatus
        string qrTokenHash
        timestamp qrTokenExpiresAt
    }
    RECORDS {
        string studentUid PK
        string classId FK
        string sessionId FK
        string studentId FK
        string status "Present | Absent"
        timestamp recordedAt
    }
    CORRECTION_HISTORY {
        string id PK
        string fromStatus
        string toStatus
        string correctedBy FK
    }
    ATTENDANCE_TOKEN_LOOKUP {
        string tokenHash PK
        string classId FK
        string sessionId FK
        timestamp expiresAt
    }
```

Design notes (ADBMS):

- **Hierarchical aggregation instead of joins.** Sessions, records and correction history are nested under their class, so one class's attendance can be read with direct document paths. `studentId`, `classId`, `sessionId` are stored again on each record (denormalised) so collection-group queries and integrity checks need no join.
- **Natural keys as document IDs.** Enrollment and record documents use the student UID as the document ID, so a second enrollment or a second check-in for the same student and session hits the same document and `transaction.create()` fails. Uniqueness is guaranteed by the database, not only by application logic.
- **Hash-keyed token lookup.** `attendanceTokenLookup/{sha256(token)}` gives an O(1) lookup from a scanned token to its class and session without storing the raw token.
- **Snapshot fields.** `studentName`/`studentNumber` are copied into each record at check-in or finalization so historical reports keep their values if the profile changes later.

---

## 3. Data dictionary

Table 3.x. Data dictionary — `users/{uid}`

| Field | Type | Description | Constraints / validation | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Firebase Auth UID | Must equal `request.auth.uid` (rules) | Auto |
| `uid` | string | UID copy (instructor profiles) | Set by backend | Auto (instructor) |
| `role` | string | `instructor` or `student` | Rules: client may only create `student`; backend checks role on every request | Required |
| `fullName` | string | Display name | 1–120 chars; trimmed, whitespace collapsed (student) | Required |
| `email` | string | Account email | Synced from verified Firebase Auth email (`/student/profile/email-sync`) | Required |
| `studentNumber` | string | School ID number | `^[0-9]{2}-[0-9]{5}$` (rules + Pydantic); unique (checked by `PUT /student/profile`) | Required (student) |
| `course` | string | Program, e.g. BSIT | 1–120 chars | Student |
| `section` | string | Section | 1–80 chars | Student |
| `yearLevel` | string | Year level | `1st Year`…`5th Year` (empty on creation) | Student |
| `photoURL` | string\|null | Google profile photo | From Firebase Auth | Instructor, optional |
| `createdAt` | timestamp | Creation time | Server timestamp | Auto |
| `updatedAt` | timestamp | Last update | Server timestamp | Auto |
| `deletionStatus` | string | `pending` while account deletion runs | Blocks all API use (`403 Account deletion is in progress`) | Optional |

Table 3.x. Data dictionary — `users/{uid}/pushNotificationSettings/preferences`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| `enabled` | boolean | Receive "attendance session started" pushes | `bool` | Required |
| `updatedAt` | timestamp | Last change | Server timestamp | Auto |

Table 3.x. Data dictionary — `users/{uid}/pushNotificationDevices/{deviceId}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | App-generated device ID | `^[A-Za-z0-9_-]{16,80}$` | Required |
| `token` | string | FCM registration token | 20–4096 chars, no whitespace | Required |
| `active` | boolean | Device eligible for delivery | Set `false` on removal or invalid token | Auto |
| `platform` | string | `android` | Fixed | Auto |
| `createdAt` / `updatedAt` | timestamp | Lifecycle | Server timestamp | Auto |
| `invalidatedAt` | timestamp | When FCM rejected the token | Set by `notifications.py` | Optional |

Table 3.x. Data dictionary — `classes/{classId}`

| Field | Type | Description | Constraints / validation | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Auto ID | — | Auto |
| `instructorId` | string | Owner UID (FK → users) | Set from the verified token, never from the request body | Auto |
| `name` | string | Class / subject name | 1–80, trimmed, not blank | Required |
| `section` | string | Section | 1–40 | Required |
| `room` | string | Room | 1–50 | Required |
| `schedule` | array<map> | Meetings `{day, start, end}` | ≥1 item; `day` Monday–Sunday; `HH:MM` 24 h; `end > start` | Required |
| `scheduleTimezone` | string | IANA timezone | Valid `ZoneInfo`; default `ATTENDO_SCHEDULE_TIMEZONE` (Asia/Manila) | Auto/optional |
| `color` | string | Card accent | 1–64 | Required |
| `code` | string | Invitation code | `XXXX-XXXX` from `[A-HJ-NP-Z2-9]`; unique (transactional check) | Required |
| `archived` | boolean | Archived flag | Archived classes cannot start sessions, accept enrollment, or check in | Required |
| `activeAttendanceSessionId` | string\|null | Current session (FK) | Set on start, cleared after finalization | Auto |
| `subject` | string | Optional subject (read by public preview) | — | Optional |

Table 3.x. Data dictionary — `classes/{classId}/enrollments/{studentUid}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Student UID | One enrollment per student per class | Auto |
| `classId` | string | FK → classes | — | Auto |
| `studentId` | string | FK → users | Caller UID from token | Auto |
| `joinedAt` | timestamp | Enrollment time | Server timestamp | Auto |

Table 3.x. Data dictionary — `classes/{classId}/attendanceSessions/{sessionId}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| `classId` | string | FK → classes | Must match path | Auto |
| `instructorId` | string | FK → users | Must match class owner | Auto |
| `status` | string | `active` → `ended` | Enum | Auto |
| `startedAt` / `endedAt` | timestamp | Session window | Server timestamp | Auto |
| `endedBy` | string | UID that ended the session | — | Auto |
| `finalizationStatus` | string | `not_started` → `pending` → `complete` | Enum; corrections allowed only when `complete` | Auto |
| `finalizedAt` | timestamp | Finalization time | Server timestamp | Auto |
| `qrTokenHash` | string | SHA-256 hex of the current QR token | Previous lookup deleted when a new token is issued | Auto |
| `qrTokenIssuedAt` | timestamp | Last issuance | Server timestamp | Auto |
| `qrTokenExpiresAt` | timestamp | Issuance + 30 s | `ATTENDANCE_QR_TOKEN_TTL_SECONDS = 30` (`main.py:28`) | Auto |

Table 3.x. Data dictionary — `…/attendanceSessions/{sessionId}/records/{studentUid}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Student UID | Unique per session → no duplicate attendance | Auto |
| `classId`, `sessionId` | string | FKs | Must match the path (checked on read/correct) | Auto |
| `studentId` | string | FK → users | Removed when the student deletes their account (record kept anonymously, re-keyed) | Auto |
| `studentName`, `studentNumber` | string | Snapshot of profile | — | Auto |
| `status` | string | `Present` (check-in) / `Absent` (finalization) | Enum | Auto |
| `recordedAt` | timestamp | Time recorded | Server timestamp | Auto |
| `originalStatus` | string | Status before the first correction | Enum | Optional |
| `correctedAt` / `correctedBy` | timestamp / string | Last correction and instructor UID | — | Optional |

Table 3.x. Data dictionary — `…/records/{studentUid}/correctionHistory/{autoId}` (audit trail)

| Field | Type | Description | Req./Auto |
| --- | --- | --- | --- |
| `fromStatus` / `toStatus` | string | Present/Absent transition | Auto |
| `correctedAt` | timestamp | Server timestamp | Auto |
| `correctedBy` | string | Instructor UID | Auto |

Table 3.x. Data dictionary — `attendanceTokenLookup/{tokenHash}`

| Field | Type | Description | Req./Auto |
| --- | --- | --- | --- |
| *(doc ID)* / `tokenHash` | string | SHA-256 of the 43-char `secrets.token_urlsafe(32)` token | Auto |
| `classId`, `sessionId` | string | Target session | Auto |
| `expiresAt` | timestamp | Issue time + 30 s | Auto |

Table 3.x. Data dictionary — notification and maintenance collections

| Collection | Key fields | Purpose |
| --- | --- | --- |
| `pushNotificationOutbox/qr-session-{sessionId}` | `eventId, eventType, classId, className, sessionId, createdAt, nextAttemptAt, status (pending/complete/failed), attemptedAt, completedAt, lastError` | Durable "session started" event written **in the same transaction** as the session (transactional outbox) |
| `pushNotificationDeliveries/{stableId}` | `status (sending/sent/pending/invalid_token/skipped), attempts, leaseUntil (+2 min), nextAttemptAt (exponential backoff, max 60 min), updatedAt, lastError` | Per-device delivery lease to prevent duplicate sends |
| `_accountDeletionJobs/{sha256(uid)}` (+ `records/{taskId}` subcollection) | `role, accountUid, lockToken, lockExpiresAt (+10 min), lockUpdatedAt, phase, authorizedAuthTime, authorizationCheckedAt, studentName, studentNumber`; tasks: `sourcePath, destinationId, complete, phase` | Resumable, journaled account deletion (re-keys a student's attendance records and removes identifiers) |
| `_health` | — (read only, `limit(1)`) | Connectivity probe for `GET /firebase-check` |

Note: `pushNotificationDeliveries` exists in code (`notifications.py`, `DELIVERY_COLLECTION`) although it was not in the initial collection list of the brief.

---

## 4. Security rules (`firestore.rules`) versus server enforcement

Table 3.x. Client rules summary

| Path | read | create | update | delete |
| --- | --- | --- | --- | --- |
| `users/{userId}` | owner only (`request.auth.uid == userId`) | owner, `role == 'student'`, `studentNumber` string matching `^[0-9]{2}-[0-9]{5}$` | **denied** | **denied** |
| every other path | **denied** (no matching rule = default deny) | denied | denied | denied |

Two enforcement layers:

1. **Client rules (defence in depth).** Mobile/web clients hold Firebase client credentials, so the rules limit them to reading their own profile and creating a **student** profile once. Nobody can promote themselves to `instructor`, edit another user, or touch classes or attendance directly.
2. **Server (FastAPI + Admin SDK).** The Admin SDK bypasses rules, so the backend re-implements authorization on every route (`require_instructor`, `require_student`, `_require_owned_class`, `_require_owned_attendance_session`, enrollment checks). All writes to classes, enrollments, sessions, records, tokens and notifications go through this layer.

## 5. Indexes (`firestore.indexes.json`)

| Collection group | Scope | Fields | Used by |
| --- | --- | --- | --- |
| `records` | COLLECTION_GROUP | `studentId ASC` | Account deletion (`_student_attendance_record_refs`, `collection_group("records").where("studentId","==",uid)`) |
| `pushNotificationOutbox` | COLLECTION | `status ASC, nextAttemptAt ASC` | Scheduler (`where status == pending`, `where nextAttemptAt <= now`, `order_by nextAttemptAt`) |

**Resolution applied 2026-12-07 (configuration only, no code change):** single-field collection-group indexes for `records.studentId` and `enrollments.studentId` were moved to `fieldOverrides` in `firestore.indexes.json`; only the composite `pushNotificationOutbox` index remains under `indexes`. The original findings are kept below for traceability.

**Original findings:**

- **IDX-1 (affects the demo):** `GET /student/enrollments` runs `collection_group("enrollments").where("studentId", "==", uid)` (`main.py:3428`). Firestore keeps single-field indexes automatically only at *collection* scope; a *collection-group* query needs a collection-group-scope index on `enrollments.studentId`, and none is declared. If it is missing in the live project, the student app's class list returns `503 The student enrollment service is unavailable` and the server log shows a `FailedPrecondition` with a console link to create the index. `[LIVE RUN REQUIRED: after deploy, open the student app class list; if 503, follow the index link in the uvicorn log or add the override below]`
- **IDX-2:** the Firebase CLI usually rejects one-field entries in `"indexes"` ("this index is not necessary, configure using single field index controls"). If `firebase deploy --only firestore:indexes` fails on the `records` entry, move both single-field collection-group indexes to `fieldOverrides`:

```json
"fieldOverrides": [
  { "collectionGroup": "records", "fieldPath": "studentId",
    "indexes": [ { "order": "ASCENDING", "queryScope": "COLLECTION" },
                 { "order": "ASCENDING", "queryScope": "COLLECTION_GROUP" } ] },
  { "collectionGroup": "enrollments", "fieldPath": "studentId",
    "indexes": [ { "order": "ASCENDING", "queryScope": "COLLECTION" },
                 { "order": "ASCENDING", "queryScope": "COLLECTION_GROUP" } ] }
]
```

(Group decision: this is a configuration fix, not an application refactor.)

---

## 6. Transactional integrity

All multi-document writes use `_run_firestore_transaction()` (`main.py:158`, wraps `google.cloud.firestore.transactional`). Firestore transactions are serializable and retried automatically on contention.

Table 3.x. Transaction catalogue

| Operation | Reads inside the transaction | Atomic writes | Guarantees |
| --- | --- | --- | --- |
| Create class | caller profile; `classes where code == X` | `classes/{new}` | Unique invitation code; blocked if account is being deleted |
| Enroll | class, instructor profile, enrollment doc, active-session state | `enrollments/{uid}` (`create`) | No duplicates; no enrollment into archived classes or during an active session |
| Start session | class (ownership, archived, in-progress), every enrollee's profile | session doc + outbox event + `classes.activeAttendanceSessionId` | Only one active session per class; the notification event is committed if and only if the session is |
| Issue QR token | class, session | delete old `attendanceTokenLookup`, create new lookup, update session hash/expiry | Exactly one valid token per session at any time |
| **Check-in** | student profile and deletion state, token lookup, session, class, enrollment, existing record | `records/{uid}` (`create`, status `Present`) | All of these must hold at one consistent snapshot: token hash matches (`hmac.compare_digest`) the lookup **and** the session's current `qrTokenHash`; `expiresAt > now` on both; session `active` and `not_started`; class not archived and `activeAttendanceSessionId == sessionId`; scanned class equals selected class; student enrolled; no existing record → at most one record per student per session |
| End session (phase 1) | class, session | session → `ended`/`pending`; delete token lookup; keep `activeAttendanceSessionId` | QR stops working immediately |
| End session (phase 2) | per enrollee: record | `records/{uid}` `Absent` only if missing (one transaction per student) | Idempotent; safe to repeat if interrupted |
| End session (phase 3) | class, session | `finalizationStatus = complete`, clear `activeAttendanceSessionId` | Corrections and deletion only after this point |
| Correct record | class, session (must be `complete`), record | record update + new `correctionHistory` doc | Optimistic concurrency (`expectedStatus` must equal current, else `409`); `originalStatus` kept; append-only audit trail |

**30-second QR expiry.** `ATTENDANCE_QR_TOKEN_TTL_SECONDS = 30` is a constant (not configurable by environment, `main.py:28–32`). Expiry is checked against server time (`datetime.now(timezone.utc)`), never the phone's clock, using `_attendance_token_is_unexpired()` (`expires_at > now`, so a token is invalid **at** the expiry instant). Issuing a new token deletes the previous lookup, so a screenshot of an older QR code fails even inside its 30 s if a newer one has been issued.
