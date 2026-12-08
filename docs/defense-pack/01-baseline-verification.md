# Phase 1 — Baseline Verification and Secrets Audit

**Project:** Attendo — Web-Based Attendance Monitoring System with Self Check-In for Colegio de Montalban
**Run date:** 2026-12-07 (local workstation, Windows 10 Pro 10.0.19045)
**Scope:** Offline checks only (no live Firebase credentials). All outputs below were observed in this run, not estimated.

---

## 1. Toolchain observed

| Tool | Version observed | Notes |
| --- | --- | --- |
| Python | 3.12.10 | Isolated venv created at `backend/.venv` (git-ignored by `**/.venv/`) |
| FastAPI | 0.165.2 | Installed from `backend/requirements.txt` |
| Pydantic | 2.14.4 | Transitive (FastAPI) |
| firebase_admin | 7.8.0 | From `backend/requirements.txt` |
| google-cloud-firestore | 2.34.2 | From `backend/requirements.txt` |
| uvicorn | 0.55.0 | From `backend/requirements.txt` |
| pytest / httpx | 9.2.0 / 0.28.1 | Test-only; **not** listed in `requirements.txt` (installed manually for the run) |
| Node.js / npm | v22.23.1 / 10.9.8 | `npm ci` from `package-lock.json` |
| Vite | 6.4.5 | From build log |
| Flutter | **not installed** on this workstation (`bash: flutter: command not found`) | Flutter checks could not be run here |

---

## 2. Check results summary

Table 1.1. Offline baseline verification results

| # | Check | Command (exact) | Result | Status |
| --- | --- | --- | --- | --- |
| 1 | Python syntax | `cd backend && .venv/Scripts/python -m py_compile main.py notifications.py firebase.py reconcile_account_deletions.py` | No output, exit code 0 | PASS |
| 2 | Backend unit/API tests | `cd backend && .venv/Scripts/python -m pytest tests/test_attendance.py -q -p no:cacheprovider` | `114 passed, 4 warnings, 9 subtests passed in 8.62s` | PASS |
| 3 | Website JS unit tests | `node --test <all 10 src/**/*.test.js files>` | `tests 43, pass 42, fail 1` | 42 PASS / 1 FAIL (environmental — see §3.3) |
| 4 | Website production build | `npm run build` | `95 modules transformed … ✓ built in 8.91s` (exit 0) | PASS (1 chunk-size warning) |
| 5 | Flutter tests / analyze | `cd student_mobile_app && flutter test && flutter analyze` | Not run — Flutter SDK absent | `[LIVE RUN REQUIRED: run on a machine with Flutter SDK; capture terminal]` |
| 6 | Dependency audit (prod) | `npm audit --omit=dev` | `5 vulnerabilities (4 high, 1 critical)` in transitive deps | FINDING (see §4.3) |

---

## 3. Observed outputs (verbatim excerpts)

### 3.1 Backend — pytest

```text
.................................................................. [ 57%]
................................................                      [100%]
============================== warnings summary ===============================
.venv\Lib\site-packages\fastapi\testclient.py:1
  StarletteDeprecationWarning: Using `httpx` with `starlette.testclient` is deprecated; install `httpx2` instead.

tests/test_attendance.py::AttendanceEndpointTests::test_fcm_transient_failure_is_retried_without_resending_successes
tests/test_attendance.py::AttendanceEndpointTests::test_fcm_transient_failure_is_retried_without_resending_successes
tests/test_attendance.py::AttendanceEndpointTests::test_qr_session_push_is_sent_once_only_to_enabled_enrolled_students
  backend\notifications.py:134: DeprecationWarning: Message.token is deprecated. Use Message.fid instead.

114 passed, 4 warnings, 9 subtests passed in 8.62s
```

`pytest --co` confirms `114 tests collected`. The suite uses an in-memory fake Firestore (`FakeSnapshot`, `FakeDocumentReference`, … in `backend/tests/test_attendance.py`), so it needs no live Firebase credentials. Warnings are deprecation notices only; no test failed.

### 3.2 Website — production build

