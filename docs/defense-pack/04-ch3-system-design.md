# Attendo Manuscript — Chapter 3: System Design and Development

> Source note (not printed): full tables are in `02-api-reference.md`, `02-database-design.md`, `02-security-architecture.md`, `03-hci-usability-kit.md`.

# CHAPTER 3 — SYSTEM DESIGN AND DEVELOPMENT

## 3.1 Development Methodology

The project followed an iterative and incremental methodology based on Agile principles. Work was organised into six iterations. Each iteration ended with a working, testable increment, and the automated test suites were re-run before the next iteration began **(AppDev)**. Iteration allowed requirements found later to be fed back into earlier deliverables. For example, the 30-second server-side QR lifetime and the collection-group index configuration were refined after integration testing, and the student web portal was added in the final iteration so that students could participate from any phone or computer without installing an application. Table 3.1 lists the actual iterations, activities and outputs. The periods are taken from the timestamps of the project files: the outputs of Iterations 1 to 3 are contained in the group's consolidated source snapshot dated 2 December 2026, so that date is reported as their completion date, and the files produced in Iterations 4 to 6 carry creation and modification dates of 7 and 8 December 2026.

Table 3.1. Development iterations, activities and outputs

| Iteration | Period | Activities | Outputs (in repository) |
| --- | --- | --- | --- |
| 1. Requirements and modeling | Completed by 2 Dec 2026 | Identify stakeholders; define functional and non-functional requirements; model use cases, process flow, architecture and the Firestore data model | Chapter 2 requirements and RTM; collection hierarchy and ERD (Section 3.3) |
| 2. Backend API and Firestore | Completed by 2 Dec 2026 | Implement FastAPI routes, Pydantic models, Firebase token verification, role and ownership checks, transactions, QR token issuance and check-in, notification outbox; write security rules and indexes | `backend/main.py`, `backend/notifications.py`, `backend/firebase.py`, `firestore.rules`, `firestore.indexes.json`; 116 pytest cases |
| 3. Instructor portal and Android application | Completed by 2 Dec 2026 | Build the React instructor portal (classes, sessions, QR display, sheet, log, corrections, XLSX export, PWA) and the Flutter Android application through the shared API | `src/`, `public/`, `student_mobile_app/lib/`; web and Flutter unit tests |
| 4. Testing and hardening | 7–8 Dec 2026 | Run automated suites; audit for secrets and dependency advisories; review against OWASP and Nielsen; fix integration gaps; prepare the Postman collection and usability instruments | Chapter 4 results, `.env.example` files, QA documents |
| 5. Cloud configuration | 7 Dec 2026 | Create the Firebase project; register the web and Android apps; deploy rules and indexes; connect the backend with a service-account key kept outside the repository | `.firebaserc`, `firebase.json`; live checks in Section 4.4 |
| 6. Student web portal and deployment | 7–8 Dec 2026 | Build the student portal (registration, enrollment, camera QR check-in, history, profile) and its PWA manifest; adapt the backend for serverless hosting; configure the single Vercel project and security headers | `student.html`, `src/student/`, `public/student.webmanifest`, `api/index.py`, `vercel.json`; 6 new web tests |

## 3.2 System Architecture Design

The final architecture (Figure 2.3) has three tiers. The **presentation tier** is a multi-page React PWA with two portals: the instructor portal (eleven HTML entry pages) and the student portal (`student.html`). The **application tier** is the FastAPI service, mounted at `/api` inside a Python serverless function on the same Vercel project, so the browser calls it on the same origin. The **data tier** is Cloud Firestore, accessed by the service through the Firebase Admin SDK. Firebase Authentication issues identities to all clients, and Firebase Cloud Messaging delivers push notifications to the Android application.

Communication follows one contract **(IPT2)**. Every client signs in with Firebase Authentication and sends the resulting ID token as `Authorization: Bearer <token>`. The API verifies the token, loads the caller's role from Firestore, validates the JSON body with Pydantic, performs the operation inside a Firestore transaction where several documents change, and returns JSON. Clients write directly to Firestore only once — to create the user's own student profile — and the security rules restrict that write (Section 3.3.4). Table 3.2 lists the modules that implement the requirements of Chapter 2.

Table 3.2. System modules

| Module | Client | Main functions |
| --- | --- | --- |
| Authentication and profile | Instructor portal, student portal, Android | Registration, email verification, Google sign-in, password reset, profile completion and editing |
| Class management | Instructor portal | Create, edit, archive, restore, delete; schedules; colours |
| Invitation and enrollment | Instructor portal, student portal, public page, Android | Invitation link and code, rotation, public preview, join on the web, join and leave class |
| Attendance session | Instructor portal | Start session, rotating QR display, end session and finalization |
| Self check-in | Student portal, Android | Camera QR scanning, client-side token format check, server check-in |
| Records and reports | Instructor portal, student portal | Attendance sheet, attendance log, corrections with history, Excel export, session deletion; student history and totals |
| Notifications | Android, API | Opt-in preference, device registration, push on session start |
| Account deletion | Instructor portal, Android, API | Re-authenticated deletion with anonymised retention of attendance |

Figure 3.1 traces the central workflow, QR self check-in, across the components.

```mermaid
sequenceDiagram
    actor I as Instructor (PWA)
    participant API as FastAPI (/api)
    participant DB as Firestore
    actor S as Student (portal or app)
    I->>API: POST /instructor/classes/{c}/attendance-sessions
    API->>DB: txn: create session, outbox event, set activeAttendanceSessionId
    API-->>I: 201 session (active)
    loop every 30 s
        I->>API: POST …/{s}/qr-token
        API->>DB: txn: delete old lookup, store sha256(new), expiresAt = now + 30 s
        API-->>I: token, expiresAt
    end
    S->>S: scan QR with camera, check format ^[A-Za-z0-9_-]{43}$
    S->>API: POST /student/attendance/check-in {token, classId}
    API->>DB: txn: verify hash, expiry, session, class, enrollment, no record
    API->>DB: create records/{studentUid} = Present
    API-->>S: 201 record
    I->>API: POST …/{s}/end
    API->>DB: end session, delete token, create Absent records, finalize
    API-->>I: session complete, absentRecordsCreated
```

