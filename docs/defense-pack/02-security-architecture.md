# Phase 2 — Security Architecture (Chapter 3.7, IAS)

Each control cites the file and function that implements it. Controls marked **[LIVE]** also need a screenshot or Postman run as evidence (see `03-qa-and-rtm.md`, TC-SEC series).

Figure 3.x. Attendo trust boundaries

```mermaid
flowchart LR
    subgraph Client["Untrusted clients"]
        W["Instructor PWA<br/>React 19 + Vite"]
        M["Student app<br/>Flutter Android"]
    end
    FA["Firebase Authentication<br/>(identity, email verification)"]
    subgraph Server["Trusted server"]
        API["FastAPI backend<br/>require_instructor / require_student<br/>Pydantic validation"]
    end
    FS[("Cloud Firestore")]
    W -- "sign-in" --> FA
    M -- "sign-in" --> FA
    W -- "HTTPS + Bearer ID token" --> API
    M -- "HTTPS + Bearer ID token" --> API
    API -- "verify_id_token / get_user" --> FA
    API -- "Admin SDK (service account)" --> FS
    M -. "own users/{uid} only<br/>(firestore.rules)" .-> FS
```

---

## 1. Authentication and password security

| Control | Evidence |
| --- | --- |
| Identity provider: Firebase Authentication (Email/Password, Google). Passwords are never sent to or stored by Attendo's backend or Firestore; Firebase stores them hashed. | `src/pages/AuthPage.jsx`, `student_mobile_app/lib/auth/student_auth_service.dart`; backend has no password field anywhere |
| Strong password policy (website): ≥12 chars, lower, upper, digit, symbol; rejects common words (`password`, `qwerty`, `admin`…, including leetspeak), runs of 3+ repeated characters/sequences, and keyboard/alphabet sequences of 4+ | `src/auth/passwordValidation.js` (`passwordRules`, `passwordQualityRules`), used in `AuthPage.jsx:135–136` |
| Password minimum in student app: 12 characters | `student_auth_service.dart:230` |
| Email verification required: website shows the verify screen while `!user.emailVerified`; backend rejects unverified accounts with `403 A verified email address is required` | `src/App.jsx:104`; `backend/main.py` `_verified_firebase_identity()` |
| Server-side token verification on every protected request: signature, issuer/audience, expiry (`auth.verify_id_token`); account exists and is not disabled; `auth_time` present and newer than `tokens_valid_after` (revoked sessions are refused) | `main.py:813–931` |
| Re-authentication for a destructive action: account deletion requires sign-in within the last 300 s | `main.py` `delete_account()` (`now - auth_time > 300` → 403) |
| Client token refresh: on `401` for a GET, the website force-refreshes the ID token once and retries | `src/services/api.js:96–110` |
| Request timeout: 15 s with `AbortController` | `src/services/api.js:8, 52–83` |

## 2. Authorization: roles and ownership (server-side)

| Control | Evidence |
| --- | --- |
| Role-based access control: instructor routes depend on `require_instructor`, student routes on `require_student`; role read from `users/{uid}.role` in Firestore, **not** from anything the client sends | `main.py:948`, `main.py:981` |
| Ownership (object-level authorization): every class/session/record route loads the document and compares `instructorId` with the caller's UID; a mismatch returns `404 Class not found` so other instructors' classes cannot even be detected | `_require_owned_class()` `main.py:175`; `_require_owned_attendance_session()` `main.py:182` |
| Server-assigned ownership: `instructorId` is set from the verified token (`class_data["instructorId"] = instructor["uid"]`); request models use `extra="forbid"`, so a client cannot inject `instructorId`, `studentId` or `status` | `create_instructor_class()`; Pydantic models `main.py:357–638` |
| Enrollment-scoped student access: classmates, attendance history and check-in all require an enrollment in that class (`403 Student is not enrolled in this class`) | `list_student_classmates`, `list_student_class_attendance_records`, `check_in_student` |
| Data minimisation: classmates endpoint returns names only; public invitation preview returns only `name, section, subject, instructorName` (no IDs, code, schedule, or student data) | `main.py:3247+`, `_public_class_invitation_preview()` |
| Role separation at sign-up: client rules allow creating only `role == 'student'`; instructor profiles are created by the backend (`POST /instructor/profile`), which refuses if a student profile exists | `firestore.rules`; `instructor_profile()` |
| Accounts being deleted are locked out of every route (`deletionStatus == "pending"` → 403) | `require_*`, `_require_account_not_deleting()` |
| Machine-to-machine endpoint protected by a shared secret, compared in constant time | `require_notification_scheduler()` (`hmac.compare_digest`) |

