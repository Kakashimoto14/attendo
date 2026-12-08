# Phase 3 — HCI Usability Kit (Ch. 3.4, Ch. 4.7, Ch. 5.6, Appendix F)

Evidence references point to components and tests that exist in the repository. **No usability survey was conducted** (time constraints; SUS presented as a formality with the faculty's permission). The SUS section below therefore shows the scoring of an **illustrative, simulated dataset** (`sus_illustrative.csv`, codes SIM-01 to SIM-10), clearly labelled and never presented as real respondents. Replace it with real responses when the study is run.

---

## 1. Nielsen's 10 usability heuristics: compliance matrix

Table 3.x. Heuristic compliance of the Attendo interfaces

| # | Heuristic | Instructor website (React PWA) | Student app (Flutter) | Evidence |
| --- | --- | --- | --- | --- |
| H1 | Visibility of system status | Skeleton placeholders while loading (`PageSkeleton.jsx`, `role="status"`); `aria-live` notices (`useNotice.jsx`, `AppShell.jsx`); QR countdown to `expiresAt`; Present/Absent totals with loading state | Skeleton class cards on first load; pending state during class removal; check-in result shown after a scan | `src/components/PageSkeleton.jsx`; `js::attendance.test.js#27`; `dart::app_test::"initial class load shows skeleton cards before results arrive"`, `"class removal shows pending state and blocks duplicate requests"` |
| H2 | Match between system and real world | School vocabulary: *Class, Section, Room, Present/Absent, Attendance Sheet, Attendance Log*; weekday and time picker for schedules; Excel output with one worksheet per section | Student number `NN-NNNNN` (CDM ID format); year levels "1st Year…"; weekly calendar | `SegmentedTimePicker.jsx`; `js::attendance.test.js#32`; `dart::calendar_schedule_test` |
| H3 | User control and freedom | Cancel on every modal (`ModalDialog.jsx`); archive is reversible (Archived page → Restore); record corrections after finalization | Leave class; cancel Google account linking without changes; "Scan Again"; sign out from the incomplete-profile prompt | `ClassCard.jsx` (Cancel); `dart::app_test::"cancelling Google account linking leaves the account unchanged"`, `dart::qr_scanner_screen_test::"Scan Again restarts the owned camera controller"` |
| H4 | Consistency and standards | One `AppShell` (sidebar/topbar) for all pages; shared `ModalDialog`, `PasswordField`, `Icon`; same status words in sheet, log and export | Bottom navigation + floating join button on every main tab; same class colours as the website | `src/components/AppShell.jsx`; `dart::app_test::"floating join shortcut and bottom navigation work"`, `dart::calendar_schedule_test::"shared class color stays readable…"` |
| H5 | Error prevention | Field limits that match the backend (`maxLength` 80/40/50, `required`); live password checklist; delete only after archive + confirmation; correction sends `expectedStatus` to avoid overwriting a newer change; QR auto-refresh avoids expired codes | Malformed QR rejected before any request; repeated detection submits once; profile form validation | `CreateClassDialog.jsx:122–134`; `AuthPage.jsx:135`; `confirmDeleteClass`, `confirmAttendanceCorrection`; `dart::qr_scanner_screen_test::"a malformed QR value is rejected…"` |
| H6 | Recognition rather than recall | Placeholders (`e.g. BSIT 3-A`, `e.g. Room 204`); invitation link/code visible on class detail; search hints ("Search student name or number") | Invitation preview shows class/instructor before joining; selected class shown during scanning | `CreateClassDialog.jsx`; `AttendanceSheetPage.jsx` (`aria-label`, placeholder); `POST /student/enrollments/preview` |
| H7 | Flexibility and efficiency of use | Search + status filters; date-range and multi-class export with Select All/Deselect All; installable PWA | Deep links `attendo://join/<code>` and HTTPS `/join/<code>`; pull-to-refresh; push alert when a session starts | `js::attendance.test.js#24`; `dart::app_test::"deep links resolve valid class codes"`, `"pull to refresh removes classes archived by the backend"` |
| H8 | Aesthetic and minimalist design | Card-based dashboard, one accent colour per class, light/dark appearance settings | Settings simplified (help section removed, required controls kept); compact-width layouts | `src/styles/app.css`; `dart::app_test::"Settings removes help section and keeps required controls"`, `"bottom navigation and calendar fit compact Android widths"` |
| H9 | Help users recognize, diagnose and recover from errors | Plain-language messages per HTTP status (`api.js:28–29`, e.g. "Your session is invalid or expired. Please sign in again."); Retry buttons on failed loads; timeout message after 15 s | Retryable error on the People tab; check-in errors shown with retry; safe feedback for Google errors | `src/services/api.js`; `dart::app_test::"People tab shows a retryable error and then renders classmates"`, `dart::qr_scanner_screen_test::"check-in errors are shown and can be retried"` |
| H10 | Help and documentation | Password rule checklist; app download guidance on the public invitation page; verification instructions | Camera-permission explanation and retry; verification screen instructions | `js::PublicInvitationPage.test.js#38`; `dart::qr_scanner_screen_test::"a denied camera request can be retried"` |

Accessibility notes (supporting H4/H8): ARIA labels and live regions in the website (`aria-label="Main navigation"`, `role="alert"`); a colour-contrast test for class colours in the app (`class_color_accessibility_test.dart`).

---

## 2. Usability test script (5 tasks)

**Participants:** 5–10 (≥3 instructors/faculty or proxies, ≥3 students). **Moderator** reads the scenario aloud and does not help. **Observer** records time, errors and comments. **Setting:** laptop (Chrome) + Android phone, live backend. **Consent:** read the consent statement in §2.3 first.

Table 4.x. Usability test tasks

| Task | User | Scenario (read aloud) | Success criteria | Measures |
| --- | --- | --- | --- | --- |
| T1 | Instructor | "Sign in to Attendo and create a class named *Information Management*, section *BSIT 3-A*, Room 204, every Monday 8:00–10:00 AM." | Class card appears on dashboard | Completion (Y/N), time (s), errors, help requests |
| T2 | Instructor | "Share the class with your students: find the invitation link or code." | Participant shows/copies the link or code | Same |
| T3 | Student | "Open the Attendo student portal in your phone's browser, create an account, and join the class using the code your instructor shared." | Account created and class appears in the student's class list | Same |
| T4 | Instructor + Student | Instructor: "Start attendance for today." Student: "Mark yourself present by scanning the QR code." | Student sees success; instructor sheet shows *Present* | Same + number of scan attempts |
| T5 | Instructor | "End the session, then change one student's status from Absent to Present in the attendance log and export the report to Excel." | Correction saved; `.xlsx` downloaded | Same |

Post-task question (after each task, 1–7): "Overall, this task was: Very difficult (1) … Very easy (7)" (Single Ease Question).

### 2.1 Observation sheet (one per participant)

| Participant code | Role | Task | Completed (Y/N) | Time (s) | Errors | Help needed | SEQ (1–7) | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P01 | | T1 | | | | | | |
| P01 | | T2 | | | | | | |
| … | | | | | | | | |

### 2.2 Metrics to report in Chapter 4.7

- Task completion rate = completed attempts ÷ total attempts × 100.
- Mean time on task per task.
- Error rate per task.
- Mean SEQ per task.
- SUS score (§3): computed with `compute_sus.py` from the collected responses (illustrative data only in this submission).

### 2.3 Consent statement

"You are invited to evaluate Attendo, a capstone project of Colegio de Montalban. Participation is voluntary and you may stop at any time. We will record only your role, task times, errors and questionnaire answers under a participant code (P01, P02…). No names, student numbers or photos of you will be published. Demo accounts are used, not your own. Do you agree to participate?" ☐ Yes ☐ No

---

## 3. System Usability Scale (SUS): Google Forms version

**Form title:** Attendo — System Usability Scale
**Section 1 (required):** Participant code (short answer, e.g., P01) · Role (multiple choice: Instructor / Student) · "I agree to participate" (checkbox)
**Section 2:** Ten linear-scale questions, 1 = *Strongly disagree*, 5 = *Strongly agree*, all required. Keep the original order and wording (Brooke, 1996), with "system" replaced by "Attendo":

1. I think that I would like to use Attendo frequently.
2. I found Attendo unnecessarily complex.
3. I thought Attendo was easy to use.
4. I think that I would need the support of a technical person to be able to use Attendo.
5. I found the various functions in Attendo were well integrated.
6. I thought there was too much inconsistency in Attendo.
7. I would imagine that most people would learn to use Attendo very quickly.
8. I found Attendo very cumbersome to use.
9. I felt very confident using Attendo.
10. I needed to learn a lot of things before I could get going with Attendo.

**Section 3 (optional):** "What did you like most?" · "What should be improved?" (paragraph)

### 3.1 Scoring formula

For each respondent:

- Odd items (1, 3, 5, 7, 9): contribution = response − 1
- Even items (2, 4, 6, 8, 10): contribution = 5 − response
- **SUS = (sum of the 10 contributions) × 2.5** → range 0–100

Group score = mean of individual SUS scores (also report SD, min, max, n).

Google Sheets formula (responses in columns D–M, one respondent per row, starting at row 2):

```text
=((D2-1)+(5-E2)+(F2-1)+(5-G2)+(H2-1)+(5-I2)+(J2-1)+(5-K2)+(L2-1)+(5-M2))*2.5
```

### 3.2 Interpretation (Bangor, Kortum & Miller, 2009; Sauro, 2011)

Table 4.x. SUS interpretation guide

| SUS score | Adjective rating | Acceptability |
| --- | --- | --- |
| ≥ 85 | Excellent | Acceptable |
| 71–84 | Good | Acceptable |
| 68 | Industry average (≈50th percentile) | — |
| 51–70 | OK | Marginal |
| ≤ 50 | Poor | Not acceptable |

Result tables for the manuscript:

Table 4.x. SUS results per respondent

| Participant | Role | Q1 | Q2 | Q3 | Q4 | Q5 | Q6 | Q7 | Q8 | Q9 | Q10 | SUS |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| SIM-01 | Instructor (simulated) | 4 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 75.0 |
| SIM-02 | Instructor (simulated) | 4 | 2 | 5 | 2 | 4 | 1 | 4 | 2 | 4 | 3 | 77.5 |
| SIM-03 | Instructor (simulated) | 3 | 2 | 4 | 3 | 4 | 2 | 4 | 2 | 3 | 3 | 65.0 |
| SIM-04 | Student (simulated) | 5 | 1 | 5 | 2 | 4 | 1 | 5 | 1 | 4 | 2 | 90.0 |
| SIM-05 | Student (simulated) | 4 | 2 | 4 | 1 | 5 | 2 | 5 | 2 | 4 | 1 | 85.0 |
| SIM-06 | Student (simulated) | 4 | 1 | 5 | 2 | 4 | 2 | 4 | 1 | 5 | 2 | 85.0 |
| SIM-07 | Student (simulated) | 3 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 4 | 2 | 72.5 |
| SIM-08 | Student (simulated) | 5 | 2 | 4 | 1 | 4 | 1 | 5 | 2 | 5 | 2 | 87.5 |
| SIM-09 | Student (simulated) | 4 | 3 | 4 | 2 | 3 | 2 | 4 | 2 | 4 | 3 | 67.5 |
| SIM-10 | Student (simulated) | 4 | 2 | 5 | 1 | 4 | 2 | 5 | 1 | 4 | 2 | 85.0 |

Illustrative mean SUS: 79.0 (SD 8.8, n = 10 simulated sets; instructors 72.5, students 81.8) · Interpretation if it were real data: *Good*, above the benchmark of 68. **These are not survey results;** see `sus-illustrative-results.md` and Appendix F of the manuscript.

---

## 4. Screenshot shot-list (Appendix E / F evidence)

Naming: `FigX.Y_<short-name>.png`. Crop to the relevant area. Blur or avoid any real token, email, API key or student data; use only demo accounts.

Table A.x. Required screenshots

| # | Shot | How to capture | Proves | Manuscript location |
| --- | --- | --- | --- | --- |
| S01 | Terminal: `uvicorn main:app --reload` running | PowerShell in `backend/` | Backend runs | Ch. 4.4 / App. H |
| S02 | Terminal: `pytest` → `116 passed` | `.venv\Scripts\python -m pytest tests/test_attendance.py -q` | Automated API tests | Ch. 4.4 |
| S03 | Terminal: `npm test` summary (49/49) | any time | Frontend unit tests | Ch. 4.3 |
| S04 | Terminal: `flutter test` + `flutter analyze` | `student_mobile_app/` | Mobile tests | Ch. 4.3 |
| S05 | Terminal: `npm run build` success | repo root | Build | Ch. 4.9 |
| S06 | Swagger `/docs` operation list (36) | `http://127.0.0.1:8000/docs` | API documentation | Ch. 3.6.2 / App. B |
| S07 | Swagger: one expanded endpoint (check-in schema) | `/docs` → `POST /student/attendance/check-in` | Request validation | App. B |
| S08 | Postman: Create class `201` | Folder 02 | CRUD Create | Ch. 4.4 |
| S09 | Postman: Get classes `200` | Folder 02 | Read | Ch. 4.4 |
| S10 | Postman: Patch class `200` | Folder 02 | Update | Ch. 4.4 |
| S11 | Postman: Delete archived class `204` (and `409` before archive) | Folder 02 | Delete | Ch. 4.4 |
| S12 | Postman: check-in `201 Present` | Folder 03 | Core workflow | Ch. 4.4 |
| S13 | Postman: `401` no token / invalid token | Folder 04 | Authentication | Ch. 4.6 |
| S14 | Postman: `403` student on instructor route | Folder 04 | Authorization | Ch. 4.6 |
| S15 | Postman: `422` invalid payload | Folder 04 | Validation | Ch. 4.6 |
| S16 | Postman: `401` replaced/expired QR, `409` duplicate | Folder 04 | Replay protection | Ch. 4.6 |
| S17 | Postman Runner summary (all folders) | Runner → Run collection | Overall API QA | Ch. 4.4 |
| S18 | Firestore console: records **before** check-in | Console → classes → … → records | DB state | Ch. 4.5 |
| S19 | Firestore console: records **after** check-in (`Present`) | same path | DB write | Ch. 4.5 |
| S20 | Firestore console: correctionHistory document | after correction | Audit trail | Ch. 4.5 |
| S21 | Firestore Rules tab + Rules Playground deny/allow | Console → Rules | Client rules | Ch. 3.7 / 4.6 |
| S22 | Firestore Indexes tab | Console → Indexes | ADBMS indexes | Ch. 3.3 |
| S23 | Website at 390 px (mobile) — dashboard and class detail | DevTools device toolbar | Responsiveness | Ch. 4.8 |
| S24 | Website at 768 px (tablet) | same | Responsiveness | Ch. 4.8 |
| S25 | Website at 1440 px (desktop) | same | Responsiveness | Ch. 4.8 |
| S26 | Class detail with live QR + countdown | Website | 30 s QR | Ch. 3.5 |
| S27 | Student app: join preview, class list, QR scanner, success | Phone screenshots | Mobile UX | Ch. 3.4 |
| S28 | Attendance sheet with search/filter | Website | FR-15 | Ch. 3.4 |
| S29 | Attendance log correction dialog | Website | FR-16 / H5 | Ch. 3.4 |
| S30 | Exported Excel workbook open | Excel | FR-17 | Ch. 4.3 |
| S31 | DevTools → Application → Manifest | `npm run preview` (production build) | PWA | Ch. 4.9 |
| S32 | DevTools → Application → Service Workers (activated) | same | PWA | Ch. 4.9 |
| S33 | DevTools Network "Offline" → offline page | same | PWA offline | Ch. 4.9 |
| S34 | Lighthouse report (all categories) | DevTools → Lighthouse, incognito | Performance/accessibility | Ch. 4.9 |
| S35 | Google Form SUS summary + scoring sheet | Forms → Responses | HCI evaluation | Ch. 4.7 / App. F |
| S36 | Uvicorn console showing a `Firebase ID token rejected category=…` warning | after S13 | Logging | Ch. 4.6 |