Figure 3.1. Sequence diagram of the QR self check-in process

The token is produced by `secrets.token_urlsafe(32)`, a cryptographically secure random value of 43 URL-safe characters. Only its SHA-256 hash is stored. The 30-second lifetime is a constant in the source code (`ATTENDANCE_QR_TOKEN_TTL_SECONDS = 30`) and cannot be extended through configuration. Expiry is evaluated against the server's UTC clock, not the student's device clock.

## 3.3 Database Design

### 3.3.1 Entity Relationship Diagram / Data Model

Attendo stores data in Cloud Firestore, a document-oriented NoSQL database **(ADBMS)**. Data that belongs to a class is nested under it, so one class's sessions, records and correction histories are reached through direct document paths (Figure 3.2). Figure 3.3 expresses the same model as a logical entity-relationship diagram, where relationships are implemented as document references and subcollections rather than joins.

```mermaid
flowchart TD
    ROOT[(Firestore)]
    ROOT --> U["users/{uid}"]
    U --> PNS["pushNotificationSettings/preferences"]
    U --> PND["pushNotificationDevices/{deviceId}"]
    ROOT --> C["classes/{classId}"]
    C --> E["enrollments/{studentUid}"]
    C --> S["attendanceSessions/{sessionId}"]
    S --> R["records/{studentUid}"]
    R --> CH["correctionHistory/{autoId}"]
    ROOT --> T["attendanceTokenLookup/{sha256(token)}"]
    ROOT --> O["pushNotificationOutbox/qr-session-{sessionId}"]
    ROOT --> D["pushNotificationDeliveries/{id}"]
    ROOT --> J["_accountDeletionJobs/{sha256(uid)}"]
    ROOT --> H["_health"]
```

Figure 3.2. Firestore collection and subcollection hierarchy

```mermaid
erDiagram
    USERS ||--o{ CLASSES : teaches
    USERS ||--o{ ENROLLMENTS : joins
    CLASSES ||--o{ ENROLLMENTS : has
    CLASSES ||--o{ ATTENDANCE_SESSIONS : has
    ATTENDANCE_SESSIONS ||--o{ RECORDS : contains
    USERS ||--o{ RECORDS : "is recorded in"
    RECORDS ||--o{ CORRECTION_HISTORY : "is audited by"
    ATTENDANCE_SESSIONS ||--o| ATTENDANCE_TOKEN_LOOKUP : "current QR"
    USERS ||--o{ PUSH_NOTIFICATION_DEVICES : registers
    ATTENDANCE_SESSIONS ||--|| PUSH_NOTIFICATION_OUTBOX : announces
```

Figure 3.3. Logical entity-relationship diagram of Attendo

Four design decisions support integrity:

1. **Natural keys as document IDs.** Enrollment and attendance record documents use the student's UID as their ID. A second enrollment or a second check-in for the same student therefore targets an existing document, and the transactional `create` operation rejects it.
2. **Denormalised foreign keys.** Each record also stores `classId`, `sessionId` and `studentId`, which allows collection-group queries and consistency checks without joins.
3. **Hash-keyed token lookup.** `attendanceTokenLookup` is keyed by the SHA-256 hash of the QR token, so a scanned token is resolved in a single document read and the raw token is never stored.
4. **Snapshot fields.** Student name and number are copied into each record, so historical reports remain unchanged if a profile is later edited.

### 3.3.2 Database Schema

Table 3.3 lists the actual collections, their document keys and principal fields. Table 3.4 lists the indexes that serve the queries.

Table 3.3. Database schema summary

| Collection (path) | Document ID | Principal fields |
| --- | --- | --- |
| `users` | Firebase UID | `role`, `fullName`, `email`, `studentNumber`, `course`, `section`, `yearLevel`, `photoURL`, `createdAt`, `updatedAt`, `deletionStatus` |
| `classes` | auto | `instructorId`, `name`, `section`, `room`, `schedule[]`, `scheduleTimezone`, `color`, `code`, `archived`, `activeAttendanceSessionId` |
| `classes/{id}/enrollments` | student UID | `classId`, `studentId`, `joinedAt` |
| `classes/{id}/attendanceSessions` | auto | `classId`, `instructorId`, `status`, `startedAt`, `endedAt`, `endedBy`, `finalizationStatus`, `finalizedAt`, `qrTokenHash`, `qrTokenIssuedAt`, `qrTokenExpiresAt` |
| `…/attendanceSessions/{id}/records` | student UID | `classId`, `sessionId`, `studentId`, `studentName`, `studentNumber`, `status`, `recordedAt`, `originalStatus`, `correctedAt`, `correctedBy` |
| `…/records/{id}/correctionHistory` | auto | `fromStatus`, `toStatus`, `correctedAt`, `correctedBy` |
| `attendanceTokenLookup` | SHA-256 of token | `tokenHash`, `classId`, `sessionId`, `expiresAt` |
| `users/{uid}/pushNotificationSettings` | `preferences` | `enabled`, `updatedAt` |
| `users/{uid}/pushNotificationDevices` | device ID | `token`, `active`, `platform`, `createdAt`, `updatedAt`, `invalidatedAt` |
| `pushNotificationOutbox` | `qr-session-{sessionId}` | `eventType`, `classId`, `className`, `sessionId`, `status`, `nextAttemptAt`, `completedAt` |
| `pushNotificationDeliveries` | stable hash | `status`, `attempts`, `leaseUntil`, `nextAttemptAt`, `lastError` |
| `_accountDeletionJobs` | SHA-256 of UID | `role`, `accountUid`, `lockToken`, `lockExpiresAt`, `phase` (+ `records` task subcollection) |