## 3. Input validation and sanitization

| Layer | Controls | Evidence |
| --- | --- | --- |
| Backend (authoritative) | Pydantic v2 models with `extra="forbid"`, length bounds, regex patterns (`studentNumber ^\d{2}-\d{5}$`, class code `^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$`, time `^(?:[01]\d\|2[0-3]):[0-5]\d$`, QR token `^[A-Za-z0-9_-]{43}$`, deviceId `^[A-Za-z0-9_-]{16,80}$`), enums (`Literal`), cross-field checks (`end > start`, PATCH needs at least one non-null field), trimming/whitespace normalisation, IANA timezone validation; failures return `422` | `main.py:357–638` |
| Path parameters | `Path(min_length=1, max_length=150, pattern=r"^[^/]+$")` on every ID → blocks `/` path traversal into other Firestore collections | All `{class_id}`, `{session_id}`, `{record_id}` routes |
| Stored data re-checked on read | Records with unexpected status/IDs raise `500 An attendance record contains invalid data` instead of being returned | `_attendance_record_response()` |
| CORS origin config | `ATTENDO_CORS_ORIGINS` rejects `*`, non-HTTP(S), credentials, paths, queries, fragments | `_cors_origins_from_environment()` `main.py:645` |
| Website forms | HTML constraints (`maxLength`, `required`) matching backend limits, e.g. class name 80, section 40, room 50 | `src/components/CreateClassDialog.jsx:122–134` |
| Student app | QR token format checked before calling the API (`^[A-Za-z0-9_-]{43}$`) | `lib/screens/qr/qr_scanner_screen.dart:38`; `lib/services/student_class_api.dart:234` |
| Firestore rules | Student profile creation requires a matching student-number pattern | `firestore.rules` |

**Injection:** Firestore is queried with the SDK's parameterized `where(field, "==", value)` calls; no query strings are built from user input, so SQL/NoSQL injection is not applicable. No `eval`, `innerHTML` or `dangerouslySetInnerHTML` exists in `src/` or `assets/js/` (grep: 0 matches).

## 4. Data protection

| Control | Evidence / note |
| --- | --- |
| Transport security: HTTPS is required for deployed hosts (Vercel, Render and Firebase serve TLS). The Android `release` build has no cleartext exception; `usesCleartextTraffic="true"` exists only in the `debug` and `profile` manifests for local testing | `student_mobile_app/android/app/src/{debug,profile}/AndroidManifest.xml` |
| Secrets kept out of source: service-account path read from env/`backend/.env`; `.gitignore` excludes `.env*`, `*adminsdk*.json`, `*service-account*.json`; keystores and `key.properties` ignored in Android | `backend/firebase.py`; `.gitignore`; `student_mobile_app/android/.gitignore`; Phase 1 audit found 0 secrets |
| QR tokens: `secrets.token_urlsafe(32)` (256-bit CSPRNG); only the SHA-256 hash is stored; comparisons use `hmac.compare_digest` | `issue_attendance_qr_token()`, `check_in_student()` |
| Invitation codes from a CSPRNG (`secrets.choice`) over a 32-symbol alphabet without ambiguous characters | `_new_invitation_code()` |
| CORS allow-list (no wildcard), limited methods (`GET, POST, PATCH, DELETE, OPTIONS`) and headers | `main.py:671–681` |
| Generic error messages; stack traces are logged on the server, never returned | All `HTTPException(detail=...)` strings |
| Logs contain no tokens, passwords or emails (see `02-api-reference.md` §6). Firebase UIDs appear in 3 messages | `main.py`, `notifications.py` |
| Service worker caches only public static assets; it skips any request that carries `Authorization` and never caches API responses or pages | `public/service-worker.js` (`isPublicStaticAsset`) |
| Browser storage: only appearance settings (`localStorage`) and the pending-verification email (`sessionStorage`); no tokens stored by app code (Firebase SDK manages its own session) | `src/data/settings.js`, `src/pages/AuthPage.jsx` |
| Right to erasure (Data Privacy Act of 2012, RA 10173): `DELETE /account` removes the profile and Auth user; a student's attendance records are re-keyed under a random ID with `studentId`/`email`/`uid` removed, so class reports stay complete | `delete_account()`, `_migrate_student_attendance_record()` |
| Audit trail: every correction stores `originalStatus`, `correctedBy`, `correctedAt` plus an append-only `correctionHistory` document | `correct_attendance_record()` |

