# Attendo Student Mobile App

Flutter and Dart Android app for students. Firebase Authentication handles student sign-in, while the FastAPI backend provides class, enrollment, profile update, attendance, and push-preference APIs. The app uses Cloud Firestore directly to read and create the student's initial profile; later profile updates and other application data operations go through the authenticated backend. Theme and accent-color preferences are saved locally on the device.

## Authentication and student profiles

Students can create an email/password account or use **Continue with Google**. Email/password accounts must verify their email before entering the app; Google sign-in does not require an additional email-verification step. Password recovery is also provided through Firebase Authentication.

Email/password registration creates the initial `users/{uid}` profile directly in Firestore. Google sign-in also attempts to create an initial profile, then the app asks for any required profile details. Subsequent profile changes use `PUT /student/profile` on FastAPI. The checked-in `firestore.rules` requires a formatted student number when a client creates a profile, while the first-time Google profile creation currently supplies an empty student number. This source-level mismatch may prevent first-time Google onboarding under those rules; confirm the deployed rules and intended onboarding flow before relying on it.

The app initializes Firebase using `lib/firebase_options.dart`; Android also uses the Google Services Gradle plugin and the matching `google-services.json`. Configure these for the intended Firebase project and ensure the Android registration uses application ID `com.attendo.student`. Firebase project identifiers and enabled providers must match the environment; do not put Firebase Admin credentials in the app.

## Run locally

Install Flutter and Android tooling. From this directory, fetch the dependencies declared in `pubspec.yaml` and run on an Android emulator:

```shell
flutter pub get
flutter run --dart-define=ATTENDO_API_BASE_URL=http://10.0.2.2:8000
```

`10.0.2.2:8000` reaches a FastAPI service running on the development host from the default Android emulator. For a physical device, use a backend URL reachable on that device's network. The API URL defaults to `http://10.0.2.2:8000` and can be overridden with the `ATTENDO_API_BASE_URL` Dart define. Android debug/profile builds permit local HTTP; use HTTPS for a deployed backend. The backend requires its own Firebase Admin credentials and Firebase/Firestore access; see [`../backend/README.md`](../backend/README.md) for notification and service configuration details.

To build a release APK, configure the Android release signing properties expected at `android/key.properties`, then run:

```shell
flutter build apk --release
```

The repository does not establish a release distribution pipeline. Keep signing credentials and keystores out of source control.

## Class invitations and enrollment

Students can enter a class code or open an instructor invitation. The app previews the class through the authenticated `POST /student/enrollments/preview` endpoint and enrolls through `POST /student/enrollments`; enrolled class lists, classmate information, and attendance history are also loaded from FastAPI. Enrollment checks the invitation and class state on the backend. Rotating an invitation code invalidates older codes.

Android handles custom links in the form `attendo://join/XXXX-XXXX` and opens the join screen with the code prefilled. It also supports HTTPS `/join/<class-code>` links when the configured host matches. Set the same host in the Gradle `attendoInviteHost` property or `ATTENDO_INVITE_HOST` environment variable and the `ATTENDO_INVITE_HOST` Dart define when building. The app retains an opened invitation in memory through sign-in, registration, and email verification while its process remains alive; deferred linking after installation or process termination is not implemented, so reopen the original invitation in those cases.

The Android manifest includes an `autoVerify` intent filter for the configured HTTPS host. To have Android verify those links, serve `/.well-known/assetlinks.json` for that host with application ID `com.attendo.student` and the SHA-256 fingerprint of the signing certificate used by the app. For Play distribution, use the Play App Signing certificate. The repository does not include this domain association file or a release certificate fingerprint, so live domain verification depends on deployment configuration.

## QR attendance check-in

QR scanning submits attendance to the backend; the scanner does not simulate sample check-ins. From an enrolled class's details, tap **Scan QR code for attendance** and scan the current QR code displayed by the instructor.

1. The scanner reads the QR token and checks its expected format.
2. The app sends the token and selected class ID to `POST /student/attendance/check-in` with the signed-in student's Firebase ID token.
3. FastAPI verifies the student identity/profile and checks the token hash and 30-second expiry, that the class is not archived, that the related attendance session is active, and that the token belongs to the selected class and session. It also verifies current enrollment and rejects duplicate check-ins.
4. The backend transactionally saves a `Present` attendance record and returns it. The app displays the returned result or an error from the check-in request.

The instructor website refreshes its QR token every 30 seconds. Scan the currently displayed code; an expired, replaced, or ended-session token is rejected. Students can review attendance history in the class details screen. Ending the session and creating absent records for students without a check-in are backend operations initiated by the instructor website; see the root [`../README.md`](../README.md) and [`../backend/README.md`](../backend/README.md) for project-wide attendance and token behavior.

## Email verification links

The email-verification screen lets students resend the Firebase verification email and refresh their status after returning to Attendo by tapping **I've Verified My Email**. The configured email action continues through the website's student email confirmation page. Android also recognizes the `attendo://verify-email` callback if one is provided by a verification flow; normal verification instructions ask the student to return to the app and refresh their status. Invitation codes opened before verification remain in memory while the app stays open.

## Push notifications

Students can enable or disable push alerts in the app. The app requests Android notification permission when enabling notifications, registers its Firebase Cloud Messaging device token with FastAPI, and synchronizes the preference with the backend. The implemented push type is an alert when an instructor starts a QR attendance session. Delivery requires Firebase Cloud Messaging configuration and backend credentials; retry processing requires an external scheduler. See [`../backend/README.md`](../backend/README.md) for backend setup, scheduler requirements, and retry behavior.