Firestore maintains single-field indexes automatically only at **collection** scope. Attendo runs two **collection-group** queries: `enrollments.studentId == uid` lists a student's classes (`GET /student/enrollments`), and `records.studentId == uid` finds a student's records during account deletion. Both are declared as single-field exemptions under `fieldOverrides` in `firestore.indexes.json` (Google, n.d.-c).

Table 3.4. Firestore index configuration (`firestore.indexes.json`)

| Type | Collection group | Field(s) | Query scope | Query served |
| --- | --- | --- | --- | --- |
| Composite | `pushNotificationOutbox` | `status` ASC, `nextAttemptAt` ASC | Collection | Notification scheduler |
| Single-field exemption | `enrollments` | `studentId` ASC | Collection group (+ collection ASC/DESC) | Student class list |
| Single-field exemption | `records` | `studentId` ASC | Collection group (+ collection ASC/DESC) | Account deletion |

### 3.3.3 Data Dictionary

Tables 3.5 to 3.9 define the fields of the core collections, with type, description, constraints, and whether each field is required (Req.) or system-generated (Auto). The dictionary for the notification and maintenance collections is in Appendix D.

Table 3.5. Data dictionary — `users/{uid}`

| Field | Type | Description | Constraints / validation | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Firebase Auth UID | Must equal `request.auth.uid` (rules) | Auto |
| `role` | string | `instructor` or `student` | Clients may create only `student`; the backend checks the role on every request | Req. |
| `fullName` | string | Display name | 1–120 characters; whitespace collapsed | Req. |
| `email` | string | Account email | From the verified Firebase Auth account | Req. |
| `studentNumber` | string | School ID number | `^[0-9]{2}-[0-9]{5}$` (rules, Pydantic, portal); unique on update | Req. (student) |
| `course` | string | Program, e.g. BSIT | 1–120 characters | Req. (student) |
| `section` | string | Section | 1–80 characters | Req. (student) |
| `yearLevel` | string | Year level | `1st Year` … `5th Year` (set by the student portal; empty when created by the Android app) | Req. (student) |
| `photoURL` | string \| null | Google profile photo | From Firebase Auth | Optional (instructor) |
| `createdAt` / `updatedAt` | timestamp | Lifecycle | Server timestamp | Auto |
| `deletionStatus` | string | `pending` while account deletion runs | Blocks API use with 403 | Optional |

Table 3.6. Data dictionary — `classes/{classId}`

| Field | Type | Description | Constraints / validation | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Auto ID | — | Auto |
| `instructorId` | string | Owner UID (FK → users) | Set from the verified token, never from the request body | Auto |
| `name` | string | Class name | 1–80, trimmed, not blank | Req. |
| `section` | string | Section | 1–40 | Req. |
| `room` | string | Room | 1–50 | Req. |
| `schedule` | array of maps | Meetings `{day, start, end}` | ≥ 1 item; `day` Monday–Sunday; `HH:MM` 24 h; end after start | Req. |
| `scheduleTimezone` | string | IANA timezone | Valid `ZoneInfo`; default Asia/Manila | Auto |
| `color` | string | Card accent | 1–64 | Req. |
| `code` | string | Invitation code | `XXXX-XXXX` from `[A-HJ-NP-Z2-9]`; unique (transactional check) | Req. |
| `archived` | boolean | Archived flag | Archived classes cannot start sessions, accept enrollment or check-in | Req. |
| `activeAttendanceSessionId` | string \| null | Current session (FK) | Set on start, cleared after finalization | Auto |

Table 3.7. Data dictionary — `classes/{classId}/enrollments/{studentUid}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Student UID | One enrollment per student per class | Auto |
| `classId` | string | FK → classes | Matches the path | Auto |
| `studentId` | string | FK → users | Caller UID from the token | Auto |
| `joinedAt` | timestamp | Enrollment time | Server timestamp | Auto |

Table 3.8. Data dictionary — `classes/{classId}/attendanceSessions/{sessionId}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| `classId` / `instructorId` | string | FKs | Must match the path and class owner | Auto |
| `status` | string | `active` → `ended` | Enum | Auto |
| `startedAt` / `endedAt` | timestamp | Session window | Server timestamp | Auto |
| `endedBy` | string | UID that ended the session | — | Auto |
| `finalizationStatus` | string | `not_started` → `pending` → `complete` | Corrections allowed only when `complete` | Auto |
| `finalizedAt` | timestamp | Finalization time | Server timestamp | Auto |
| `qrTokenHash` | string | SHA-256 hex of the current QR token | Previous lookup deleted on each issue | Auto |
| `qrTokenIssuedAt` / `qrTokenExpiresAt` | timestamp | Issue time and issue + 30 s | `ATTENDANCE_QR_TOKEN_TTL_SECONDS = 30` | Auto |

Table 3.9. Data dictionary — `…/attendanceSessions/{sessionId}/records/{studentUid}`

| Field | Type | Description | Constraints | Req./Auto |
| --- | --- | --- | --- | --- |
| *(doc ID)* | string | Student UID | Unique per session, so no duplicate attendance | Auto |
| `classId`, `sessionId` | string | FKs | Must match the path | Auto |
| `studentId` | string | FK → users | Removed if the student deletes the account (record kept anonymously) | Auto |
| `studentName`, `studentNumber` | string | Profile snapshot | — | Auto |
| `status` | string | `Present` (check-in) or `Absent` (finalization) | Enum | Auto |
| `recordedAt` | timestamp | Time recorded | Server timestamp | Auto |
| `originalStatus` | string | Status before the first correction | Enum | Optional |
| `correctedAt` / `correctedBy` | timestamp / string | Last correction and instructor UID | — | Optional |

