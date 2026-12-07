# Attendo FastAPI backend

## Class invitation previews

`POST /public/class-invitations/preview` accepts a class code without
authentication for the public invitation page. It returns only the class name,
section, optional subject, and verified instructor display name. It does not
return a class document ID, the invitation code, class schedule, or student
information. The authenticated `POST /student/enrollments/preview` and
`POST /student/enrollments` routes remain the app's preview and enrollment
flow; enrollment checks the class and instructor association, active state,
attendance lock, and duplicate enrollment transactionally.

Set `ATTENDO_PUBLIC_WEBSITE_URL` to the HTTPS website origin so the existing
instructor invitation API returns HTTPS `/join/<code>` links. When unset it
continues returning `attendo://join/<code>` for compatibility. Add that public
website origin to `ATTENDO_CORS_ORIGINS` so browsers can request previews.

## QR token lifetime

QR tokens expire after exactly 30 seconds in every environment. The instructor
website refreshes the QR code on the same 30-second interval and displays the
countdown from the expiration timestamp returned by the backend. The backend
stores that expiration with both the token lookup and attendance session, and
rejects check-ins at or after expiration. Environment variables cannot extend
the token lifetime.

## Student push notifications

The student app sends one push type: an alert when an instructor successfully
starts a QR attendance session. The single student preference controls this
alert. Device tokens are stored in the private
`users/{uid}/pushNotificationDevices` subcollection and are written/read only
by the authenticated backend. Notification delivery is restricted to current
enrollments and the student's enabled preference.

Set `ATTENDO_SCHEDULE_TIMEZONE` to the IANA timezone used for instructor-entered
class times (for example `Asia/Manila`). Newly created classes persist this
timezone; older classes use the configured default. Keep `tzdata` installed on
hosts without an operating-system IANA timezone database.

QR notification retries require a scheduler outside this FastAPI process.
Configure Cloud Scheduler (or an equivalent durable scheduler) to make an
authenticated `POST /internal/notifications/run-scheduler` request every
minute, with the `X-Attendo-Scheduler-Secret` header set from
`ATTENDO_NOTIFICATION_SCHEDULER_SECRET`. Use a randomly generated secret stored
in Secret Manager, enable scheduler retries, and monitor non-2xx responses.
Successful session starts create deterministic Firestore outbox entries and
delivery records; transient FCM failures retry with backoff and invalid tokens
are deactivated.
Deploy the `pushNotificationOutbox` composite index from the repository's
`firestore.indexes.json` before enabling the scheduler.
The outbox and recipient leases prevent ordinary duplicate sends. FCM has no
provider idempotency key, so a process crash after FCM accepts a message but
before Firestore records success can still produce a rare duplicate on retry.

Firebase Console setup: enable Firebase Cloud Messaging for the project; make
sure the Android app registered in Firebase uses application ID
`com.attendo.student`; provide the matching `google-services.json` to the
Android app; and run the backend with a service account authorized to send FCM
messages and access Firestore. Android 13+ asks for notification permission
when the student enables push notifications. A denied permission leaves the
setting disabled and can be changed in Android app settings.