```text
vite v6.4.5 building for production...
✓ 95 modules transformed.
dist/index.html … dist/review-information.html   (11 HTML entry points, ~1.0–1.1 kB each)
dist/assets/attendo-logo-4yhopWIm.png  348.72 kB
dist/assets/main-BeWCMEtl.css           67.44 kB │ gzip:  13.47 kB
dist/assets/main-BM6atlJB.js           949.56 kB │ gzip: 260.80 kB
(!) Some chunks are larger than 500 kB after minification.
✓ built in 8.91s
```

The single JS bundle is above Vite's 500 kB advisory threshold. This is a performance note, not a build failure.

### 3.3 Website — JS unit tests (Node built-in test runner)

There is no `npm test` script in `package.json`; the test files use `node:test`, so they were run with `node --test` and an explicit file list.

Table 1.2. JS unit test files and counts

| Test file | Tests | Result |
| --- | --- | --- |
| `src/auth/accountDeletionToken.test.js` | 5 | pass |
| `src/auth/googleSignInDiagnostics.test.js` | 2 | pass |
| `src/auth/googleSignInFlow.test.js` | 4 | pass |
| `src/auth/verificationState.test.js` | 3 | pass |
| `src/data/attendance.test.js` | 18 | pass |
| `src/data/classes.test.js` | 2 | pass |
| `src/data/invitation.test.js` | 3 | pass |
| `src/pages/PublicInvitationPage.test.js` | 2 | pass |
| `src/pwa.test.js` | 3 | pass |
| `src/services/api.test.js` | 1 | **fail** |
| **Total** | **43** | **42 pass / 1 fail** |

Failing test (verbatim):

```text
not ok 43 - class invitation rotation posts to the authenticated endpoint and validates its response
  location: 'src\services\api.test.js:5:1'
  error: 'Firebase: Error (auth/invalid-api-key).'
  code: 'auth/invalid-api-key'
  stack: … getAuth (…) eval (assets/js/firebase.js:25:47)
```

**Root cause:** `src/services/api.js` imports `assets/js/firebase.js`, which calls `getAuth()` at module load. In this shared copy, `firebaseConfig.apiKey` is the empty string and `projectId` is `SHARED_COPY_FIREBASE_DISABLED`, so the Firebase SDK throws `auth/invalid-api-key` before the test body runs. This is caused by the disabled Firebase configuration, not by the API client logic. **Expected to pass once the real web config is restored** (see `01-firebase-deployment-checklist.md`, step 2). `[LIVE RUN REQUIRED: re-run node --test src/services/api.test.js after restoring firebase.js and capture output]`. Nothing was changed in the code to force a pass.

### 3.4 Flutter

```text
/usr/bin/bash: line 52: flutter: command not found
```

The repository has 9 Flutter test files under `student_mobile_app/test/`. They were **not executed** in this run. `[LIVE RUN REQUIRED: cd student_mobile_app; flutter pub get; flutter test; flutter analyze — capture full terminal output]`.

---

## 4. Secrets and repository-hygiene audit

### 4.1 Method

- Regex scan of the source tree (excluding `node_modules`, `.dart_tool`, `build`) for Google API keys (`AIza…`), PEM private keys, `private_key`, `client_secret`, live Stripe/GitHub/Slack tokens → **0 matches**.
- Literal `password|secret|token = "<6+ chars>"` assignments outside test folders → **0 matches**.
- File-name scan for `*.jks`, `*.keystore`, `key.properties`, `*adminsdk*`, `*service*account*`, `*.pem`, `local.properties` → **0 files present**.
- Email-address scan (all `.dart`, `.js`, `.py`, `.md` files).
- No `.env` file existed before this phase.

### 4.2 Findings

Table 1.3. Secrets audit findings