### 3.3.4 Database Implementation

The Firestore database was created in Native mode in the group's Firebase project. Rules and indexes are deployed from the repository with `firebase deploy --only firestore`, which reads the root `firebase.json` (Section 4.2). The backend accesses the database through the Firebase Admin SDK using a service-account credential loaded from the environment (Section 3.6.8).

**Access control.** Table 3.10 shows the client security rules (Google, n.d.-d). The Admin SDK used by the backend is not subject to these rules, so the backend enforces authorization in code on every route (Section 3.7.2). The two layers together provide defence in depth.

Table 3.10. Firestore client security rules

| Path | Read | Create | Update | Delete |
| --- | --- | --- | --- | --- |
| `users/{userId}` | Owner only | Owner, only with `role == "student"` and `studentNumber` matching `^[0-9]{2}-[0-9]{5}$` | Denied | Denied |
| All other paths | Denied | Denied | Denied | Denied |

**CRUD and data integrity.** Create, read, update and delete operations are performed by the API endpoints mapped in Table 3.17. All multi-document operations run inside Firestore transactions (`_run_firestore_transaction` in `backend/main.py`); a transaction reads a consistent snapshot and is retried automatically if another transaction changes the data it read (Google, n.d.-e). The student portal also uses a client transaction to create the student profile only if it does not exist. Table 3.11 lists the transactions and the guarantees they provide.

Table 3.11. Transactions and the integrity guarantees they provide

| Operation | Atomic writes | Guarantee |
| --- | --- | --- |
| Create student profile (client) | `users/{uid}` created only if absent | One profile per account; rules enforce role and number format |
| Create class | Class document after a uniqueness query on `code` | Unique invitation code |
| Enroll | Enrollment document (`create`) | No duplicate enrollment; none into archived classes or during attendance |
| Start session | Session + notification outbox event + `activeAttendanceSessionId` | One active session per class; notification queued only if the session exists |
| Issue QR token | Delete previous lookup, create new lookup, update session hash and expiry | Exactly one valid token per session |
| Check-in | Record document (`create`, status `Present`) | Token, expiry, session state, class, enrollment and uniqueness verified at one snapshot |
| End session | Session status; token deleted; one transaction per missing student for `Absent`; final completion | Idempotent and resumable finalization |
| Correct record | Record update + new `correctionHistory` document | Optimistic concurrency through `expectedStatus`; append-only audit trail |

**Persistence.** Firestore stores every committed write durably; documents written through the application are immediately visible in the Firebase Console and to later reads, which Section 4.5 verifies.

## 3.4 User Interface and User Experience Design

### 3.4.1 User-Centered Design

The design started from the needs of the two user groups identified in Table 2.1 **(HCI)**. Instructors need to take attendance quickly in front of a class, so starting a session and showing the QR code are reached from the class page in one action, and the QR code is displayed large with a countdown that shows when it will change. Students need to check in within seconds and know immediately whether it worked, so the student portal opens on the list of their classes, each class has a single prominent Scan attendance QR code button, and the result of every scan is stated in plain language (for example, "Attendance recorded: Present at …" or "This QR code is invalid or has expired. Scan the code currently shown by your instructor.").

One design decision came directly from the deployment context: requiring students to install an Android application before their first class would block participation for students with iPhones or without storage space, and would require distributing an APK. The student functions were therefore also delivered as a browser-based portal that works on any phone or computer with a camera and can be installed from the browser. No formal feedback sessions with outside users were held during development. The interface revisions came from the proponents' own testing of the running system: the floating *Year level* label that overlapped the selected value in the student sign-up form was fixed (Section 4.3); a duplicated word in the student class list ("Room Room 204", caused by adding the word *Room* to a room name that already contained it) was removed; and two label colours that Lighthouse reported as below the WCAG AA contrast ratio were darkened (Section 4.8).

### 3.4.2 Wireframes and Prototypes

Figures 3.4 and 3.5 are low-fidelity wireframes of the screen layouts used in the system. Figure 3.4 shows the instructor dashboard, where every class is a card and *Create class* is the main action, and the class page, where the invitation, the *Start attendance* action and a large QR code with its countdown are visible together so that the instructor can run a session from one screen. Figure 3.5 shows the student flow on a phone: sign in or create an account, join a class with a code, open the class, and scan; each step has one primary action, and the result of the scan is stated in plain language. The main revision made during development was to the student entry point: the check-in flow, first designed only for the Android application, was reproduced in the browser-based student portal so that students can take part without installing anything (Section 3.4.1).


Figure 3.4. Low-fidelity wireframes of the instructor portal


Figure 3.5. Low-fidelity wireframes of the student check-in flow

### 3.4.3 User Interface Design

Both portals share one visual language so that the product feels consistent. The layout uses white cards on a light canvas, a blue brand colour (`#0878d1`) for primary actions, the Inter typeface, and generous spacing. Visual hierarchy is created with an eyebrow label (for example, MY CLASSES), a large page title and a short description on every page. Feedback is consistent: skeleton placeholders while data loads, green success notes, red error notes with a specific cause, and status chips for Present and Absent. A light and a dark theme and three text sizes are available in the instructor settings. Table 3.12 shows how each of Nielsen's (1994) ten heuristics is applied.

Table 3.12. Application of Nielsen's heuristics in Attendo