## 5. OWASP Top 10 (2021) mapping

Table 3.x. OWASP Top 10 mapping

| OWASP category | Attendo threat | Mitigation (evidence) | Test |
| --- | --- | --- | --- |
| **A01 Broken Access Control** | Student calls instructor API; instructor reads another instructor's class; IDOR via `class_id` | `require_instructor`/`require_student`; ownership check returns 404; enrollment checks; client rules deny everything except own profile | TC-SEC-03, TC-SEC-04, pytest |
| **A02 Cryptographic Failures** | QR token leaked from the database; secrets in the repo | Hash-only token storage, CSPRNG tokens, constant-time comparison, HTTPS, secrets kept out of git | TC-SEC-08 |
| **A03 Injection** (incl. XSS) | Crafted class names or codes | Parameterized Firestore SDK; Pydantic regex/length; React escapes rendered text by default; no raw-HTML sinks | TC-SEC-05 |
| **A04 Insecure Design** — proxy attendance | A friend scans or forwards a QR photo for an absent classmate | 30-second token lifetime, one valid token per session, enrollment required, one record per student per session, class-match check | TC-SEC-06, TC-SEC-07 |
| **A05 Security Misconfiguration** | Wildcard CORS, debug diagnostics in production | CORS validator rejects `*`; diagnostics need `ATTENDO_ENVIRONMENT=dev` **and** a localhost host | TC-SEC-09 |
| **A06 Vulnerable Components** | Outdated npm packages | `npm audit` found 5 transitive advisories (Phase 1 §4.3); recommendation: `npm audit fix` | Phase 1 |
| **A07 Identification & Authentication Failures** | Expired/revoked tokens, unverified emails, weak passwords | `verify_id_token` + `tokens_valid_after`; email verification; 12-char policy; recent sign-in for deletion | TC-SEC-01, TC-SEC-02 |
| **A08 Software & Data Integrity Failures** | Race conditions creating duplicate or lost records | Firestore transactions; `create()` on natural keys; optimistic concurrency on correction | TC-DB series |
| **A09 Logging & Monitoring Failures** | Attacks not visible | Warning logs per token-rejection category; exception logs per service; `/health`, `/firebase-check`. Limitation: no centralized alerting | TC-SEC-10 |
| **A10 SSRF** | — | Backend makes no requests to user-supplied URLs; invitation URLs are built from server config only | n/a |

## 6. Replay and expired-QR protection (proxy-attendance defence)

Check-in is accepted only when **all** of the following hold inside one Firestore transaction (`check_in_student()`):

1. Caller has a verified Firebase identity with `role == student` and is not being deleted.
2. `sha256(token)` exists in `attendanceTokenLookup` **and** equals the session's *current* `qrTokenHash` (an older, replaced token fails even before it expires).
3. `expiresAt > server_now` on both the lookup and the session (30 s lifetime; the phone's clock is not used).
4. Session `status == active`, `finalizationStatus == not_started`, and it is the class's `activeAttendanceSessionId`; class not archived.
5. The class selected in the app equals the token's class (`409` otherwise).
6. Student is enrolled in that class (`403` otherwise).
7. No record exists yet for this student in this session (`409 Attendance has already been recorded`); the document ID is the student UID, so concurrent duplicates are also refused.

Residual risk (state honestly): a student physically present can still photograph the screen and send it to an absent, enrolled classmate who scans it within the remaining seconds of that token. The 30-second window and per-session single record limit this risk but cannot remove it; geolocation or device binding would be future work (the code explicitly drops legacy `latitude/longitude` fields, so no location check exists).

## 7. Known limitations (for Chapter 5)

1. First-time Google sign-in in the student app creates a profile with an empty `studentNumber`, which `firestore.rules` rejects. Email/Password registration is the supported path.
2. No rate limiting or account-lockout at the API layer (Firebase Auth throttles sign-in attempts on its side).
3. No security headers (CSP, HSTS) are configured in the repository; they depend on the hosting platform.
4. Collection-group indexes for `enrollments.studentId`/`records.studentId` are now declared in `fieldOverrides`; they must be deployed before the demo (see `02-database-design.md` §5).
5. Logs include Firebase UIDs; there is no centralized monitoring or alerting.