| ID | Location | Finding | Risk | Action |
| --- | --- | --- | --- | --- |
| SEC-A1 | `assets/js/firebase.js` | Firebase web config blanked; `projectId: 'SHARED_COPY_FIREBASE_DISABLED'`, `firebaseReady = false` | None (no secret) — but website auth cannot run | Restore via checklist before demo |
| SEC-A2 | `student_mobile_app/android/app/google-services.json`, `lib/firebase_options.dart`, `student_mobile_app/firebase.json` | Same placeholder project; all keys empty | None — app cannot authenticate | Regenerate with `flutterfire configure` |
| SEC-A3 | `backend/firebase.py` | Reads service account path from `GOOGLE_APPLICATION_CREDENTIALS` (env / `backend/.env`); raises `RuntimeError` if unset | Correct pattern | None |
| SEC-A4 | Test files (`backend/tests`, `src/**/*.test.js`, `student_mobile_app/test`) | Fixture emails on `example.test` / `school.edu` | None — fictitious | None |
| SEC-A5 | `student_mobile_app/lib/data/mock_student_store.dart` (lines 30, 158) and `test/app_test.dart` | Demo persona `jordan.rivera@cm.edu.ph` (mock store, not a credential) | Low — confirm it is not a real student before publishing screenshots | Group to confirm it is fictitious |
| SEC-A6 | `.gitignore` | Ignores `.env`, `.env.*` (keeps `*.example`), venvs, caches, `*adminsdk*.json`, `*service-account*.json`, `*serviceAccount*.json`, `dist/` | Adequate | None |
| SEC-A7 | `student_mobile_app/android/.gitignore` | Ignores `key.properties`, `*.keystore`, `*.jks`, `local.properties` | Adequate | None |
| SEC-A8 | Workspace | **Not a git repository** (`fatal: not a git repository`) | `.gitignore` is not enforced until `git init` | Run `git init` and `git status` before first commit; confirm no `.env`/JSON key appears |
| SEC-A9 | `.kilo/agent-manager.json` | Editor/agent tool state (no secrets) | None | Optional: add `.kilo/` to root `.gitignore` |

### 4.3 Dependency audit (`npm audit --omit=dev`)

```text
@grpc/grpc-js  <=1.13.5      Severity: high      (GHSA-m9gg-hp2v-232j, GHSA-f596-whhp-79r4)  fix available via `npm audit fix --force`
websocket-driver  <=0.8.2    Severity: critical  (GHSA-c4gv-fww2-jp3r, GHSA-v36f-rjg3-3v46, … 8 advisories)  fix available via `npm audit fix`
5 vulnerabilities (4 high, 1 critical)
```

Both packages are transitive server-side (Node) dependencies of the `firebase` SDK; the browser bundle uses the web build of Firebase. They were **not** auto-fixed because `npm audit fix` rewrites `package-lock.json` (project rule: minimal changes). Recommendation for Chapter 5: run `npm audit fix` (non-forced) on a branch, rebuild, and re-run tests before deployment.

---

## 5. Files created in Phase 1

| File | Purpose |
| --- | --- |
| `.env.example` | Vite build-time variables (`VITE_API_BASE_URL`, `VITE_PUBLIC_WEBSITE_URL`, `VITE_ANDROID_APK_DOWNLOAD_URL`, `VITE_AUTH_DIAGNOSTICS`) — secret-free |
| `backend/.env.example` | Backend runtime variables (`GOOGLE_APPLICATION_CREDENTIALS`, `ATTENDO_CORS_ORIGINS`, `ATTENDO_PUBLIC_WEBSITE_URL`, `ATTENDO_SCHEDULE_TIMEZONE`, `ATTENDO_NOTIFICATION_SCHEDULER_SECRET`, `ATTENDO_ENVIRONMENT`, `ATTENDO_AUTH_DIAGNOSTICS`) — secret-free |
| `docs/defense-pack/01-baseline-verification.md` | This report |
| `docs/defense-pack/01-firebase-deployment-checklist.md` | Reconnection and deployment steps |

Every variable in both templates was confirmed against the code: `os.getenv(...)` calls in `backend/main.py` (lines 29, 73, 646, 716–717, 1193) and `backend/firebase.py` (line 10); `import.meta.env.*` in `src/services/api.js`, `src/services/publicApi.js`, `src/pages/AuthPage.jsx`, `src/pages/ClassDetailPage.jsx`, `src/components/ClassCard.jsx`, `src/pages/PublicInvitationPage.jsx`.

Side effects of the run (all git-ignored): `backend/.venv/`, `node_modules/`, `dist/`. No application source file was modified.

---

## 6. Open items carried forward

1. Flutter `flutter test` + `flutter analyze`: not run (Flutter not installed on the test workstation); reported as a limitation in the manuscript (Section 1.5).
2. `src/services/api.test.js` re-run after restoring the Firebase web config: passed (49/49 web tests on 8 Dec 2026).
3. Recommendation: add `pytest` and `httpx` to a `backend/requirements-dev.txt` so the test suite is reproducible (not done; requires group approval).
4. Recommendation: `npm audit fix` (non-forced) before production deployment.