| Heuristic | Instructor portal | Student portal and app |
| --- | --- | --- |
| Visibility of system status | Skeleton loaders, live notices, QR countdown, attendance totals | Loading states, "Recording your attendance…", check-in result, attendance totals |
| Match with the real world | Class, section, room, Present/Absent, Excel per section | Student number format, year levels, plain scan instructions |
| User control and freedom | Cancel on dialogs, reversible archive, corrections | Cancel join preview, Scan again, confirm before leaving a class, sign out |
| Consistency and standards | Shared `AppShell`, `ModalDialog`, `PasswordField` | Same buttons, fields, colours and password field as the instructor portal |
| Error prevention | Field limits that match the server, password checklist, delete only after archive and confirmation | All sign-up errors shown before submission; non-Attendo QR codes rejected locally; one submission per scan |
| Recognition rather than recall | Placeholders, visible invitation code, search hints | Class preview before joining; invitation link pre-fills the code |
| Flexibility and efficiency | Search, filters, multi-class export, installable PWA | Join by code or pasted link, installable PWA, Google sign-in |
| Aesthetic and minimalist design | Card dashboard, light/dark themes | Two-item navigation, one primary action per screen |
| Error recognition and recovery | Status-specific messages, Retry, 15 s timeout message | Camera-permission guidance, Try again, specific 401/403/409 messages |
| Help and documentation | Password guidance, invitation guidance | Scan instructions, verification instructions, instructor-portal link for wrong-role accounts |

Screenshots of the implemented interface are presented in Section 5.2 and Appendix A.

### 3.4.4 Navigation Design

The instructor portal uses a persistent sidebar with four destinations — My Classes (dashboard), Archived, Attendance Log and Settings — and a top bar with the date and profile. A class card opens the Class Details page, from which the instructor starts attendance, displays the QR code, opens the Attendance Sheet, and shares the invitation. Navigation between pages uses the browser history, so the Back button behaves as expected.

The student portal uses a top bar with two destinations — Classes and Profile — so every function is at most two steps away: Classes → a class → Scan attendance QR code. Each inner page has a back link (for example, "← All classes"). Routes are kept in the URL fragment (`#/class/<id>`, `#/class/<id>/scan`, `#/profile`), so the Back button and refresh work. An invitation link (`/join/<code>`) leads to the public invitation page, whose Join on the web button opens the student portal with the code pre-filled after sign-in. Unauthenticated users always land on the sign-in screen, and an instructor account that opens the student portal is directed to the instructor portal.

### 3.4.5 Responsive and Mobile-First Design

The layouts adapt at fixed breakpoints (Table 3.13). The student portal was designed for phones first, because students check in with their phones; its sign-up form was verified in the browser at 375 × 812 px (Section 4.3).

Table 3.13. Responsive breakpoints

| Width | Instructor portal | Student portal |
| --- | --- | --- |
| > 1000 px (desktop) | Sidebar 250 px; three class cards per row | Content column up to 880 px; class cards in an auto-fill grid |
| 761–1000 px (tablet) | Sidebar 220 px; two class cards per row | Same as desktop |
| ≤ 760 px | Sidebar hidden behind a menu button; one-column forms; sign-in art stacked below the form | — |
| ≤ 600 px (phone) | — | Navigation shows icons only; two-column fields stack; action buttons become full width |
| ≤ 480 px | One class card per row; reduced padding | Inherits the shared ≤ 480 px rules |


Figure 3.6. Instructor dashboard on mobile, tablet and desktop widths


Figure 3.7. Student portal on mobile and desktop widths

### 3.4.6 Accessibility and Inclusive Design

Table 3.14 lists the accessibility measures implemented in the source code. Their effect is measured with the Lighthouse accessibility audit in Section 4.8.

Table 3.14. Accessibility measures

| Measure | Implementation |
| --- | --- |
| Labels | Every input has a visible `<label>`; icon-only controls have `aria-label` (for example, "Show password", "Profile") |
| Error identification | Invalid fields set `aria-invalid="true"` and point to their message with `aria-describedby`; messages use `role="alert"` |
| Status announcements | Loading and success messages use `role="status"` or `aria-live="polite"` |
| Keyboard access | Native buttons and links throughout; skip links ("Skip to sign in form", "Skip to content") move keyboard focus to the main region |
| Focus indicators | Visible focus outlines and coloured focus rings on inputs |
| Readable text and contrast | Inter at 12–15 px base sizes; text sizes adjustable (small, medium, large); dark theme; status colours paired with text labels |
| Touch targets | Student actions and navigation at least 44 px high; full-width buttons on phones |
| Alternative text and structure | Decorative logos use empty `alt`; the camera preview has an `aria-label`; the student attendance table has a caption and column headers with `scope` |

## 3.5 Frontend Development

The frontend is written in JavaScript (ES modules) with React 19 and built with Vite 6 as a multi-page application with twelve HTML entry points (Meta Platforms, n.d.; Vite, n.d.). Table 3.15 lists the pages.

Table 3.15. Frontend pages and routes

| Entry page / route | Portal | Purpose |
| --- | --- | --- |
| `/index.html` | Instructor | Sign in, create account, password recovery |
| `/verify-email.html`, `/review-information.html` | Instructor | Email verification; first-time profile |
| `/dashboard.html`, `/archived.html` | Instructor | Active and archived classes |
| `/class-detail.html` | Instructor | Class details, invitation, attendance session and QR display |
| `/attendance-sheet.html`, `/attendance-log.html` | Instructor | Live sheet; finalized sessions, corrections, export |
| `/settings.html` | Instructor | Profile, appearance, account deletion |
| `/reset-password.html`, `/student-email-verified.html` | Shared | Email action pages |
| `/join/<code>` | Public | Class invitation preview and Join on the web |
| `/student.html` (`#/`, `#/class/<id>`, `#/class/<id>/scan`, `#/profile`) | Student | Sign in and sign up, verification, classes, join, scan, history, profile |

**Components and routing.** Shared components include `AppShell` (sidebar layout), `ClassCard`, `CreateClassDialog`, `ModalDialog`, `PasswordField`, `PageSkeleton` and `SegmentedTimePicker`. The instructor portal intercepts same-origin links and uses the History API, so pages change without a full reload. The student portal (`src/student/StudentApp.jsx`) is a separate React tree with fragment-based routes and a state machine that decides which screen to show: signed out, verify email, complete profile, wrong role, or the portal.

**Forms and validation.** Forms validate on the client with the same rules as the server: the password policy (`passwordValidation.js`), class field limits, and the student profile rules in `studentValidation.js` (student number `NN-NNNNN`, lengths, year level), which also normalises a class code or a pasted invitation link. All errors are shown at once next to their fields.

**API calls and feedback.** `src/services/api.js` (instructor) and `src/student/studentApi.js` (student) attach the Firebase ID token, abort requests after 15 seconds, retry a GET once with a refreshed token after a 401, and convert status codes into specific messages. The base URL comes from `VITE_API_BASE_URL` (`/api` in production).

**QR scanning.** `QrScanner.jsx` opens the rear camera with `getUserMedia`, decodes frames five times per second with the browser's `BarcodeDetector` where available or the jsQR library otherwise (Cozmo, n.d.), and stops the camera when the page is left.

**PWA features.** Each portal has its own web app manifest — `manifest.webmanifest` (Attendo, start `/dashboard.html`) and `student.webmanifest` (Attendo Student, start `/student.html`) — with 192 px, 512 px and maskable icons, so each installs as a separate application from the browser (MDN Web Docs, n.d.). A service worker registered in production pre-caches the offline page, manifests and icons, caches only public static assets under `/assets/`, never caches API responses or authenticated requests, and serves `offline.html` when navigation fails without a connection.

## 3.6 Backend Development

The backend is a Python 3.12 FastAPI application (Ramírez, n.d.) organised as follows: `backend/main.py` (application, Pydantic models, dependencies and 36 routes), `backend/firebase.py` (Admin SDK initialisation from environment variables), `backend/notifications.py` (FCM delivery and outbox processing), `backend/tests/` (116 automated tests), and `api/index.py` (the Vercel entry point that mounts the unchanged application at `/api`). Request and response bodies are Pydantic v2 models with `extra="forbid"` (Pydantic, n.d.). Dependencies such as `require_instructor` and `require_student` perform authentication and role checks before a route runs.

### 3.6.1 FastAPI Setup and Startup

Local setup creates a virtual environment, installs `backend/requirements.txt` (FastAPI, firebase-admin, google-cloud-firestore, python-dotenv, tzdata, Uvicorn), copies `backend/.env.example` to `backend/.env`, and starts the server:

```powershell
cd backend; .\.venv\Scripts\python -m uvicorn main:app --reload
```

On 8 December 2026 the server was started against the group's Firebase project and logged `Application startup complete` and `Uvicorn running on http://127.0.0.1:8000` (Figure 3.8). The request log written by the application's logging middleware shows `GET /health` and `GET /firebase-check` returning 200 and a request to `/auth/me` without a token returning 401, with the rejection logged only by its category (`missing_or_malformed_bearer`) and never with the token itself. In production the same application runs inside the Vercel Python function defined by `api/index.py`.


Figure 3.8. FastAPI server startup

### 3.6.2 API Endpoint Documentation

The API exposes 36 endpoints (Table 3.16). Appendix B lists each endpoint's method, path, purpose, authentication requirement, request body or parameters, and every response status. In production every path is prefixed with `/api`.

Table 3.16. Summary of API endpoints by group

| Group | Endpoints | Authentication |
| --- | --- | --- |
| System | `GET /health`, `GET /firebase-check`, `POST /internal/notifications/run-scheduler` | None; scheduler secret header for the last |
| Account and instructor profile | `GET /auth/me`, `POST /instructor/profile`, `PATCH /instructor/profile`, `DELETE /account`, `POST /student/profile/email-sync` | Bearer token |
| Classes and invitations | `GET/POST /instructor/classes`, `PATCH/DELETE /instructor/classes/{id}`, `GET …/invitation`, `POST …/invitation/rotate`, `GET …/enrollments` | Instructor (owner) |
| Attendance sessions and records | `POST/GET …/attendance-sessions`, `GET …/active`, `POST …/{sid}/qr-token`, `POST …/{sid}/end`, `DELETE …/{sid}`, `GET …/{sid}/records`, `PATCH …/{sid}/records/{rid}` | Instructor (owner) |
| Student profile, enrollment and attendance | `PUT /student/profile`, `POST /student/enrollments/preview`, `POST/GET /student/enrollments`, `DELETE /student/classes/{id}/enrollment`, `GET …/classmates`, `GET …/attendance-records`, `POST /student/attendance/check-in` | Student (enrolled where applicable) |
| Public | `POST /public/class-invitations/preview` | None |
| Push notifications | `GET/PUT /student/push-notifications`, `PUT/DELETE /student/push-notifications/device` | Student |

### 3.6.3 OpenAPI / Swagger Documentation

FastAPI generates an OpenAPI specification from the routes and Pydantic models and serves interactive documentation at `/docs` (Swagger UI) and `/redoc`. In production the documentation is at `/api/docs`; the mounted application correctly references `/api/openapi.json`, which was confirmed locally through the Vercel entry point. In Swagger UI, a tester expands an operation to see its parameters, request schema and responses, chooses Authorize to paste a Firebase ID token, and uses Try it out to send a real request and inspect the status code and body.


Figure 3.9. OpenAPI documentation generated by FastAPI

### 3.6.4 CRUD Operations

Table 3.17 maps the core resources to the actual create (POST), read (GET), update (PATCH or PUT) and delete (DELETE) endpoints.

Table 3.17. CRUD mapping of core resources

| Resource | Create (POST) | Read (GET) | Update (PATCH/PUT) | Delete (DELETE) |
| --- | --- | --- | --- | --- |
| Class | `/instructor/classes` | `/instructor/classes` | `/instructor/classes/{id}` | `/instructor/classes/{id}` (archived only) |
| Enrollment | `/student/enrollments` | `/student/enrollments`, `/instructor/classes/{id}/enrollments` | — | `/student/classes/{id}/enrollment` |
| Attendance session | `…/attendance-sessions` | `…/attendance-sessions`, `…/active` | `…/{sid}/qr-token`, `…/{sid}/end` | `…/attendance-sessions/{sid}` (finalized only) |
| Attendance record | `/student/attendance/check-in` | `…/{sid}/records`, `/student/classes/{id}/attendance-records` | `…/{sid}/records/{rid}` | Deleted with its session |
| Profile | `/instructor/profile` (instructor); client transaction (student) | `/auth/me` | `/instructor/profile`, `/student/profile` | `/account` |

### 3.6.5 Authentication and Error Handling

Every protected route depends on `_verified_firebase_identity`, which reads the bearer token, verifies its signature, audience, issuer and expiry with `auth.verify_id_token`, loads the Firebase user, and rejects disabled accounts, unverified emails, and tokens issued before the account's revocation time (Google, n.d.-a). The role is then read from the user's Firestore profile. Pydantic validation runs before the route body, so malformed input never reaches the database. Errors are returned as JSON with an appropriate status code (Table 3.18).

Table 3.18. HTTP responses used by the API

| Status | Meaning in Attendo | Example |
| --- | --- | --- |
| 200 / 201 / 204 | Success; resource created; deleted with no body | Class created (201); class deleted (204) |
| 401 | Missing, malformed, invalid, expired or revoked token; invalid or expired QR token | `{"detail":"Bearer token required"}` |
| 403 | Authenticated but not permitted (wrong role, unverified email, not enrolled) | Student calling an instructor route |
| 404 | Resource absent or owned by another instructor (existence not revealed) | `Class not found` |
| 409 | Conflict with current state | Attendance already recorded; class archived; session active |
| 422 | Request validation failed | Unknown field, bad student number, malformed QR token |
| 503 | Firebase or Firestore temporarily unavailable | Certificate fetch or database call failed |

### 3.6.6 External Service Integration

Table 3.19 describes each external service that the backend integrates. Configuration for all of them comes from one service-account credential and the Firebase project settings.

Table 3.19. External services integrated by the backend

| Service | Purpose | Data exchanged | Error handling |
| --- | --- | --- | --- |
| Firebase Authentication (Admin SDK) | Verify ID tokens; look up account status | ID token in; UID, email, verification and disabled status, `auth_time` out | Invalid token → 401; certificate fetch failure → 503 |
| Cloud Firestore (Admin SDK) | Persist all application data | Documents for users, classes, enrollments, sessions, records, tokens | `GoogleAPICallError` → logged and 503; transactions retried by the SDK |
| Firebase Cloud Messaging | Notify Android users when a session starts | Device token, class name, session ID | Failures recorded in `pushNotificationDeliveries` with back-off; invalid tokens deactivated |

### 3.6.7 Logging and Monitoring

The backend uses Python's standard `logging` module. Rejected tokens are logged at WARNING level with a category only, for example `Firebase ID token rejected category=missing_or_malformed_bearer` (observed on 7 December 2026, Section 4.6). Failed database or authentication operations are logged at ERROR level with an exception trace. An HTTP middleware (`log_requests`) writes one INFO line per request through the `attendo.requests` logger, for example `request method=GET path=/auth/me status=401 duration_ms=…`. It records only the method, path, status code and duration, never headers, query strings or bodies; an automated test confirms that a bearer token and a query value do not appear in the log. On Vercel these lines appear in the function's runtime logs, and the level is set with `ATTENDO_LOG_LEVEL` (default `INFO`). No log statement includes an ID token, QR token, password, email address or secret. Logs assisted debugging during integration: the `invalid_token` category identified a workstation clock that was behind Google's servers (Section 5.3). The `/health` and `/firebase-check` endpoints support uptime monitoring.

### 3.6.8 Environment and Secrets Management

All configuration is read from environment variables (Table 3.20). Locally, the website reads `.env.local` and the backend reads `backend/.env`; both are excluded by `.gitignore`, as are service-account key files. Only `.env.example` and `backend/.env.example`, which contain variable names and placeholders, are committed. On Vercel the same variables are stored in the project's encrypted environment settings, and `.vercelignore` prevents local environment files, key files, tests and the mobile project from being uploaded. The service-account key is supplied to the serverless function through `FIREBASE_SERVICE_ACCOUNT_JSON` because no key file can be shipped with the deployment.

Table 3.20. Environment variables

| Variable | Used by | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | Website build | API base URL (`/api` on Vercel; `http://127.0.0.1:8000` locally) |
| `VITE_FIREBASE_API_KEY`, `…_AUTH_DOMAIN`, `…_PROJECT_ID`, `…_STORAGE_BUCKET`, `…_MESSAGING_SENDER_ID`, `…_APP_ID`, `…_MEASUREMENT_ID` | Website build | Firebase web app configuration (public identifiers kept out of source control) |
| `VITE_PUBLIC_WEBSITE_URL`, `VITE_ANDROID_APK_DOWNLOAD_URL`, `VITE_AUTH_DIAGNOSTICS` | Website build | Invitation link origin; optional APK link; development diagnostics |
| `GOOGLE_APPLICATION_CREDENTIALS` | Backend (local) | Path to the service-account key outside the repository |
| `FIREBASE_SERVICE_ACCOUNT_JSON` | Backend (Vercel) | Service-account JSON (raw or base64) supplied as a secret |
| `ATTENDO_CORS_ORIGINS` | Backend | Explicit allowed origins; wildcards rejected |
| `ATTENDO_PUBLIC_WEBSITE_URL`, `ATTENDO_SCHEDULE_TIMEZONE` | Backend | Invitation URL base; default timezone (Asia/Manila) |
| `ATTENDO_NOTIFICATION_SCHEDULER_SECRET` | Backend | Shared secret for the notification scheduler endpoint |
| `ATTENDO_ENVIRONMENT`, `ATTENDO_AUTH_DIAGNOSTICS` | Backend | `production` in deployment; diagnostics only on localhost in development |

## 3.7 Information Security Implementation

Table 3.21 at the end of this section summarises the controls; each control is verified by the security test cases in Section 4.6 **(IAS)**.

### 3.7.1 Authentication and Password Security

Firebase Authentication manages credentials, so Attendo never receives or stores passwords; hashing is performed by Firebase. Both portals enforce passwords of at least twelve characters with lowercase, uppercase, numeric and special characters, and reject common words and keyboard sequences (`src/auth/passwordValidation.js`). Email verification is required before the API accepts a token. ID tokens are short-lived and refreshed by the Firebase SDK; the API verifies each token's signature, audience, issuer and expiry, and rejects tokens issued before the account's revocation time. Signing out clears the session in the browser, and the student portal reminds users to sign out on shared computers. Deleting an account requires a sign-in within the previous 300 seconds.

### 3.7.2 Authorization and Access Control

Role-based access control is enforced on the server by `require_instructor` and `require_student`, which read the role from the caller's Firestore profile rather than from the request. Object-level authorization compares a class's or session's `instructorId` with the caller's UID; a mismatch returns 404, so the existence of other instructors' classes is not revealed. Student endpoints for history and check-in require enrollment in the class. Ownership fields such as `instructorId` and `studentId` are always taken from the verified token. Hiding a button in the interface is never relied on: an instructor account that calls a student route, or the reverse, receives 403.

### 3.7.3 Input Validation and Data Sanitization

On the client, the portals check field formats and lengths before sending, and the student portal rejects any scanned value that is not a 43-character URL-safe token. On the server, every request model forbids unknown fields and enforces types, lengths, regular expressions and ranges: student number `^\d{2}-\d{5}$`, class code `XXXX-XXXX`, 24-hour schedule times with the end after the start, a QR token of exactly 43 URL-safe characters, and a valid IANA timezone. Path identifiers must not contain a slash, which prevents path traversal into other collections. Invalid input returns 422 and nothing is written. Output is rendered through React, which escapes text by default; the application does not render raw HTML.

### 3.7.4 Data Protection

- **HTTPS.** Vercel serves the website and the API only over HTTPS; `vercel.json` adds `Strict-Transport-Security`. The camera API in the student portal works only in this secure context.
- **Restricted access.** Firestore rules deny all client access except a user's own profile; the backend applies role, ownership and enrollment checks.
- **Secure configuration.** Secrets are kept in environment variables; CORS allows only explicitly configured origins; diagnostics are disabled in production; `vercel.json` adds `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` and a `Permissions-Policy` that allows the camera only for the site itself.
- **Data minimisation.** The public invitation page receives only the class name, section, subject and instructor name, and students see only their own records.
- **Token protection.** QR tokens are generated with a cryptographically secure generator, stored only as hashes, and compared in constant time.
- **Retention.** In line with the Data Privacy Act of 2012, account deletion removes the profile and the authentication account and re-keys a student's attendance records without identifiers, so class reports remain complete. Backups use Firestore's managed durability; no separate export schedule is configured.

### 3.7.5 Application Security

Table 3.21 maps the applicable OWASP Top 10 (2021) risks to Attendo's controls. Cross-site request forgery (CSRF) does not apply to the API because it authenticates with a bearer token in the `Authorization` header, not with cookies, so a third-party page cannot make the browser send valid credentials. Injection is prevented because Firestore is queried only through the SDK's structured calls, never through concatenated query strings. Cross-site scripting is mitigated by React's escaping. Unauthorised API access and sensitive-data exposure are addressed by the controls in Sections 3.7.1 to 3.7.4.

Table 3.21. OWASP Top 10 (2021) risks and Attendo controls

| Risk | Control in Attendo |
| --- | --- |
| A01 Broken Access Control | Role dependencies, ownership checks returning 404, enrollment checks, deny-by-default client rules |
| A02 Cryptographic Failures | CSPRNG tokens, SHA-256 token storage, constant-time comparison, HTTPS with HSTS, secrets outside source control |
| A03 Injection (including XSS) | Structured Firestore SDK queries, Pydantic validation, React output escaping, no raw-HTML rendering |
| A04 Insecure Design (proxy attendance) | 30-second single-current token, enrollment requirement, one record per student per session, class-match check |
| A05 Security Misconfiguration | Validated CORS allow-list; diagnostics only in development on localhost; security headers in `vercel.json` |
| A06 Vulnerable and Outdated Components | `npm audit` performed; transitive advisories documented (Section 5.5) |
| A07 Identification and Authentication Failures | Token verification with revocation, email verification, strong passwords, recent sign-in for deletion |
| A08 Software and Data Integrity Failures | Transactions, natural keys, optimistic concurrency |
| A09 Security Logging and Monitoring Failures | Categorised warnings and exception logs; health endpoints; Vercel runtime logs |
| A10 Server-Side Request Forgery | No requests to user-supplied URLs |

A check-in succeeds only if, within one transaction, (1) the token's hash exists and equals the session's current hash; (2) the token has not expired by the server's clock; (3) the session is active and current and the class is not archived; (4) the class selected by the student matches the token's class; (5) the student is enrolled; and (6) no record already exists for that student in that session. A photographed QR code therefore becomes useless once a new code is issued or 30 seconds pass, and it can never mark an unenrolled person or the same student twice.
