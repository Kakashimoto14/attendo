import sys
import types
import unittest
import hashlib
import os
import threading
from collections.abc import Mapping
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Protocol
from unittest.mock import patch

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient
from google.api_core.exceptions import FailedPrecondition, GoogleAPICallError
from firebase_admin.exceptions import FirebaseError


BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))


class FakeSnapshot:
    def __init__(
        self,
        document_id: str,
        data: dict[str, object] | None,
        reference: "FakeDocumentReference | None" = None,
    ):
        self.id: str = document_id
        self._data: dict[str, object] | None = data
        self.exists: bool = data is not None
        self.reference = reference

    def to_dict(self) -> dict[str, object] | None:
        return dict(self._data) if self._data is not None else None


class SnapshotLike(Protocol):
    def to_dict(self) -> Mapping[str, object] | None: ...


def _snapshot_data(snapshot: SnapshotLike) -> dict[str, object]:
    data = snapshot.to_dict()
    assert data is not None, "Expected the test document to exist"
    return dict(data)


class FakeDocumentReference:
    def __init__(self, database, path):
        self._database = database
        self.path = path
        self.id = path[-1]

    def collection(self, name):
        return FakeCollection(self._database, (*self.path, name))

    @property
    def parent(self):
        return FakeCollection(self._database, self.path[:-1])

    def get(self, transaction=None):
        if transaction is not None:
            return transaction.get_document(self)
        return self._database._snapshot(self.path)

    def set(self, data):
        self._database.documents[self.path] = dict(data)

    def update(self, data):
        if self.path not in self._database.documents:
            raise AssertionError("An absent document was updated")
        self._database.documents[self.path].update(data)

    def delete(self):
        self._database.documents.pop(self.path, None)


class FakeCollection:
    def __init__(self, database, path):
        self._database = database
        self.path = path

    def document(self, document_id=None):
        document_id = document_id or f"generated-{len(self._database.documents) + 1}"
        return FakeDocumentReference(
            self._database,
            (*self.path, document_id),
        )

    @property
    def parent(self):
        return FakeDocumentReference(self._database, self.path[:-1])

    def stream(self, transaction=None):
        if transaction is not None:
            return transaction.get(FakeQuery(self._database, self.path, []))
        return self._snapshots()

    def _snapshots(self):
        prefix_length = len(self.path)
        return [
            FakeSnapshot(
                path[-1],
                data,
                FakeDocumentReference(self._database, path),
            )
            for path, data in sorted(self._database.documents.items())
            if len(path) == prefix_length + 1
            and path[:prefix_length] == self.path
        ]

    def where(self, field, operation, value):
        return FakeQuery(
            self._database,
            self.path,
            [(field, operation, value)],
        )

    def order_by(self, field, direction=None):
        return FakeQuery(self._database, self.path, [])


class FakeQuery:
    def __init__(self, database, path, filters):
        self._database = database
        self.path = path
        self.filters = filters

    def where(self, field, operation, value):
        return FakeQuery(
            self._database,
            self.path,
            [*self.filters, (field, operation, value)],
        )

    def limit(self, count):
        return self

    def order_by(self, field, direction=None):
        return self

    def stream(self):
        return self._snapshots()

    def _snapshots(self):
        prefix_length = len(self.path)
        matches = []
        for path, data in sorted(self._database.documents.items()):
            if (
                len(path) != prefix_length + 1
                or path[:prefix_length] != self.path
            ):
                continue
            if all(
                (operation == "==" and data.get(field) == value)
                or (operation == "<=" and data.get(field) is not None and data[field] <= value)
                for field, operation, value in self.filters
            ):
                matches.append(FakeSnapshot(
                    path[-1],
                    data,
                    FakeDocumentReference(self._database, path),
                ))
        return matches


class FakeCollectionGroup:
    def __init__(self, database, collection_name, filters=()):
        self._database = database
        self.collection_name = collection_name
        self.filters = list(filters)

    def where(self, field, operation, value):
        return FakeCollectionGroup(
            self._database,
            self.collection_name,
            [*self.filters, (field, operation, value)],
        )

    def stream(self):
        return self._snapshots()

    def _snapshots(self):
        return [
            FakeSnapshot(path[-1], data, FakeDocumentReference(self._database, path))
            for path, data in sorted(self._database.documents.items())
            if len(path) >= 2
            and path[-2] == self.collection_name
            and all(op == "==" and data.get(field) == value for field, op, value in self.filters)
        ]


class FakeTransaction:
    def __init__(self, database):
        self._database = database
        self._writes = []

    def get(self, reference):
        if isinstance(reference, FakeQuery):
            return reference._snapshots()
        if isinstance(reference, FakeCollectionGroup):
            return reference._snapshots()
        if isinstance(reference, FakeCollection):
            raise ValueError(
                'Value for argument "ref_or_query" must be a DocumentReference or a Query.'
            )
        return iter((self._database._snapshot(reference.path),))

    def get_document(self, reference):
        return self._database._snapshot(reference.path)

    def create(self, reference, data):
        self._writes.append(("create", reference.path, dict(data)))

    def update(self, reference, data):
        self._writes.append(("update", reference.path, dict(data)))

    def delete(self, reference):
        self._writes.append(("delete", reference.path, None))

    def _commit(self):
        now = datetime.now(timezone.utc)
        for operation, path, data in self._writes:
            if operation == "create":
                if path in self._database.documents:
                    raise AssertionError("A document was created twice")
                self._database.documents[path] = self._resolve_timestamps(data, now)
            elif operation == "update":
                if path not in self._database.documents:
                    raise AssertionError("An absent document was updated")
                self._database.documents[path].update(
                    self._resolve_timestamps(data, now)
                )
            else:
                self._database.documents.pop(path, None)
        self._writes.clear()

    @staticmethod
    def _resolve_timestamps(data, now):
        return {
            key: now if value is main.SERVER_TIMESTAMP else value
            for key, value in data.items()
        }


class FakeDatabase:
    def __init__(self):
        self.documents = {}

    def collection(self, name):
        return FakeCollection(self, (name,))

    def collection_group(self, name):
        return FakeCollectionGroup(self, name)

    def transaction(self):
        return FakeTransaction(self)

    def recursive_delete(self, reference):
        path = reference.path
        for document_path in list(self.documents):
            if document_path[:len(path)] == path:
                self.documents.pop(document_path, None)

    def _snapshot(self, path):
        return FakeSnapshot(
            path[-1],
            self.documents.get(path),
            FakeDocumentReference(self, path),
        )


class FirebaseStub(types.ModuleType):
    db: FakeDatabase
    firebase_app: object


firebase_stub = FirebaseStub("firebase")
firebase_stub.db = FakeDatabase()
firebase_stub.firebase_app = object()
sys.modules["firebase"] = firebase_stub

import main


def _fake_transactional(callback):
    def execute(transaction):
        result = callback(transaction)
        transaction._commit()
        return result

    return execute


def _raise_student_unauthorized():
    raise HTTPException(status_code=401, detail="Invalid student credentials")


class AttendanceEndpointTests(unittest.TestCase):
    base_url = "/instructor/classes/class-1/attendance-sessions"

    def setUp(self):
        self.database = FakeDatabase()
        self.database_patcher = patch("main.db", self.database)
        self.database_patcher.start()
        self.addCleanup(self.database_patcher.stop)
        main.transactional = _fake_transactional
        main.push_notifications.transactional = _fake_transactional
        main.app.dependency_overrides.clear()
        main.app.dependency_overrides[main.require_instructor] = lambda: {
            "uid": "instructor-1",
            "email": "instructor@example.test",
        }
        main.app.dependency_overrides[main.require_student] = lambda: {
            "uid": "student-enrolling",
            "email": "student@example.test",
        }
        self.database.collection("classes").document("class-1").set({
            "name": "Test class",
            "instructorId": "instructor-1",
            "archived": False,
            "code": "ABCD-EFGH",
            "latitude": 14.5995,
            "longitude": 120.9842,
        })
        self.database.collection("users").document("student-enrolling").set({
            "role": "student",
        })
        self.database.collection("users").document("instructor-1").set({
            "role": "instructor",
            "fullName": "Dr. Attendo Instructor",
            "email": "instructor-private@example.test",
        })
        self.client = TestClient(main.app)

    def tearDown(self):
        self.client.close()
        main.app.dependency_overrides.clear()

    def _add_enrollment(self, document_id, student_id, class_id="class-1"):
        self.database.collection("classes").document(class_id) \
            .collection("enrollments").document(document_id).set({
                "studentId": student_id,
                "classId": class_id,
            })
        if (
            isinstance(student_id, str)
            and student_id
            and student_id == student_id.strip()
            and len(student_id) <= 128
            and "/" not in student_id
            and not any(ord(character) < 32 for character in student_id)
        ):
            self.database.collection("users").document(student_id).set({
                "role": "student",
            })

    def _start_session_and_get_qr_token(self):
        started = self.client.post(self.base_url)
        self.assertEqual(started.status_code, 201, started.text)
        session_id = started.json()["id"]
        response = self.client.post(
            f"{self.base_url}/{session_id}/qr-token"
        )
        self.assertEqual(response.status_code, 200, response.text)
        return session_id, response.json()

    def _check_in_payload(self, token, class_id="class-1"):
        return {
            "token": token,
            "classId": class_id,
        }

    def _rotate_class_invitation(self, class_id="class-1"):
        return self.client.post(
            f"/instructor/classes/{class_id}/invitation/rotate"
        )

    def _authenticate_student_as(self, student_id):
        main.app.dependency_overrides[main.require_student] = lambda: {
            "uid": student_id,
            "email": f"{student_id}@example.test",
        }

    def test_instructor_display_name_update_saves_profile_and_firebase_auth(self):
        profile_ref = self.database.collection("users").document("instructor-1")
        profile_ref.set({
            "uid": "instructor-1",
            "role": "instructor",
            "fullName": "Old Name",
            "email": "instructor@example.test",
        })

        with (
            patch("main.auth.get_user", return_value=types.SimpleNamespace(display_name="Old Name")),
            patch("main.auth.update_user") as update_user,
        ):
            response = self.client.patch(
                "/instructor/profile",
                json={"fullName": "  Alex Morgan  "},
            )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {
            "fullName": "Alex Morgan",
            "role": "instructor",
        })
        self.assertEqual(_snapshot_data(profile_ref.get())["fullName"], "Alex Morgan")
        update_user.assert_called_once_with(
            "instructor-1",
            display_name="Alex Morgan",
            app=main.firebase_app,
        )

        with patch.object(
            main,
            "_verified_firebase_user",
            return_value=(
                "instructor-1",
                types.SimpleNamespace(
                    email="instructor@example.test",
                    photo_url=None,
                ),
            ),
        ):
            refreshed_profile = self.client.post("/instructor/profile")

        self.assertEqual(refreshed_profile.status_code, 200)
        self.assertEqual(refreshed_profile.json()["fullName"], "Alex Morgan")

    def test_instructor_display_name_rejects_blank_names(self):
        response = self.client.patch(
            "/instructor/profile",
            json={"fullName": "  \t "},
        )

        self.assertEqual(response.status_code, 422)

    def test_instructor_profile_rolls_back_when_firebase_name_sync_fails(self):
        profile_ref = self.database.collection("users").document("instructor-1")
        profile_ref.set({
            "uid": "instructor-1",
            "role": "instructor",
            "fullName": "Old Name",
        })
        with (
            patch("main.auth.get_user", return_value=types.SimpleNamespace(display_name="Old Name")),
            patch("main.auth.update_user", side_effect=FirebaseError("auth", "unavailable")),
        ):
            response = self.client.patch(
                "/instructor/profile",
                json={"fullName": "New Name"},
            )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(_snapshot_data(profile_ref.get())["fullName"], "Old Name")

    def test_student_profile_update_persists_only_approved_fields(self):
        self.database.collection("users").document("student-enrolling").set({
            "role": "student",
            "email": "student@example.test",
            "studentNumber": "25-11111",
            "unrelated": "preserved",
        })
        response = self.client.put("/student/profile", json={
            "fullName": "  Dela Cruz,   Juan Carlos M.  ",
            "studentNumber": "24-67482",
            "course": "BS Information Technology",
            "section": "BSIT 3-A",
            "yearLevel": "3rd Year",
        })
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {
            "fullName": "Dela Cruz, Juan Carlos M.",
            "studentNumber": "24-67482",
            "course": "BS Information Technology",
            "section": "BSIT 3-A",
            "yearLevel": "3rd Year",
        })
        saved = _snapshot_data(self.database._snapshot(("users", "student-enrolling")))
        self.assertEqual(saved["email"], "student@example.test")
        self.assertEqual(saved["role"], "student")
        self.assertEqual(saved["unrelated"], "preserved")
        self.assertEqual(saved["yearLevel"], "3rd Year")

    def test_student_push_preference_and_private_device_registration(self):
        initial = self.client.get("/student/push-notifications")
        self.assertEqual(initial.status_code, 200)
        self.assertEqual(initial.json(), {"enabled": False})

        disabled_registration = self.client.put(
            "/student/push-notifications/device",
            json={"deviceId": "student-device-0123456789", "token": "fcm-token-value-long-enough-012345"},
        )
        self.assertEqual(disabled_registration.status_code, 409)

        enabled = self.client.put(
            "/student/push-notifications", json={"enabled": True}
        )
        self.assertEqual(enabled.status_code, 200)
        registered = self.client.put(
            "/student/push-notifications/device",
            json={"deviceId": "student-device-0123456789", "token": "fcm-token-value-long-enough-012345"},
        )
        self.assertEqual(registered.status_code, 200, registered.text)

        user_ref = self.database.collection("users").document("student-enrolling")
        saved_device = _snapshot_data(
            user_ref.collection("pushNotificationDevices")
            .document("student-device-0123456789").get()
        )
        self.assertEqual(saved_device["token"], "fcm-token-value-long-enough-012345")
        self.assertTrue(saved_device["active"])
        self.assertNotIn("pushNotificationDevices", _snapshot_data(user_ref.get()))

        removed = self.client.request(
            "DELETE",
            "/student/push-notifications/device",
            json={"deviceId": "student-device-0123456789"},
        )
        self.assertEqual(removed.status_code, 204)
        self.assertFalse(
            _snapshot_data(
                user_ref.collection("pushNotificationDevices")
                .document("student-device-0123456789").get()
            )["active"]
        )
        self.assertEqual(
            self.client.get("/student/push-notifications").json(),
            {"enabled": True},
        )

    def test_push_preference_endpoint_requires_student_authorization(self):
        main.app.dependency_overrides[main.require_student] = lambda: (
            _raise_student_unauthorized()
        )
        response = self.client.get("/student/push-notifications")
        self.assertEqual(response.status_code, 401)

    def test_failed_session_start_does_not_enqueue_qr_notification(self):
        self.database.collection("classes").document("class-1").update({
            "archived": True,
        })

        with patch("notifications.messaging.send") as send:
            response = self.client.post(self.base_url)

        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(
            self.database.collection("pushNotificationOutbox").stream(),
            [],
        )
        send.assert_not_called()

    def test_authenticated_scheduler_processes_pending_qr_notification_retries(
        self,
    ):
        with (
            patch.dict(
                os.environ,
                {"ATTENDO_NOTIFICATION_SCHEDULER_SECRET": "test-secret"},
            ),
            patch.object(
                main.push_notifications,
                "process_pending_notification_events",
                return_value=1,
            ) as process_pending,
        ):
            unauthorized = self.client.post(
                "/internal/notifications/run-scheduler",
                headers={"X-Attendo-Scheduler-Secret": "wrong-secret"},
            )
            self.assertEqual(unauthorized.status_code, 401)

            response = self.client.post(
                "/internal/notifications/run-scheduler",
                headers={"X-Attendo-Scheduler-Secret": "test-secret"},
            )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"eventsDelivered": 1})
        process_pending.assert_called_once()

    def test_qr_session_push_is_sent_once_only_to_enabled_enrolled_students(self):
        class_ref = self.database.collection("classes").document("class-1")
        self._add_enrollment("enrollment-one", "student-enrolling")
        self._add_enrollment("enrollment-duplicate", "student-enrolling")
        self._add_enrollment("enrollment-two", "student-two")
        self.database.collection("classes").document("class-2") \
            .collection("enrollments").document("student-outsider").set({
                "studentId": "student-outsider",
                "classId": "class-2",
            })
        for student_id in ("student-enrolling", "student-two", "student-outsider"):
            user_ref = self.database.collection("users").document(student_id)
            user_ref.collection("pushNotificationSettings").document("preferences").set({
                "enabled": student_id != "student-two",
            })
            user_ref.collection("pushNotificationDevices").document(
                f"device-{student_id}"
            ).set({"token": f"token-{student_id}-012345678901234567890", "active": True})

        with patch("notifications.messaging.send", return_value="fcm-message-id") as send:
            response = self.client.post(self.base_url)

        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(send.call_count, 1)
        send_call = send.call_args
        assert send_call is not None, "Expected FCM send to be called"
        message = send_call.args[0]
        self.assertEqual(message.token, "token-student-enrolling-012345678901234567890")
        self.assertEqual(message.data["type"], "qr_attendance_session_started")
        self.assertEqual(message.data["classId"], "class-1")
        event = self.database.collection("pushNotificationOutbox").stream()[0]
        self.assertEqual(_snapshot_data(event)["status"], "complete")
        main.push_notifications.process_pending_notification_events(
            self.database,
            now=datetime.now(timezone.utc) + timedelta(minutes=5),
        )
        self.assertEqual(send.call_count, 1)

    def test_fcm_transient_failure_is_retried_without_resending_successes(self):
        self._add_enrollment("enrollment-one", "student-enrolling")
        user_ref = self.database.collection("users").document("student-enrolling")
        user_ref.collection("pushNotificationSettings").document("preferences").set({
            "enabled": True,
        })
        user_ref.collection("pushNotificationDevices").document("device-student") \
            .set({"token": "valid-token-value-long-enough-0123456789", "active": True})
        now = datetime(2026, 11, 19, 1, 0, tzinfo=timezone.utc)
        event_ref = self.database.collection("pushNotificationOutbox").document("retry-event")
        event_ref.set({
            "eventId": "retry-event",
            "eventType": "qr_attendance_session_started",
            "classId": "class-1",
            "className": "Test class",
            "sessionId": "session-retry",
            "status": "pending",
            "nextAttemptAt": now,
        })
        with patch(
            "notifications.messaging.send",
            side_effect=[FirebaseError("internal", "temporary failure"), "delivered"],
        ) as send:
            first_snapshot = event_ref.get()
            self.assertFalse(main.push_notifications.process_notification_event(
                self.database, first_snapshot, now=now
            ))
            second_snapshot = event_ref.get()
            self.assertTrue(main.push_notifications.process_notification_event(
                self.database,
                second_snapshot,
                now=now + timedelta(minutes=2),
            ))
            self.assertFalse(main.push_notifications.process_notification_event(
                self.database,
                event_ref.get(),
                now=now + timedelta(minutes=5),
            ))

        self.assertEqual(send.call_count, 2)
        self.assertEqual(_snapshot_data(event_ref.get())["status"], "complete")

    def test_scheduler_processes_due_events_without_delayed_events_starving_them(self):
        now = datetime(2026, 11, 19, 1, 0, tzinfo=timezone.utc)
        for event_id, next_attempt in (
            ("delayed-event", now + timedelta(minutes=5)),
            ("due-event", now),
        ):
            self.database.collection("pushNotificationOutbox").document(event_id).set({
                "eventId": event_id,
                "eventType": "qr_attendance_session_started",
                "classId": "class-1",
                "className": "Test class",
                "status": "pending",
                "nextAttemptAt": next_attempt,
            })

        processed = main.push_notifications.process_pending_notification_events(
            self.database,
            now=now,
        )

        self.assertEqual(processed, 1)
        self.assertEqual(
            _snapshot_data(self.database.collection("pushNotificationOutbox")
            .document("due-event").get())["status"],
            "complete",
        )
        self.assertEqual(
            _snapshot_data(self.database.collection("pushNotificationOutbox")
            .document("delayed-event").get())["status"],
            "pending",
        )

    def test_student_profile_update_accepts_non_comma_formatted_names(self):
        response = self.client.put("/student/profile", json={
            "fullName": "  Jordan Rivera  ",
            "studentNumber": "24-67482",
            "course": "BSIT",
            "section": "3-A",
            "yearLevel": "2nd Year",
        })

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["fullName"], "Jordan Rivera")

    def test_student_profile_update_rejects_blank_name_number_and_year(self):
        base = {
            "fullName": "Rivera, Jordan M.",
            "studentNumber": "24-67482",
            "course": "BSIT",
            "section": "3-A",
            "yearLevel": "2nd Year",
        }
        for field, value in (
            ("fullName", "   "),
            ("studentNumber", "2467482"),
            ("studentNumber", "24-1234"),
            ("studentNumber", "24-123456"),
            ("studentNumber", "24-12345\n"),
            ("yearLevel", "6th Year"),
        ):
            with self.subTest(field=field):
                request = {**base, field: value}
                response = self.client.put("/student/profile", json=request)
                self.assertEqual(response.status_code, 422)

    def test_student_profile_update_rejects_duplicate_number_but_allows_own(self):
        own_ref = self.database.collection("users").document("student-enrolling")
        own_ref.set({"role": "student", "studentNumber": "24-67482"})
        self.database.collection("users").document("student-other").set({
            "role": "student",
            "studentNumber": "25-12345",
        })
        request = {
            "fullName": "Rivera, Jordan",
            "studentNumber": "25-12345",
            "course": "BSIT",
            "section": "3-A",
            "yearLevel": "2nd Year",
        }
        duplicate = self.client.put("/student/profile", json=request)
        self.assertEqual(duplicate.status_code, 409)
        request["studentNumber"] = "24-67482"
        own_number = self.client.put("/student/profile", json=request)
        self.assertEqual(own_number.status_code, 200, own_number.text)
        self.assertEqual(
            _snapshot_data(self.database._snapshot(("users", "student-other")))["studentNumber"],
            "25-12345",
        )

    def test_student_profile_update_rejects_wrong_role_and_client_target_fields(self):
        self.database.collection("users").document("student-enrolling").set({
            "role": "instructor",
            "studentNumber": "24-67482",
        })
        payload = {
            "fullName": "Rivera, Jordan",
            "studentNumber": "24-67482",
            "course": "BSIT",
            "section": "3-A",
            "yearLevel": "2nd Year",
        }
        wrong_role = self.client.put("/student/profile", json=payload)
        self.assertEqual(wrong_role.status_code, 403)
        payload["uid"] = "student-other"
        forbidden_target = self.client.put("/student/profile", json=payload)
        self.assertEqual(forbidden_target.status_code, 422)
        self.assertEqual(
            self.database._snapshot(("users", "student-other")).exists,
            False,
        )

    def test_student_profile_update_requires_authentication_and_rejects_protected_fields(self):
        payload = {
            "fullName": "Rivera, Jordan",
            "studentNumber": "24-67482",
            "course": "BSIT",
            "section": "3-A",
            "yearLevel": "2nd Year",
        }
        main.app.dependency_overrides.pop(main.require_student, None)
        unauthenticated = self.client.put("/student/profile", json=payload)
        self.assertIn(unauthenticated.status_code, (401, 403))
        main.app.dependency_overrides[main.require_student] = lambda: {
            "uid": "student-enrolling",
            "email": "student@example.test",
        }
        for protected_field, value in (("email", "other@example.test"), ("role", "instructor")):
            forbidden = self.client.put(
                "/student/profile", json={**payload, protected_field: value}
            )
            self.assertEqual(forbidden.status_code, 422)

    def test_verified_email_sync_uses_admin_identity_and_updates_only_email(self):
        self.database.collection("users").document("student-enrolling").set({
            "role": "student",
            "email": "old@example.test",
            "fullName": "Student, Test",
            "course": "BSIT",
            "unrelated": "keep",
        })
        auth_user = types.SimpleNamespace(
            email="new@example.test",
            email_verified=True,
        )
        with patch.object(main.auth, "get_user", return_value=auth_user) as get_user:
            response = self.client.post("/student/profile/email-sync")

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {"email": "new@example.test"})
        get_user.assert_called_once_with("student-enrolling", app=main.firebase_app)
        saved = _snapshot_data(self.database._snapshot(("users", "student-enrolling")))
        self.assertEqual(saved, {
            "role": "student",
            "email": "new@example.test",
            "fullName": "Student, Test",
            "course": "BSIT",
            "unrelated": "keep",
        })

    def test_verified_email_sync_rejects_unverified_admin_email(self):
        self.database.collection("users").document("student-enrolling").set({
            "role": "student",
            "email": "old@example.test",
        })
        auth_user = types.SimpleNamespace(
            email="pending@example.test",
            email_verified=False,
        )
        with patch.object(main.auth, "get_user", return_value=auth_user):
            response = self.client.post("/student/profile/email-sync")

        self.assertEqual(response.status_code, 403)
        self.assertEqual(
            _snapshot_data(self.database._snapshot(("users", "student-enrolling")))["email"],
            "old@example.test",
        )

    def test_verified_email_sync_uses_authenticated_uid_not_request_uid(self):
        self.database.collection("users").document("student-enrolling").set({
            "role": "student",
            "email": "old@example.test",
        })
        self.database.collection("users").document("student-other").set({
            "role": "student",
            "email": "other@example.test",
        })
        auth_user = types.SimpleNamespace(
            email="verified@example.test",
            email_verified=True,
        )
        with patch.object(main.auth, "get_user", return_value=auth_user):
            response = self.client.post(
                "/student/profile/email-sync",
                json={"uid": "student-other", "email": "attacker@example.test"},
            )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(
            _snapshot_data(self.database._snapshot(("users", "student-enrolling")))["email"],
            "verified@example.test",
        )
        self.assertEqual(
            _snapshot_data(self.database._snapshot(("users", "student-other")))["email"],
            "other@example.test",
        )

    def test_verified_email_sync_requires_student_authentication(self):
        main.app.dependency_overrides.pop(main.require_student, None)
        response = self.client.post("/student/profile/email-sync")
        self.assertEqual(response.status_code, 401)

    def test_verified_email_sync_rejects_non_student_profile(self):
        main.app.dependency_overrides.pop(main.require_student, None)
        self.database.collection("users").document("student-enrolling").set({
            "role": "instructor",
        })
        with patch.object(
            main,
            "_verified_firebase_user",
            return_value=(
                "student-enrolling",
                types.SimpleNamespace(email="instructor@example.test"),
            ),
        ):
            response = self.client.post("/student/profile/email-sync")
        self.assertEqual(response.status_code, 403)

    def test_verified_email_sync_can_be_retried_after_firestore_failure(self):
        self.database.collection("users").document("student-enrolling").set({
            "role": "student",
            "email": "old@example.test",
            "fullName": "Student, Test",
        })
        auth_user = types.SimpleNamespace(
            email="new@example.test",
            email_verified=True,
        )
        original_update = FakeDocumentReference.update
        failed_once = False

        def fail_once(reference, data):
            nonlocal failed_once
            if reference.path == ("users", "student-enrolling") and not failed_once:
                failed_once = True
                raise GoogleAPICallError("temporary Firestore failure")
            return original_update(reference, data)

        with patch.object(main.auth, "get_user", return_value=auth_user):
            with patch.object(FakeDocumentReference, "update", fail_once):
                failed = self.client.post("/student/profile/email-sync")
            retried = self.client.post("/student/profile/email-sync")

        self.assertEqual(failed.status_code, 503)
        self.assertEqual(retried.status_code, 200, retried.text)
        saved = _snapshot_data(self.database._snapshot(("users", "student-enrolling")))
        self.assertEqual(saved["email"], "new@example.test")
        self.assertEqual(saved["fullName"], "Student, Test")

    def test_class_creation_reads_instructor_profile_in_transaction(self):
        self.database.collection("users").document("instructor-1").set({
            "role": "instructor",
        })

        response = self.client.post("/instructor/classes", json={
            "name": "Biology",
            "section": "A",
            "room": "201",
            "schedule": [{"day": "Monday", "start": "08:00", "end": "09:00"}],
            "color": "blue",
            "code": "JKLM-NPQR",
            "archived": False,
            "latitude": 14.5995,
            "longitude": 120.9842,
        })

        self.assertEqual(response.status_code, 201, response.text)
        created = self.database._snapshot(("classes", response.json()["id"]))
        self.assertTrue(created.exists)
        self.assertEqual(_snapshot_data(created)["instructorId"], "instructor-1")
        self.assertNotIn("latitude", _snapshot_data(created))
        self.assertNotIn("longitude", _snapshot_data(created))

    def test_attendance_session_starts_without_classroom_coordinates(self):
        class_ref = self.database.collection("classes").document("class-1")
        class_data = _snapshot_data(class_ref.get())
        class_data.pop("latitude")
        class_data.pop("longitude")
        class_ref.set(class_data)

        response = self.client.post(self.base_url)

        self.assertEqual(response.status_code, 201, response.text)

    def test_class_creation_ignores_legacy_classroom_coordinates(self):
        response = self.client.post("/instructor/classes", json={
            "name": "Biology",
            "section": "A",
            "room": "201",
            "schedule": [{"day": "Monday", "start": "08:00", "end": "09:00"}],
            "color": "blue",
            "code": "JKLM-NPQR",
            "archived": False,
            "latitude": 14.5995,
            "longitude": 120.9842,
        })

        self.assertEqual(response.status_code, 201, response.text)
        created = _snapshot_data(
            self.database.collection("classes").document(response.json()["id"]).get()
        )
        self.assertNotIn("latitude", created)
        self.assertNotIn("longitude", created)

    def test_class_edit_ignores_legacy_coordinates_and_preserves_existing_class(self):
        response = self.client.patch(
            "/instructor/classes/class-1",
            json={"room": "202", "latitude": 14.6, "longitude": 120.99},
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertNotIn("latitude", response.json())
        self.assertNotIn("longitude", response.json())
        class_data = _snapshot_data(
            self.database.collection("classes").document("class-1").get()
        )
        self.assertEqual(class_data["room"], "202")
        self.assertEqual(class_data["latitude"], 14.5995)
        self.assertEqual(class_data["longitude"], 120.9842)
        listed = self.client.get("/instructor/classes")
        self.assertEqual(listed.status_code, 200, listed.text)
        self.assertNotIn("latitude", listed.json()[0])
        self.assertNotIn("longitude", listed.json()[0])


    def test_class_delete_requires_archived_class_and_owned_class(self):
        active_response = self.client.delete("/instructor/classes/class-1")
        self.assertEqual(active_response.status_code, 409)
        self.assertIn(
            ("classes", "class-1"),
            self.database.documents,
        )

        in_progress_class = self.database.collection("classes").document(
            "archived-with-active-session"
        )
        in_progress_class.set({
            "instructorId": "instructor-1",
            "archived": True,
            "activeAttendanceSessionId": "active-session",
        })
        in_progress_class.collection("attendanceSessions").document(
            "active-session"
        ).set({
            "classId": "archived-with-active-session",
            "instructorId": "instructor-1",
            "status": "active",
            "finalizationStatus": "not_started",
        })
        in_progress_response = self.client.delete(
            "/instructor/classes/archived-with-active-session"
        )
        self.assertEqual(in_progress_response.status_code, 409)
        self.assertIn(
            ("classes", "archived-with-active-session"),
            self.database.documents,
        )

        self.database.collection("classes").document("foreign-class").set({
            "instructorId": "instructor-2",
            "archived": True,
        })
        foreign_response = self.client.delete(
            "/instructor/classes/foreign-class"
        )
        self.assertEqual(foreign_response.status_code, 404)
        self.assertIn(
            ("classes", "foreign-class"),
            self.database.documents,
        )

    def test_delete_archived_class_cleans_nested_data_and_token_lookup(self):
        class_ref = self.database.collection("classes").document("class-1")
        class_ref.set({
            "instructorId": "instructor-1",
            "archived": True,
        })
        class_ref.collection("enrollments").document("student-1").set({
            "classId": "class-1",
            "studentId": "student-1",
        })
        session_ref = class_ref.collection("attendanceSessions").document(
            "session-1"
        )
        token_hash = "a" * 64
        session_ref.set({
            "classId": "class-1",
            "instructorId": "instructor-1",
            "status": "ended",
            "finalizationStatus": "complete",
            "qrTokenHash": token_hash,
        })
        session_ref.collection("records").document("student-1").set({
            "classId": "class-1",
            "sessionId": "session-1",
            "studentId": "student-1",
            "status": "Present",
        })
        self.database.collection("attendanceTokenLookup").document(
            token_hash
        ).set({"classId": "class-1", "sessionId": "session-1"})

        response = self.client.delete("/instructor/classes/class-1")

        self.assertEqual(response.status_code, 204, response.text)
        self.assertFalse(any(
            path[:2] == ("classes", "class-1")
            for path in self.database.documents
        ))
        self.assertNotIn(
            ("attendanceTokenLookup", token_hash),
            self.database.documents,
        )

    def test_delete_attendance_session_removes_only_selected_session_and_records(self):
        class_ref = self.database.collection("classes").document("class-1")
        class_ref.update({"activeAttendanceSessionId": "session-delete"})
        class_ref.collection("enrollments").document("student-1").set({
            "classId": "class-1",
            "studentId": "student-1",
        })

        token_hash = "c" * 64
        for session_id in ("session-delete", "session-preserve"):
            session_ref = class_ref.collection("attendanceSessions").document(
                session_id
            )
            session_ref.set({
                "classId": "class-1",
                "instructorId": "instructor-1",
                "status": "ended",
                "finalizationStatus": "complete",
                **({"qrTokenHash": token_hash} if session_id == "session-delete" else {}),
            })
            session_ref.collection("records").document("student-1").set({
                "classId": "class-1",
                "sessionId": session_id,
                "studentId": "student-1",
                "status": "Present",
            })
        self.database.collection("attendanceTokenLookup").document(
            token_hash
        ).set({"classId": "class-1", "sessionId": "session-delete"})

        response = self.client.delete(
            f"{self.base_url}/session-delete"
        )

        self.assertEqual(response.status_code, 204, response.text)
        self.assertFalse(any(
            path[:4] == (
                "classes", "class-1", "attendanceSessions", "session-delete"
            )
            for path in self.database.documents
        ))
        self.assertTrue(self.database._snapshot((
            "classes", "class-1", "attendanceSessions", "session-preserve"
        )).exists)
        self.assertTrue(self.database._snapshot((
            "classes", "class-1", "attendanceSessions", "session-preserve",
            "records", "student-1",
        )).exists)
        self.assertTrue(self.database._snapshot((
            "classes", "class-1", "enrollments", "student-1"
        )).exists)
        self.assertTrue(self.database._snapshot(("classes", "class-1")).exists)
        self.assertIsNone(_snapshot_data(class_ref.get())["activeAttendanceSessionId"])
        self.assertFalse(self.database._snapshot((
            "attendanceTokenLookup", token_hash
        )).exists)

    def test_delete_attendance_session_requires_class_and_session_ownership_and_finalization(self):
        foreign_class = self.database.collection("classes").document("foreign-class")
        foreign_class.set({"instructorId": "instructor-2"})
        foreign_session = foreign_class.collection("attendanceSessions").document(
            "foreign-session"
        )
        foreign_session.set({
            "classId": "foreign-class",
            "instructorId": "instructor-2",
            "status": "ended",
            "finalizationStatus": "complete",
        })
        foreign_class_response = self.client.delete(
            "/instructor/classes/foreign-class/attendance-sessions/foreign-session"
        )
        self.assertEqual(foreign_class_response.status_code, 404)
        self.assertTrue(foreign_session.get().exists)

        class_ref = self.database.collection("classes").document("class-1")
        foreign_owner_session = class_ref.collection("attendanceSessions").document(
            "foreign-owner-session"
        )
        foreign_owner_session.set({
            "classId": "class-1",
            "instructorId": "instructor-2",
            "status": "ended",
            "finalizationStatus": "complete",
        })
        foreign_session_response = self.client.delete(
            f"{self.base_url}/foreign-owner-session"
        )
        self.assertEqual(foreign_session_response.status_code, 404)
        self.assertTrue(foreign_owner_session.get().exists)

        active_session = class_ref.collection("attendanceSessions").document(
            "active-session-delete"
        )
        active_session.set({
            "classId": "class-1",
            "instructorId": "instructor-1",
            "status": "active",
            "finalizationStatus": "not_started",
        })
        active_response = self.client.delete(
            f"{self.base_url}/active-session-delete"
        )
        self.assertEqual(active_response.status_code, 409)
        self.assertTrue(active_session.get().exists)

    def test_requires_firebase_authentication_and_instructor_role(self):
        main.app.dependency_overrides.clear()
        unauthenticated = self.client.post(self.base_url)
        self.assertEqual(unauthenticated.status_code, 401)

        self.database.collection("users").document("student-1").set({
            "role": "student",
        })
        user = types.SimpleNamespace(
            email="student@example.test",
            email_verified=True,
        )
        with patch.object(
            main,
            "_verified_firebase_user",
            return_value=("student-1", user),
        ):
            response = self.client.post(
                self.base_url,
                headers={"Authorization": "Bearer test-token"},
            )
        self.assertEqual(response.status_code, 403)

    def test_session_creation_and_active_lookup_are_owner_scoped(self):
        response = self.client.post(
            self.base_url,
            json={
                "instructorId": "attacker",
                "status": "Absent",
                "studentId": "attacker",
            },
        )
        self.assertEqual(response.status_code, 201)
        created = response.json()
        self.assertEqual(created["instructorId"], "instructor-1")
        self.assertEqual(created["status"], "active")
        self.assertIsNotNone(created["startedAt"])
        self.assertEqual(created["finalizationStatus"], "not_started")

        active = self.client.get(f"{self.base_url}/active")
        self.assertEqual(active.status_code, 200)
        self.assertEqual(active.json()["id"], created["id"])

        duplicate = self.client.post(self.base_url)
        self.assertEqual(duplicate.status_code, 409)

    def test_session_creation_succeeds_with_enrolled_students(self):
        self._add_enrollment("student-1", "student-1")
        self._add_enrollment("student-2", "student-2")

        response = self.client.post(self.base_url)

        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["status"], "active")

    def test_session_creation_succeeds_without_enrollments(self):
        response = self.client.post(self.base_url)

        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json()["status"], "active")

    def test_archived_class_is_hidden_from_enrolled_list_and_returns_after_restore(self):
        self._add_enrollment("student-enrolling", "student-enrolling")
        class_ref = self.database.collection("classes").document("class-1")
        class_ref.update({"archived": True})

        archived = self.client.get("/student/enrollments")
        self.assertEqual(archived.status_code, 200, archived.text)
        self.assertEqual(archived.json(), [])
        self.assertTrue(class_ref.collection("enrollments").document(
            "student-enrolling").get().exists)

        class_ref.update({"archived": False})
        restored = self.client.get("/student/enrollments")
        self.assertEqual(restored.status_code, 200, restored.text)
        self.assertEqual([item["id"] for item in restored.json()], ["class-1"])

    def test_student_classmates_returns_only_names_from_the_requested_class(self):
        self._add_enrollment("student-enrolling", "student-enrolling")
        self._add_enrollment("peer-a", "peer-a")
        self._add_enrollment("peer-b", "peer-b")
        self.database.collection("users").document("peer-a").update({
            "fullName": "Avery Student",
            "email": "avery@example.test",
            "studentNumber": "24-11111",
        })
        self.database.collection("users").document("peer-b").update({
            "fullName": "Morgan Student",
            "email": "morgan@example.test",
            "studentNumber": "24-22222",
        })
        self.database.collection("classes").document("class-2").set({
            "instructorId": "instructor-2",
            "archived": False,
        })
        self._add_enrollment("peer-other", "peer-other", class_id="class-2")
        self.database.collection("users").document("peer-other").update({
            "fullName": "Other Class Student",
        })

        response = self.client.get("/student/classes/class-1/classmates")

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), ["Avery Student", "Morgan Student"])
        self.assertNotIn("email", response.text)
        self.assertNotIn("studentNumber", response.text)
        self.assertNotIn("peer-a", response.text)
        self.assertNotIn("Other Class Student", response.text)

    def test_student_classmates_requires_enrollment_in_that_class(self):
        self._add_enrollment("peer-a", "peer-a")
        self.database.collection("users").document("peer-a").update({
            "fullName": "Avery Student",
        })

        response = self.client.get("/student/classes/class-1/classmates")

        self.assertEqual(response.status_code, 403)
        self.assertEqual(response.json()["detail"], "Student is not enrolled in this class")

    def test_student_classmates_requires_student_authentication_and_existing_class(self):
        main.app.dependency_overrides.clear()
        unauthenticated = self.client.get("/student/classes/class-1/classmates")
        self.assertEqual(unauthenticated.status_code, 401)

        main.app.dependency_overrides[main.require_student] = lambda: {
            "uid": "student-enrolling",
            "email": "student@example.test",
        }
        missing_class = self.client.get("/student/classes/missing-class/classmates")
        self.assertEqual(missing_class.status_code, 404)

    def test_archived_class_cannot_issue_qr_token_for_existing_session(self):
        started = self.client.post(self.base_url)
        self.assertEqual(started.status_code, 201, started.text)
        self.database.collection("classes").document("class-1").update(
            {"archived": True}
        )

        response = self.client.post(
            f"{self.base_url}/{started.json()['id']}/qr-token"
        )

        self.assertEqual(response.status_code, 409)

    def test_all_instructor_operations_hide_classes_owned_by_others(self):
        self.database.collection("classes").document("foreign-class").set({
            "instructorId": "another-instructor",
            "activeAttendanceSessionId": "session-1",
        })
        foreign_base = (
            "/instructor/classes/foreign-class/attendance-sessions"
        )
        self.database.collection("classes").document("foreign-class") \
            .collection("attendanceSessions").document("session-1").set({
                "classId": "foreign-class",
                "instructorId": "another-instructor",
                "status": "active",
                "startedAt": datetime.now(timezone.utc),
                "endedAt": None,
                "finalizationStatus": "not_started",
                "finalizedAt": None,
            })

        responses = [
            self.client.post(foreign_base),
            self.client.get(f"{foreign_base}/active"),
            self.client.post(f"{foreign_base}/session-1/end"),
            self.client.get(f"{foreign_base}/session-1/records"),
        ]
        self.assertEqual([response.status_code for response in responses], [404] * 4)

    def test_end_finalizes_absences_and_retries_without_overwriting_present(self):
        session_response = self.client.post(self.base_url)
        self.assertEqual(session_response.status_code, 201)
        session_id = session_response.json()["id"]

        class_ref = self.database.collection("classes").document("class-1")
        self._add_enrollment("student-present", "student-present")
        self._add_enrollment("legacy-enrollment", "student-absent")
        self.database.collection("users").document("student-absent").update({
            "fullName": "Absent Student",
            "studentNumber": "ST-ABSENT",
        })
        session_ref = class_ref.collection("attendanceSessions").document(
            session_id
        )
        session_ref.collection("records").document("student-present").set({
            "classId": "class-1",
            "sessionId": session_id,
            "studentId": "student-present",
            "status": "Present",
            "recordedAt": datetime.now(timezone.utc),
        })

        end_url = f"{self.base_url}/{session_id}/end"
        first_end = self.client.post(
            end_url,
            json={"status": "Present", "studentId": "attacker"},
        )
        self.assertEqual(first_end.status_code, 200, first_end.text)
        self.assertEqual(first_end.json()["absentRecordsCreated"], 1)
        self.assertEqual(first_end.json()["session"]["status"], "ended")
        self.assertEqual(first_end.json()["session"]["finalizationStatus"], "complete")

        records = self.client.get(f"{self.base_url}/{session_id}/records")
        self.assertEqual(records.status_code, 200, records.text)
        record_by_student = {record["studentId"]: record for record in records.json()}
        self.assertEqual(
            {student_id: record["status"] for student_id, record in record_by_student.items()},
            {"student-present": "Present", "student-absent": "Absent"},
        )
        self.assertIsNotNone(record_by_student["student-absent"]["recordedAt"])
        self.assertEqual(record_by_student["student-absent"]["studentName"], "Absent Student")
        self.assertEqual(record_by_student["student-absent"]["studentNumber"], "ST-ABSENT")

        second_end = self.client.post(end_url)
        self.assertEqual(second_end.status_code, 200, second_end.text)
        self.assertEqual(second_end.json()["absentRecordsCreated"], 0)
        self.assertEqual(
            len(self.database.collection("classes").document("class-1")
                .collection("attendanceSessions").document(session_id)
                .collection("records").stream()),
            2,
        )
        class_data = _snapshot_data(class_ref.get())
        self.assertIsNone(class_data["activeAttendanceSessionId"])
        ended_qr = self.client.post(
            f"{self.base_url}/{session_id}/qr-token"
        )
        self.assertEqual(ended_qr.status_code, 409)

    def test_partial_finalization_failure_can_be_retried(self):
        session_response = self.client.post(self.base_url)
        session_id = session_response.json()["id"]
        class_ref = self.database.collection("classes").document("class-1")
        self._add_enrollment("student-present", "student-present")
        self._add_enrollment("student-absent", "student-absent")

        session_ref = class_ref.collection("attendanceSessions").document(
            session_id
        )
        session_ref.collection("records").document("student-present").set({
            "classId": "class-1",
            "sessionId": session_id,
            "studentId": "student-present",
            "status": "Present",
            "recordedAt": datetime.now(timezone.utc),
        })

        create_absent = main._create_absent_record_if_missing
        calls = 0

        def fail_after_one_record(*args):
            nonlocal calls
            calls += 1
            if calls == 2:
                raise GoogleAPICallError("temporary Firestore failure")
            return create_absent(*args)

        end_url = f"{self.base_url}/{session_id}/end"
        with self.assertLogs(main.logger, level="ERROR"):
            with patch.object(
                main,
                "_create_absent_record_if_missing",
                side_effect=fail_after_one_record,
            ):
                failed_end = self.client.post(end_url)

        self.assertEqual(failed_end.status_code, 503)
        pending_session = _snapshot_data(session_ref.get())
        self.assertEqual(pending_session["status"], "ended")
        self.assertEqual(pending_session["finalizationStatus"], "pending")
        self.assertEqual(
            _snapshot_data(class_ref.get())["activeAttendanceSessionId"],
            session_id,
        )

        blocked_enrollment = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(blocked_enrollment.status_code, 409)

        retried_end = self.client.post(end_url)
        self.assertEqual(retried_end.status_code, 200, retried_end.text)
        self.assertEqual(
            retried_end.json()["session"]["finalizationStatus"],
            "complete",
        )
        records = session_ref.collection("records").stream()
        self.assertEqual(
            {record.id: _snapshot_data(record)["status"] for record in records},
            {"student-present": "Present", "student-absent": "Absent"},
        )

    def test_duplicate_enrollments_create_one_attendance_record(self):
        session_response = self.client.post(self.base_url)
        session_id = session_response.json()["id"]
        class_ref = self.database.collection("classes").document("class-1")
        self._add_enrollment("enrollment-a", "student-1")
        self._add_enrollment("enrollment-b", "student-1")

        response = self.client.post(
            f"{self.base_url}/{session_id}/end"
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["absentRecordsCreated"], 1)

        records = class_ref.collection("attendanceSessions") \
            .document(session_id).collection("records").stream()
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0].id, "student-1")
        self.assertEqual(_snapshot_data(records[0])["status"], "Absent")

    def test_malformed_and_mismatched_enrollments_are_skipped(self):
        session_response = self.client.post(self.base_url)
        session_id = session_response.json()["id"]
        class_ref = self.database.collection("classes").document("class-1")

        self._add_enrollment("invalid-slash", "student/other")
        self._add_enrollment("invalid-blank", "   ")
        self._add_enrollment("invalid-type", 123)
        self._add_enrollment(
            "wrong-class",
            "student-wrong-class",
        )
        class_ref.collection("enrollments").document("wrong-class").set({
            "studentId": "student-wrong-class",
            "classId": "another-class",
        })
        class_ref.collection("enrollments").document("unknown-student").set({
            "studentId": "student-without-profile",
            "classId": "class-1",
        })

        response = self.client.post(
            f"{self.base_url}/{session_id}/end"
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["absentRecordsCreated"], 0)
        records = class_ref.collection("attendanceSessions") \
            .document(session_id).collection("records").stream()
        self.assertEqual(records, [])
        self.assertEqual(
            response.json()["session"]["finalizationStatus"],
            "complete",
        )
        self.assertIsNone(
            _snapshot_data(class_ref.get())["activeAttendanceSessionId"]
        )

    def test_roster_changes_are_rejected_for_legacy_pending_finalization(self):
        session_response = self.client.post(self.base_url)
        session_id = session_response.json()["id"]
        class_ref = self.database.collection("classes").document("class-1")
        class_ref.collection("attendanceSessions").document(session_id).set({
            "classId": "class-1",
            "instructorId": "instructor-1",
            "status": "ended",
            "startedAt": datetime.now(timezone.utc),
            "endedAt": datetime.now(timezone.utc),
            "finalizationStatus": "pending",
            "finalizedAt": None,
        })
        class_ref.set({
            **_snapshot_data(class_ref.get()),
            "activeAttendanceSessionId": None,
        })

        response = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(response.status_code, 409)
        new_session = self.client.post(self.base_url)
        self.assertEqual(new_session.status_code, 409)
        self.assertEqual(
            class_ref.collection("enrollments").stream(),
            [],
        )

    def test_enrollment_is_rejected_during_active_attendance(self):
        session_response = self.client.post(self.base_url)
        self.assertEqual(session_response.status_code, 201)

        response = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            self.database.collection("classes").document("class-1")
            .collection("enrollments").stream(),
            [],
        )

    def test_enrollment_remains_available_without_attendance_session(self):
        response = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(response.status_code, 201, response.text)
        self.assertEqual(response.json(), {
            "classId": "class-1",
            "studentId": "student-enrolling",
        })

    def test_invitation_rotation_requires_authentication(self):
        main.app.dependency_overrides.clear()

        response = self._rotate_class_invitation()

        self.assertEqual(response.status_code, 401, response.text)

    def test_invitation_rotation_returns_404_for_missing_class(self):
        with patch("main._new_invitation_code") as new_code:
            response = self._rotate_class_invitation("missing-class")

        self.assertEqual(response.status_code, 404, response.text)
        new_code.assert_not_called()

    def test_invitation_rotation_hides_another_instructors_class(self):
        foreign_class = self.database.collection("classes").document(
            "foreign-class"
        )
        foreign_class.set({
            "name": "Another instructor's class",
            "instructorId": "another-instructor",
            "code": "WXYZ-2345",
        })

        with patch("main._new_invitation_code") as new_code:
            response = self._rotate_class_invitation("foreign-class")

        self.assertEqual(response.status_code, 404, response.text)
        self.assertEqual(foreign_class.get().to_dict()["code"], "WXYZ-2345")
        new_code.assert_not_called()

    def test_invitation_rotation_generates_and_saves_unique_code(self):
        class_ref = self.database.collection("classes").document("class-1")
        with (
            patch("main._new_invitation_code", return_value="JKLM-NPQR") as new_code,
            patch.dict(
                os.environ,
                {"ATTENDO_PUBLIC_WEBSITE_URL": "https://classes.example.test"},
            ),
        ):
            response = self._rotate_class_invitation()

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["classId"], "class-1")
        self.assertEqual(response.json()["code"], "JKLM-NPQR")
        self.assertEqual(
            response.json()["invitationUrl"],
            "https://classes.example.test/join/JKLM-NPQR",
        )
        self.assertEqual(class_ref.get().to_dict()["code"], "JKLM-NPQR")
        self.assertNotEqual(class_ref.get().to_dict()["code"], "ABCD-EFGH")
        new_code.assert_called_once_with()

    def test_invitation_rotation_retries_a_code_collision(self):
        self.database.collection("classes").document("other-class").set({
            "instructorId": "another-instructor",
            "code": "WXYZ-2345",
        })
        class_ref = self.database.collection("classes").document("class-1")

        with patch(
            "main._new_invitation_code",
            side_effect=["WXYZ-2345", "JKLM-NPQR"],
        ) as new_code:
            response = self._rotate_class_invitation()

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["code"], "JKLM-NPQR")
        self.assertEqual(class_ref.get().to_dict()["code"], "JKLM-NPQR")
        self.assertEqual(new_code.call_count, 2)

    def test_invitation_rotation_fails_after_five_code_collisions(self):
        self.database.collection("classes").document("other-class").set({
            "instructorId": "another-instructor",
            "code": "WXYZ-2345",
        })
        class_ref = self.database.collection("classes").document("class-1")

        with patch(
            "main._new_invitation_code",
            return_value="WXYZ-2345",
        ) as new_code:
            response = self._rotate_class_invitation()

        self.assertEqual(response.status_code, 503, response.text)
        self.assertEqual(
            response.json()["detail"],
            "Unable to generate a unique class invitation code",
        )
        self.assertEqual(class_ref.get().to_dict()["code"], "ABCD-EFGH")
        self.assertEqual(new_code.call_count, 5)

    def test_invitation_rotation_returns_503_on_firestore_error_without_changing_code(self):
        class_ref = self.database.collection("classes").document("class-1")

        with (
            patch("main._new_invitation_code", return_value="JKLM-NPQR"),
            patch.object(
                FakeQuery,
                "_snapshots",
                side_effect=GoogleAPICallError("temporary Firestore failure"),
            ),
        ):
            response = self._rotate_class_invitation()

        self.assertEqual(response.status_code, 503, response.text)
        self.assertEqual(
            response.json()["detail"],
            "The instructor invitation service is unavailable",
        )
        self.assertEqual(class_ref.get().to_dict()["code"], "ABCD-EFGH")

    def test_public_invitation_preview_returns_only_share_safe_class_fields(self):
        main.app.dependency_overrides[main.require_student] = _raise_student_unauthorized
        self.database.collection("classes").document("class-1").update({
            "section": "BSIT 3-A",
            "subject": "Information Management",
            "room": "Room 204",
            "schedule": [{"day": "Monday", "start": "08:00", "end": "09:00"}],
            "internalNotes": "private class metadata",
        })

        response = self.client.post(
            "/public/class-invitations/preview",
            json={"code": "abcd-efgh"},
        )

        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json(), {
            "name": "Test class",
            "section": "BSIT 3-A",
            "subject": "Information Management",
            "instructorName": "Dr. Attendo Instructor",
        })
        self.assertNotIn("classId", response.json())
        self.assertNotIn("code", response.json())
        self.assertNotIn("room", response.json())
        self.assertNotIn("schedule", response.json())
        self.assertNotIn("internalNotes", response.json())
        self.assertNotIn("email", str(response.json()))

    def test_invitation_endpoint_uses_configured_https_url_and_custom_scheme_fallback(self):
        with patch.dict(os.environ, {"ATTENDO_PUBLIC_WEBSITE_URL": "https://classes.example.test"}):
            https_url = main._invitation_url("ABCD-EFGH")
        with patch.dict(os.environ, {"ATTENDO_PUBLIC_WEBSITE_URL": ""}):
            custom_url = main._invitation_url("ABCD-EFGH")

        self.assertEqual(https_url, "https://classes.example.test/join/ABCD-EFGH")
        self.assertEqual(custom_url, "attendo://join/ABCD-EFGH")

    def test_public_invitation_preview_rejects_invalid_archived_and_unassociated_classes(self):
        invalid = self.client.post(
            "/public/class-invitations/preview",
            json={"code": "NOPE-NOPE"},
        )
        self.assertEqual(invalid.status_code, 404)

        class_ref = self.database.collection("classes").document("class-1")
        class_ref.update({"archived": True})
        archived = self.client.post(
            "/public/class-invitations/preview",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(archived.status_code, 409)
        class_ref.update({"archived": False, "instructorId": "missing-instructor"})

        unassociated = self.client.post(
            "/public/class-invitations/preview",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(unassociated.status_code, 409)

    def test_enrollment_requires_student_auth_and_prevents_duplicate_enrollment(self):
        main.app.dependency_overrides[main.require_student] = _raise_student_unauthorized
        unauthenticated = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )
        self.assertEqual(unauthenticated.status_code, 401)

        main.app.dependency_overrides[main.require_student] = lambda: {
            "uid": "student-enrolling",
            "email": "student@example.test",
        }
        first = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )
        duplicate = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )

        self.assertEqual(first.status_code, 201, first.text)
        self.assertEqual(duplicate.status_code, 409)
        enrollments = self.database.collection("classes").document("class-1") \
            .collection("enrollments").stream()
        self.assertEqual(len(enrollments), 1)

    def test_authenticated_enrollment_rejects_inconsistent_instructor_association(self):
        self.database.collection("users").document("instructor-1").update({
            "role": "student",
        })

        response = self.client.post(
            "/student/enrollments",
            json={"code": "ABCD-EFGH"},
        )

        self.assertEqual(response.status_code, 409)
        enrollments = self.database.collection("classes").document("class-1") \
            .collection("enrollments").stream()
        self.assertEqual(enrollments, [])

    def test_student_unenrollment_removes_only_own_enrollment_and_preserves_history(self):
        student_id = "student-leaving-class"
        self._add_enrollment(student_id, student_id)
        self.database.collection("users").document(student_id).update({
            "fullName": "Leaving Student",
            "studentNumber": "ST-LEAVING",
        })
        self._add_enrollment("student-stays", "student-stays")
        class_ref = self.database.collection("classes").document("class-1")
        class_ref.collection("attendanceSessions").document("session-history").set({
            "classId": "class-1",
            "instructorId": "instructor-1",
            "status": "ended",
            "finalizationStatus": "complete",
        })
        history_ref = (
            class_ref.collection("attendanceSessions")
            .document("session-history")
            .collection("records")
            .document(student_id)
        )
        history_ref.set({
            "classId": "class-1",
            "sessionId": "session-history",
            "studentId": student_id,
            "status": "Present",
            "recordedAt": datetime.now(timezone.utc),
        })
        self._authenticate_student_as(student_id)

        response = self.client.delete(
            "/student/classes/class-1/enrollment"
        )

        self.assertEqual(response.status_code, 204, response.text)
        self.assertTrue(class_ref.get().exists)
        self.assertFalse(
            class_ref.collection("enrollments").document(student_id).get().exists
        )
        self.assertTrue(
            class_ref.collection("enrollments").document("student-stays").get().exists
        )
        self.assertTrue(history_ref.get().exists)
        self.assertEqual(_snapshot_data(history_ref.get())["status"], "Present")
        self.assertNotIn("studentName", _snapshot_data(history_ref.get()))
        self.assertNotIn("studentNumber", _snapshot_data(history_ref.get()))

        attendance_response = self.client.get(
            "/instructor/classes/class-1/attendance-sessions/session-history/records"
        )
        self.assertEqual(attendance_response.status_code, 200, attendance_response.text)
        self.assertEqual(attendance_response.json()[0]["studentId"], student_id)
        self.assertEqual(attendance_response.json()[0]["studentName"], "Leaving Student")
        self.assertEqual(attendance_response.json()[0]["studentNumber"], "ST-LEAVING")
        self.assertNotIn("studentName", _snapshot_data(history_ref.get()))
        self.assertNotIn("studentNumber", _snapshot_data(history_ref.get()))

    def test_student_unenrollment_rejects_a_class_the_student_does_not_belong_to(self):
        self._add_enrollment("student-owner", "student-owner", "class-2")
        self.database.collection("classes").document("class-2").set({
            "name": "Another class",
            "instructorId": "instructor-1",
            "archived": False,
        })
        student_id = "student-only-in-class-1"
        self._add_enrollment(student_id, student_id, "class-1")
        self._authenticate_student_as(student_id)

        response = self.client.delete(
            "/student/classes/class-2/enrollment"
        )

        self.assertEqual(response.status_code, 404)
        self.assertTrue(
            self.database.collection("classes").document("class-1")
            .collection("enrollments").document(student_id).get().exists
        )
        self.assertTrue(
            self.database.collection("classes").document("class-2")
            .collection("enrollments").document("student-owner").get().exists
        )

    def test_student_unenrollment_rejects_a_student_who_is_not_enrolled(self):
        self._add_enrollment("student-enrolled", "student-enrolled")
        self.database.collection("users").document("student-not-enrolled").set({
            "role": "student",
        })
        self._authenticate_student_as("student-not-enrolled")

        response = self.client.delete(
            "/student/classes/class-1/enrollment"
        )

        self.assertEqual(response.status_code, 404)
        self.assertTrue(
            self.database.collection("classes").document("class-1")
            .collection("enrollments").document("student-enrolled").get().exists
        )

    def test_student_unenrollment_requires_authenticated_student(self):
        self._add_enrollment("student-enrolled", "student-enrolled")
        main.app.dependency_overrides.clear()

        response = self.client.delete(
            "/student/classes/class-1/enrollment"
        )

        self.assertEqual(response.status_code, 401)
        self.assertTrue(
            self.database.collection("classes").document("class-1")
            .collection("enrollments").document("student-enrolled").get().exists
        )

    def test_student_cannot_unenroll_during_active_attendance(self):
        student_id = "student-active-session"
        self._add_enrollment(student_id, student_id)
        self.database.collection("classes").document("class-1").update({
            "activeAttendanceSessionId": "session-active",
        })
        self.database.collection("classes").document("class-1") \
            .collection("attendanceSessions").document("session-active").set({
                "classId": "class-1",
                "instructorId": "instructor-1",
                "status": "active",
                "finalizationStatus": "not_started",
            })
        self._authenticate_student_as(student_id)

        response = self.client.delete(
            "/student/classes/class-1/enrollment"
        )

        self.assertEqual(response.status_code, 409)
        self.assertTrue(
            self.database.collection("classes").document("class-1")
            .collection("enrollments").document(student_id).get().exists
        )

    def test_valid_enrolled_student_checks_in_without_gps_data(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-checked-in"
        self._add_enrollment(student_id, student_id)
        self.database.collection("users").document(student_id).update({
            "fullName": "Checked In Student",
            "studentNumber": "ST-PRESENT",
        })
        self._authenticate_student_as(student_id)

        rejected_extra_fields = self.client.post(
            "/student/attendance/check-in",
            json={
                "token": qr["token"],
                "studentId": "attacker",
                "status": "Absent",
                "instructorId": "attacker",
                "classId": "another-class",
            },
        )
        self.assertEqual(rejected_extra_fields.status_code, 422)

        payload = self._check_in_payload(qr["token"])
        self.assertEqual(payload, {"token": qr["token"], "classId": "class-1"})
        response = self.client.post(
            "/student/attendance/check-in",
            json=payload,
        )
        self.assertEqual(response.status_code, 201, response.text)
        record = response.json()
        self.assertEqual(record["id"], student_id)
        self.assertEqual(record["studentId"], student_id)
        self.assertEqual(record["classId"], "class-1")
        self.assertEqual(record["sessionId"], session_id)
        self.assertEqual(record["status"], "Present")
        self.assertEqual(record["studentName"], "Checked In Student")
        self.assertEqual(record["studentNumber"], "ST-PRESENT")
        self.assertIsNotNone(record["recordedAt"])

        session_data = (
            _snapshot_data(self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
            .get())
        )
        self.assertEqual(
            session_data["qrTokenHash"],
            hashlib.sha256(qr["token"].encode("ascii")).hexdigest(),
        )
        self.assertNotEqual(session_data["qrTokenHash"], qr["token"])

    def test_archiving_class_blocks_check_in_with_previously_issued_token(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-archived-class"
        self._add_enrollment(student_id, student_id)
        self._authenticate_student_as(student_id)
        self.database.collection("classes").document("class-1").update(
            {"archived": True}
        )

        response = self.client.post(
            "/student/attendance/check-in", json=self._check_in_payload(qr["token"])
        )

        self.assertEqual(response.status_code, 409)
        records = (self.database.collection("classes").document("class-1")
                   .collection("attendanceSessions").document(session_id)
                   .collection("records").stream())
        self.assertEqual(records, [])

    def test_qr_check_in_rejects_a_different_selected_class(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-enrolled-in-both"
        self._add_enrollment(student_id, student_id, "class-1")
        self.database.collection("classes").document("class-2").set({
            "name": "A similarly named class",
            "instructorId": "instructor-1",
            "archived": False,
        })
        self._add_enrollment(student_id, student_id, "class-2")
        self._authenticate_student_as(student_id)

        response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"], class_id="class-2"),
        )

        self.assertEqual(response.status_code, 409, response.text)
        self.assertEqual(
            self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
            .collection("records").stream(),
            [],
        )

    def test_student_can_read_own_history_after_class_is_archived(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-history-reader"
        self._add_enrollment(student_id, student_id)
        self._authenticate_student_as(student_id)
        check_in = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(check_in.status_code, 201, check_in.text)

        self.database.collection("classes").document("class-1").update(
            {"archived": True}
        )
        history = self.client.get(
            "/student/classes/class-1/attendance-records"
        )

        self.assertEqual(history.status_code, 200, history.text)
        self.assertEqual(len(history.json()), 1)
        self.assertEqual(history.json()[0]["classId"], "class-1")
        self.assertEqual(history.json()[0]["sessionId"], session_id)
        self.assertEqual(history.json()[0]["studentId"], student_id)
        self.assertEqual(history.json()[0]["status"], "Present")

    def test_qr_token_expires_exactly_thirty_seconds_from_backend_utc_time(self):
        session_response = self.client.post(self.base_url)
        self.assertEqual(session_response.status_code, 201, session_response.text)
        session_id = session_response.json()["id"]
        issued_at = datetime(2030, 1, 2, 3, 4, 5, tzinfo=timezone.utc)

        class FixedDateTime(datetime):
            @classmethod
            def now(cls, tz=None):
                return issued_at if tz else issued_at.replace(tzinfo=None)

        with patch.object(main, "datetime", FixedDateTime), patch.dict(
            os.environ,
            {"ATTENDO_ENVIRONMENT": "production", "ATTENDANCE_QR_TOKEN_TTL_SECONDS": "1200"},
        ):
            response = self.client.post(
                f"{self.base_url}/{session_id}/qr-token"
            )

        self.assertEqual(response.status_code, 200, response.text)
        expires_at = datetime.fromisoformat(
            response.json()["expiresAt"].replace("Z", "+00:00")
        )
        self.assertEqual(expires_at, issued_at + timedelta(seconds=30))

    def test_development_qr_token_also_expires_after_thirty_seconds(self):
        session_response = self.client.post(self.base_url)
        self.assertEqual(session_response.status_code, 201, session_response.text)
        session_id = session_response.json()["id"]
        issued_at = datetime(2030, 1, 2, 3, 4, 5, tzinfo=timezone.utc)

        class FixedDateTime(datetime):
            @classmethod
            def now(cls, tz=None):
                return issued_at if tz else issued_at.replace(tzinfo=None)

        with patch.object(main, "datetime", FixedDateTime), patch.dict(
            os.environ,
            {"ATTENDO_ENVIRONMENT": "development", "ATTENDANCE_QR_TOKEN_TTL_SECONDS": "1200"},
        ):
            response = self.client.post(
                f"{self.base_url}/{session_id}/qr-token"
            )

        self.assertEqual(response.status_code, 200, response.text)
        expires_at = datetime.fromisoformat(
            response.json()["expiresAt"].replace("Z", "+00:00")
        )
        self.assertEqual(expires_at, issued_at + timedelta(seconds=30))
        session_data = (
            _snapshot_data(self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id).get())
        )
        self.assertEqual(session_data["qrTokenExpiresAt"], expires_at)

    def test_expired_qr_token_is_rejected(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-expired-token"
        self._add_enrollment(student_id, student_id)
        self._authenticate_student_as(student_id)

        session_ref = (
            self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
        )
        session_data = _snapshot_data(session_ref.get())
        session_data["qrTokenExpiresAt"] = (
            datetime.now(timezone.utc) - timedelta(seconds=1)
        )
        session_ref.set(session_data)
        token_hash = hashlib.sha256(qr["token"].encode("ascii")).hexdigest()
        token_ref = self.database.collection("attendanceTokenLookup").document(token_hash)
        token_data = _snapshot_data(token_ref.get())
        token_data["expiresAt"] = datetime.now(timezone.utc) - timedelta(seconds=1)
        token_ref.set(token_data)

        response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(
            session_ref.collection("records").stream(),
            [],
        )

    def test_check_in_requires_the_class_active_session_pointer(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-inactive-session-pointer"
        self._add_enrollment(student_id, student_id)
        self._authenticate_student_as(student_id)
        self.database.collection("classes").document("class-1").update(
            {"activeAttendanceSessionId": "another-session"}
        )

        response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )

        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
            .collection("records").stream(),
            [],
        )

    def test_invalid_qr_token_is_rejected(self):
        self._start_session_and_get_qr_token()
        self._authenticate_student_as("student-invalid-token")
        self.database.collection("users").document("student-invalid-token").set({
            "role": "student",
        })

        response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload("A" * 43),
        )
        self.assertEqual(response.status_code, 401)

    def test_unenrolled_student_cannot_check_in(self):
        _, qr = self._start_session_and_get_qr_token()
        self._authenticate_student_as("student-not-enrolled")

        response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(response.status_code, 403)

    def test_instructor_account_cannot_check_in_as_student(self):
        _, qr = self._start_session_and_get_qr_token()
        self.database.collection("users").document("instructor-1").set({
            "role": "instructor",
        })
        main.app.dependency_overrides.clear()
        user = types.SimpleNamespace(
            email="instructor@example.test",
            email_verified=True,
        )
        with patch.object(
            main,
            "_verified_firebase_user",
            return_value=("instructor-1", user),
        ):
            response = self.client.post(
                "/student/attendance/check-in",
                headers={"Authorization": "Bearer instructor-token"},
                json=self._check_in_payload(qr["token"]),
            )
        self.assertEqual(response.status_code, 403)

    def test_student_cannot_refresh_another_instructors_qr_token(self):
        session_response = self.client.post(self.base_url)
        session_id = session_response.json()["id"]
        self.database.collection("users").document("student-1").set({
            "role": "student",
        })
        main.app.dependency_overrides.clear()
        user = types.SimpleNamespace(
            email="student@example.test",
            email_verified=True,
        )
        with patch.object(
            main,
            "_verified_firebase_user",
            return_value=("student-1", user),
        ):
            student_response = self.client.post(
                f"{self.base_url}/{session_id}/qr-token",
                headers={"Authorization": "Bearer student-token"},
            )
        self.assertEqual(student_response.status_code, 403)

        main.app.dependency_overrides[main.require_instructor] = lambda: {
            "uid": "another-instructor",
            "email": "other-instructor@example.test",
        }
        other_instructor_response = self.client.post(
            f"{self.base_url}/{session_id}/qr-token"
        )
        self.assertEqual(other_instructor_response.status_code, 404)

    def test_duplicate_check_in_is_rejected_without_overwriting_record(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-duplicate-check-in"
        self._add_enrollment(student_id, student_id)
        self._authenticate_student_as(student_id)

        first = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(first.status_code, 201, first.text)
        first_recorded_at = first.json()["recordedAt"]

        duplicate = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(duplicate.status_code, 409)

        record = (
            _snapshot_data(self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
            .collection("records").document(student_id).get())
        )
        self.assertEqual(record["status"], "Present")
        self.assertEqual(
            record["recordedAt"],
            datetime.fromisoformat(first_recorded_at.replace("Z", "+00:00")),
        )

    def test_two_enrolled_students_can_use_the_same_current_qr_token(self):
        _, qr = self._start_session_and_get_qr_token()
        self._add_enrollment("student-shared-qr-one", "student-shared-qr-one")
        self._add_enrollment("student-shared-qr-two", "student-shared-qr-two")

        self._authenticate_student_as("student-shared-qr-one")
        first = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(first.status_code, 201, first.text)

        self._authenticate_student_as("student-shared-qr-two")
        second = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(second.status_code, 201, second.text)
        self.assertEqual(first.json()["status"], "Present")
        self.assertEqual(second.json()["status"], "Present")

    def test_check_in_is_rejected_after_session_ending_begins(self):
        session_id, qr = self._start_session_and_get_qr_token()
        student_id = "student-session-ending"
        self._add_enrollment(student_id, student_id)
        self._authenticate_student_as(student_id)
        end_url = f"{self.base_url}/{session_id}/end"

        with self.assertLogs(main.logger, level="ERROR"):
            with patch.object(
                main,
                "_create_absent_record_if_missing",
                side_effect=GoogleAPICallError("temporary Firestore failure"),
            ):
                ended = self.client.post(end_url)
        self.assertEqual(ended.status_code, 503)

        qr_refresh = self.client.post(
            f"{self.base_url}/{session_id}/qr-token"
        )
        self.assertEqual(qr_refresh.status_code, 409)
        check_in = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(qr["token"]),
        )
        self.assertEqual(check_in.status_code, 401)

    def test_expired_qr_token_can_be_refreshed_and_old_token_is_invalidated(self):
        session_id, old_qr = self._start_session_and_get_qr_token()
        student_id = "student-refreshed-token"
        self._add_enrollment(student_id, student_id)
        session_ref = (
            self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
        )
        session_data = _snapshot_data(session_ref.get())
        session_data["qrTokenExpiresAt"] = (
            datetime.now(timezone.utc) - timedelta(seconds=1)
        )
        session_ref.set(session_data)

        refreshed = self.client.post(
            f"{self.base_url}/{session_id}/qr-token"
        )
        self.assertEqual(refreshed.status_code, 200, refreshed.text)
        new_qr = refreshed.json()
        self.assertNotEqual(new_qr["token"], old_qr["token"])
        self.assertGreater(
            datetime.fromisoformat(new_qr["expiresAt"]),
            datetime.now(timezone.utc),
        )
        self.assertLessEqual(
            datetime.fromisoformat(new_qr["expiresAt"]),
            datetime.now(timezone.utc) + timedelta(seconds=30),
        )
        self._authenticate_student_as(student_id)

        old_token_response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(old_qr["token"]),
        )
        self.assertEqual(old_token_response.status_code, 401)
        new_token_response = self.client.post(
            "/student/attendance/check-in",
            json=self._check_in_payload(new_qr["token"]),
        )
        self.assertEqual(new_token_response.status_code, 201)

    def _create_finalized_records_for_correction(self):
        session_id = "session-correction"
        session_ref = (
            self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
        )
        session_ref.set({
            "classId": "class-1",
            "instructorId": "instructor-1",
            "status": "ended",
            "finalizationStatus": "complete",
            "startedAt": datetime.now(timezone.utc),
            "endedAt": datetime.now(timezone.utc),
            "finalizedAt": datetime.now(timezone.utc),
        })
        recorded_at = datetime(2026, 11, 15, 10, 30, tzinfo=timezone.utc)
        for student_id, status in (
            ("student-was-present", "Present"),
            ("student-was-absent", "Absent"),
        ):
            session_ref.collection("records").document(student_id).set({
                "classId": "class-1",
                "sessionId": session_id,
                "studentId": student_id,
                "status": status,
                "recordedAt": recorded_at,
            })
        return session_id, recorded_at

    def test_instructor_can_correct_present_and_absent_without_changing_record_time(self):
        session_id, recorded_at = self._create_finalized_records_for_correction()
        records_url = f"{self.base_url}/{session_id}/records"

        present_to_absent = self.client.patch(
            f"{records_url}/student-was-present",
            json={"expectedStatus": "Present", "status": "Absent"},
        )
        absent_to_present = self.client.patch(
            f"{records_url}/student-was-absent",
            json={"expectedStatus": "Absent", "status": "Present"},
        )

        self.assertEqual(present_to_absent.status_code, 200, present_to_absent.text)
        self.assertEqual(absent_to_present.status_code, 200, absent_to_present.text)
        self.assertEqual(present_to_absent.json()["status"], "Absent")
        self.assertEqual(absent_to_present.json()["status"], "Present")
        for student_id, expected_status, original_status in (
            ("student-was-present", "Absent", "Present"),
            ("student-was-absent", "Present", "Absent"),
        ):
            record_ref = (
                self.database.collection("classes").document("class-1")
                .collection("attendanceSessions").document(session_id)
                .collection("records").document(student_id)
            )
            record = _snapshot_data(record_ref.get())
            self.assertEqual(record["status"], expected_status)
            self.assertEqual(record["recordedAt"], recorded_at)
            self.assertEqual(record["originalStatus"], original_status)
            self.assertEqual(record["correctedBy"], "instructor-1")
            history = record_ref.collection("correctionHistory").stream()
            self.assertEqual(len(history), 1)
            self.assertEqual(_snapshot_data(history[0])["fromStatus"], original_status)
            self.assertEqual(_snapshot_data(history[0])["toStatus"], expected_status)

    def test_attendance_correction_rejects_invalid_stale_and_unfinalized_changes(self):
        session_id, _ = self._create_finalized_records_for_correction()
        record_url = (
            f"{self.base_url}/{session_id}/records/student-was-present"
        )
        invalid_status = self.client.patch(
            record_url,
            json={"expectedStatus": "Present", "status": "Late"},
        )
        self.assertEqual(invalid_status.status_code, 422)

        stale_status = self.client.patch(
            record_url,
            json={"expectedStatus": "Absent", "status": "Absent"},
        )
        self.assertEqual(stale_status.status_code, 409)

        session_ref = (
            self.database.collection("classes").document("class-1")
            .collection("attendanceSessions").document(session_id)
        )
        session_data = _snapshot_data(session_ref.get())
        session_data["finalizationStatus"] = "pending"
        session_ref.set(session_data)
        unfinalized = self.client.patch(
            record_url,
            json={"expectedStatus": "Present", "status": "Absent"},
        )
        self.assertEqual(unfinalized.status_code, 409)

    def test_student_and_foreign_instructor_cannot_correct_attendance_records(self):
        session_id, _ = self._create_finalized_records_for_correction()
        record_url = (
            f"{self.base_url}/{session_id}/records/student-was-present"
        )
        self.database.collection("users").document("student-correction").set({
            "role": "student",
        })
        main.app.dependency_overrides.clear()
        user = types.SimpleNamespace(
            email="student@example.test",
            email_verified=True,
        )
        with patch.object(
            main,
            "_verified_firebase_user",
            return_value=("student-correction", user),
        ):
            student_response = self.client.patch(
                record_url,
                headers={"Authorization": "Bearer student-token"},
                json={"expectedStatus": "Present", "status": "Absent"},
            )
        self.assertEqual(student_response.status_code, 403)

        main.app.dependency_overrides[main.require_instructor] = lambda: {
            "uid": "another-instructor",
            "email": "other-instructor@example.test",
        }
        foreign_class = self.database.collection("classes").document(
            "foreign-class"
        )
        foreign_class.set({"instructorId": "different-instructor"})
        foreign_response = self.client.patch(
            f"/instructor/classes/foreign-class/attendance-sessions/{session_id}/records/student-was-present",
            json={"expectedStatus": "Present", "status": "Absent"},
        )
        self.assertEqual(foreign_response.status_code, 404)


class FirebaseAuthenticationBoundaryTests(unittest.TestCase):
    def setUp(self):
        self.credentials = HTTPAuthorizationCredentials(
            scheme="Bearer",
            credentials="test-token",
        )
        self.claims = {"uid": "auth-user", "auth_time": 100, "email_verified": True}

    def _user(self, *, disabled=False, valid_after=0):
        return types.SimpleNamespace(
            email="user@example.test",
            email_verified=True,
            photo_url=None,
            disabled=disabled,
            tokens_valid_after_timestamp=valid_after,
        )

    def test_accepts_valid_token_with_one_user_lookup(self):
        with (
            patch.object(main.auth, "verify_id_token", return_value=self.claims),
            patch.object(main.auth, "get_user", return_value=self._user()) as get_user,
        ):
            uid, user = main._verified_firebase_user(self.credentials)

        self.assertEqual(uid, "auth-user")
        self.assertEqual(user.email, "user@example.test")
        get_user.assert_called_once_with("auth-user", app=main.firebase_app)

    def test_valid_token_is_verified_with_the_configured_project_app(self):
        configured_app = types.SimpleNamespace(project_id="attendo-e237f")
        with (
            patch.object(main, "firebase_app", configured_app),
            patch.object(main.auth, "verify_id_token", return_value=self.claims) as verify,
            patch.object(main.auth, "get_user", return_value=self._user()),
        ):
            uid, _ = main._verified_firebase_user(self.credentials)

        self.assertEqual(uid, "auth-user")
        verify.assert_called_once_with("test-token", app=configured_app)

    def test_local_auth_diagnostic_exposes_only_sanitized_rejection_category(self):
        client = TestClient(main.app, base_url="http://127.0.0.1:8000")
        with patch.object(
            main.auth,
            "verify_id_token",
            side_effect=main.auth.InvalidIdTokenError("audience mismatch raw-token"),
        ):
            response = client.get(
                "/auth/me?attendo_auth_diagnostic=1",
                headers={"Authorization": "Bearer test-token"},
            )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.headers.get("X-Attendo-Auth-Rejection"), "audience_or_issuer_mismatch")
        self.assertEqual(response.json()["detail"], "Invalid or expired Firebase ID token")
        self.assertNotIn("raw-token", response.text)
        client.close()

    def test_profile_auth_diagnostic_correlates_without_logging_secrets(self):
        client = TestClient(main.app, base_url="http://127.0.0.1:8000")
        request_id = "4fa13a6e-957b-40ae-9637-c70b69d2f68f"
        bearer_canary = "private-bearer-token-canary"
        exception_canary = "private-verifier-message-canary"
        configured_app = types.SimpleNamespace(project_id="attendo-e237f")
        with (
            patch.dict("os.environ", {
                "ATTENDO_ENVIRONMENT": "development",
                "ATTENDO_AUTH_DIAGNOSTICS": "1",
            }),
            patch.object(main, "firebase_app", configured_app),
            patch.object(
                main.auth,
                "verify_id_token",
                side_effect=main.auth.InvalidIdTokenError(
                    f"JWT decode failure {exception_canary}"
                ),
            ),
            self.assertLogs(main.logger, level="INFO") as logs,
        ):
            response = client.post(
                "/instructor/profile",
                headers={
                    "Authorization": f"Bearer {bearer_canary}",
                    "X-Attendo-Diagnostic-Request-ID": request_id,
                },
            )

        self.assertEqual(response.status_code, 401)
        log_output = " ".join(logs.output)
        self.assertIn(f"request_id={request_id}", log_output)
        self.assertIn("project_id=attendo-e237f", log_output)
        self.assertIn("exception_class=InvalidIdTokenError", log_output)
        self.assertIn("reason=malformed_token", log_output)
        self.assertNotIn(bearer_canary, log_output)
        self.assertNotIn(exception_canary, log_output)
        self.assertNotIn(bearer_canary, response.text)
        client.close()

    def test_profile_auth_diagnostic_is_disabled_outside_development(self):
        client = TestClient(main.app, base_url="http://localhost:8000")
        request_id = "a7de1704-052c-49d0-b9d0-e822a26c2d4d"
        with (
            patch.dict("os.environ", {
                "ATTENDO_ENVIRONMENT": "production",
                "ATTENDO_AUTH_DIAGNOSTICS": "1",
            }),
            patch.object(
                main.auth,
                "verify_id_token",
                side_effect=main.auth.InvalidIdTokenError("invalid token"),
            ),
            self.assertLogs(main.logger, level="INFO") as logs,
        ):
            response = client.post(
                "/instructor/profile",
                headers={
                    "Authorization": "Bearer private-token-canary",
                    "X-Attendo-Diagnostic-Request-ID": request_id,
                },
            )

        self.assertEqual(response.status_code, 401)
        log_output = " ".join(logs.output)
        self.assertNotIn(request_id, log_output)
        self.assertNotIn("Auth diagnostic request_id=", log_output)
        self.assertNotIn("private-token-canary", log_output)
        client.close()

    def test_local_auth_diagnostic_success_uses_shared_verifier_without_deleting(self):
        database = FakeDatabase()
        database.collection("users").document("auth-user").set({"role": "instructor"})
        configured_app = types.SimpleNamespace(project_id="attendo-e237f")
        client = TestClient(main.app, base_url="http://localhost:8000")
        claims = {
            "uid": "auth-user",
            "auth_time": 100,
            "email_verified": True,
        }
        with (
            patch.object(main, "db", database),
            patch.object(main, "firebase_app", configured_app),
            patch.object(main.auth, "verify_id_token", return_value=claims) as verify,
            patch.object(main.auth, "get_user", return_value=self._user()),
            patch.object(main.auth, "delete_user") as delete_user,
        ):
            response = client.get(
                "/auth/me?attendo_auth_diagnostic=1",
                headers={"Authorization": "Bearer exact-test-token"},
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"uid": "auth-user", "email": "user@example.test"})
        verify_call = verify.call_args
        assert verify_call is not None, "Expected token verification to be called"
        self.assertEqual(verify_call.args[0], "exact-test-token")
        self.assertIs(verify_call.kwargs["app"], configured_app)
        delete_user.assert_not_called()
        client.close()

    def test_auth_diagnostic_category_is_not_exposed_for_non_local_api_hosts(self):
        client = TestClient(main.app, base_url="https://api.example.test")
        with patch.object(
            main.auth,
            "verify_id_token",
            side_effect=main.auth.InvalidIdTokenError("audience mismatch"),
        ):
            response = client.get(
                "/auth/me?attendo_auth_diagnostic=1",
                headers={"Authorization": "Bearer test-token"},
            )

        self.assertEqual(response.status_code, 401)
        self.assertIsNone(response.headers.get("X-Attendo-Auth-Rejection"))
        client.close()

    def test_rejects_wrong_project_token_and_logs_only_safe_category(self):
        with (
            patch.object(
                main.auth,
                "verify_id_token",
                side_effect=main.auth.InvalidIdTokenError("audience mismatch secret-token"),
            ),
            self.assertLogs(main.logger, level="WARNING") as logs,
        ):
            with self.assertRaises(HTTPException) as rejected:
                main._verified_firebase_user(self.credentials)

        self.assertEqual(rejected.exception.status_code, 401)
        self.assertIn("category=audience_or_issuer_mismatch", logs.output[0])
        self.assertNotIn("secret-token", " ".join(logs.output))

    def test_missing_and_malformed_bearer_credentials_are_rejected(self):
        for authorization in (None, "Basic malformed-value"):
            headers = {} if authorization is None else {"Authorization": authorization}
            response = TestClient(main.app).get("/auth/me", headers=headers)
            self.assertEqual(response.status_code, 401)
            self.assertEqual(response.json()["detail"], "Bearer token required")

    def test_rejects_invalid_revoked_and_disabled_accounts(self):
        with patch.object(main.auth, "verify_id_token", side_effect=ValueError("invalid")):
            with self.assertRaises(HTTPException) as invalid:
                main._verified_firebase_user(self.credentials)
        self.assertEqual(invalid.exception.status_code, 401)

        with (
            patch.object(main.auth, "verify_id_token", return_value=self.claims),
            patch.object(main.auth, "get_user", return_value=self._user(valid_after=101_000)),
        ):
            with self.assertRaises(HTTPException) as revoked:
                main._verified_firebase_user(self.credentials)
        self.assertEqual(revoked.exception.status_code, 401)

        with (
            patch.object(main.auth, "verify_id_token", return_value=self.claims),
            patch.object(main.auth, "get_user", return_value=self._user(disabled=True)),
        ):
            with self.assertRaises(HTTPException) as disabled:
                main._verified_firebase_user(self.credentials)
        self.assertEqual(disabled.exception.status_code, 401)

    def test_auth_service_failures_return_service_unavailable(self):
        with patch.object(
            main.auth,
            "verify_id_token",
            side_effect=main.auth.CertificateFetchError(
                "auth unavailable",
                RuntimeError("certificate source unavailable"),
            ),
        ):
            with self.assertRaises(HTTPException) as verification_error:
                main._verified_firebase_user(self.credentials)
        self.assertEqual(verification_error.exception.status_code, 503)

        with (
            patch.object(main.auth, "verify_id_token", return_value=self.claims),
            patch.object(
                main.auth,
                "get_user",
                side_effect=main.FirebaseError("unavailable", "auth unavailable"),
            ),
        ):
            with self.assertRaises(HTTPException) as lookup_error:
                main._verified_firebase_user(self.credentials)
        self.assertEqual(lookup_error.exception.status_code, 503)

    def test_cors_requires_explicit_origins_and_keeps_local_development(self):
        origins = main._cors_origins_from_environment("https://instructor.example.edu")
        self.assertIn("http://localhost:5173", origins)
        self.assertIn("http://127.0.0.1:5173", origins)
        self.assertIn("http://localhost:5174", origins)
        self.assertIn("https://instructor.example.edu", origins)
        for invalid in ("*", "https://example.edu/path", "file://example.edu"):
            with self.subTest(origin=invalid), self.assertRaises(ValueError):
                main._cors_origins_from_environment(invalid)

    def test_localhost_5174_profile_preflight_allows_required_method_and_headers(self):
        with TestClient(main.app) as client:
            response = client.options(
                "/instructor/profile",
                headers={
                    "Origin": "http://localhost:5174",
                    "Access-Control-Request-Method": "POST",
                    "Access-Control-Request-Headers": "authorization,content-type",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.headers.get("access-control-allow-origin"),
            "http://localhost:5174",
        )
        self.assertIn("POST", response.headers.get("access-control-allow-methods", ""))
        allowed_headers = response.headers.get("access-control-allow-headers", "").lower()
        self.assertIn("authorization", allowed_headers)
        self.assertIn("content-type", allowed_headers)
        self.assertNotIn("access-control-allow-credentials", response.headers)

    def test_student_profile_put_preflight_is_allowed(self):
        with TestClient(main.app) as client:
            response = client.options(
                "/student/profile",
                headers={
                    "Origin": "http://localhost:5174",
                    "Access-Control-Request-Method": "PUT",
                    "Access-Control-Request-Headers": "authorization,content-type",
                },
            )

        self.assertEqual(response.status_code, 200)
        self.assertIn("PUT", response.headers.get("access-control-allow-methods", ""))

    def test_request_log_records_route_and_status_without_secrets(self):
        with TestClient(main.app) as client:
            with self.assertLogs("attendo.requests", level="INFO") as captured:
                client.get(
                    "/auth/me?probe=secret-query",
                    headers={"Authorization": "Bearer secret-token-value"},
                )

        output = "\n".join(captured.output)
        self.assertIn("method=GET path=/auth/me status=401", output)
        self.assertNotIn("secret-token-value", output)
        self.assertNotIn("secret-query", output)


class AccountDeletionTests(unittest.TestCase):
    def setUp(self):
        self.database = FakeDatabase()
        self.database_patcher = patch("main.db", self.database)
        self.database_patcher.start()
        self.addCleanup(self.database_patcher.stop)
        main.transactional = _fake_transactional
        main.app.dependency_overrides.clear()
        self.client = TestClient(main.app)
        self.uid = "student-delete-test"
        self.database.collection("users").document(self.uid).set({
            "role": "student",
            "fullName": "Taylor Student",
            "studentNumber": "ST-1042",
        })
        class_ref = self.database.collection("classes").document("class-delete-test")
        class_ref.set({"instructorId": "instructor-test", "name": "History"})
        class_ref.collection("enrollments").document(self.uid).set({
            "classId": "class-delete-test",
            "studentId": self.uid,
        })
        session_ref = class_ref.collection("attendanceSessions").document("session-test")
        session_ref.set({
            "classId": "class-delete-test",
            "instructorId": "instructor-test",
            "status": "ended",
            "finalizationStatus": "complete",
        })
        self.record_ref = session_ref.collection("records").document(self.uid)
        self.record_ref.set({
            "classId": "class-delete-test",
            "sessionId": "session-test",
            "studentId": self.uid,
            "studentUid": self.uid,
            "uid": self.uid,
            "email": "student@example.test",
            "status": "Present",
            "recordedAt": datetime(2026, 1, 2, tzinfo=timezone.utc),
        })
        self.record_ref.collection("correctionHistory").document("history-1").set({
            "fromStatus": "Absent",
            "toStatus": "Present",
            "correctedAt": datetime(2026, 1, 2, tzinfo=timezone.utc),
            "correctedBy": "instructor-test",
            "studentName": "Taylor Student",
            "studentNumber": "ST-1042",
            "uid": self.uid,
        })
        self.claims = {
            "uid": self.uid,
            "auth_time": datetime.now(timezone.utc).timestamp(),
        }
        self.user = types.SimpleNamespace(email="student@example.test")

    def tearDown(self):
        self.client.close()
        main.app.dependency_overrides.clear()

    def _delete(self, *, auth_delete_side_effect=None):
        with (
            patch.object(main, "_verified_firebase_identity", return_value=(self.uid, self.user, self.claims)),
            patch.object(main.auth, "delete_user", side_effect=auth_delete_side_effect) as delete_user,
        ):
            response = self.client.delete("/account", headers={"Authorization": "Bearer test"})
        return response, delete_user

    def test_account_deletion_lock_reads_profile_and_job_in_transaction(self):
        profile_ref = self.database.collection("users").document(self.uid)
        job_ref = main._account_deletion_job(self.uid)

        lock_token, identity = main._claim_account_deletion_lock(
            self.uid,
            "student",
            profile_ref,
            job_ref,
        )

        self.assertTrue(lock_token)
        self.assertEqual(identity, ("Taylor Student", "ST-1042"))
        profile = profile_ref.get()
        job = job_ref.get()
        self.assertEqual(_snapshot_data(profile)["deletionStatus"], "pending")
        self.assertEqual(_snapshot_data(job)["lockToken"], lock_token)
        self.assertEqual(_snapshot_data(job)["accountUid"], self.uid)

    def test_account_endpoint_rejects_invalid_firebase_token(self):
        with patch.object(main.auth, "verify_id_token", side_effect=ValueError("invalid token")):
            response = self.client.delete(
                "/account",
                headers={"Authorization": "Bearer invalid-test-token"},
            )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.json()["detail"], "Invalid or expired Firebase ID token")
        self.assertTrue(self.database._snapshot(("users", self.uid)).exists)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_student_deletion_uses_transaction_query_and_preserves_attendance_history(self):
        response, delete_user = self._delete()

        self.assertEqual(response.status_code, 204)
        delete_user.assert_called_once_with(self.uid, app=main.firebase_app)
        self.assertNotIn(("users", self.uid), self.database.documents)
        self.assertNotIn(
            ("classes", "class-delete-test", "enrollments", self.uid),
            self.database.documents,
        )
        records = [
            (path, data) for path, data in self.database.documents.items()
            if len(path) == 6 and path[-2] == "records"
        ]
        self.assertEqual(len(records), 1)
        record_path, record = records[0]
        self.assertNotEqual(record_path[-1], self.uid)
        for key in ("studentId", "studentUid", "uid", "email"):
            self.assertNotIn(key, record)
        self.assertEqual(record["studentName"], "Taylor Student")
        self.assertEqual(record["studentNumber"], "ST-1042")
        self.assertEqual(record["status"], "Present")
        self.assertEqual(record["recordedAt"], datetime(2026, 1, 2, tzinfo=timezone.utc))
        history = self.database._snapshot((*record_path, "correctionHistory", "history-1"))
        self.assertTrue(history.exists)
        history_data = _snapshot_data(history)
        self.assertEqual(history_data["correctedBy"], "instructor-test")
        self.assertEqual(history_data["fromStatus"], "Absent")
        self.assertEqual(history_data["toStatus"], "Present")
        self.assertEqual(history_data["correctedAt"], datetime(2026, 1, 2, tzinfo=timezone.utc))
        self.assertEqual(history_data["studentName"], "Taylor Student")
        self.assertEqual(history_data["studentNumber"], "ST-1042")
        self.assertNotIn("uid", history_data)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_missing_record_collection_group_index_is_retryable_and_preserves_identity(self):
        original_collection_group = self.database.collection_group
        index_failure_pending = True

        def fail_record_query_once(name):
            nonlocal index_failure_pending
            if name == "records" and index_failure_pending:
                index_failure_pending = False
                raise FailedPrecondition(
                    "The query requires a COLLECTION_GROUP_ASC index for collection records and field studentId"
                )
            return original_collection_group(name)

        with patch.object(
            self.database,
            "collection_group",
            side_effect=fail_record_query_once,
        ):
            failed_response, failed_delete_user = self._delete()
            self.assertEqual(failed_response.status_code, 503)
            failed_delete_user.assert_not_called()

            profile = self.database._snapshot(("users", self.uid))
            self.assertTrue(profile.exists)
            self.assertEqual(_snapshot_data(profile).get("deletionStatus"), "pending")
            job = self.database._snapshot(main._account_deletion_job(self.uid).path)
            self.assertTrue(job.exists)
            self.assertEqual(_snapshot_data(job).get("phase"), "firestore_cleanup")
            self.assertEqual(_snapshot_data(job).get("studentName"), "Taylor Student")
            self.assertEqual(_snapshot_data(job).get("studentNumber"), "ST-1042")
            self.assertIsNone(_snapshot_data(job).get("lockToken"))
            self.assertFalse(
                self.database._snapshot(
                    ("classes", "class-delete-test", "enrollments", self.uid)
                ).exists
            )
            self.assertEqual(_snapshot_data(self.record_ref.get()).get("studentId"), self.uid)

            retry_response, retry_delete_user = self._delete()

        self.assertEqual(retry_response.status_code, 204)
        retry_delete_user.assert_called_once_with(self.uid, app=main.firebase_app)
        self.assertNotIn(("users", self.uid), self.database.documents)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))
        migrated_record = next(
            data for path, data in self.database.documents.items()
            if len(path) == 6 and path[-2] == "records"
        )
        self.assertEqual(migrated_record["studentName"], "Taylor Student")
        self.assertEqual(migrated_record["studentNumber"], "ST-1042")
        self.assertNotIn("studentId", migrated_record)

    def test_attendance_api_can_read_and_correct_the_migrated_record(self):
        response, _ = self._delete()
        self.assertEqual(response.status_code, 204)
        record_path = next(
            path for path, data in self.database.documents.items()
            if len(path) == 6 and path[-2] == "records"
        )
        record_id = record_path[-1]
        main.app.dependency_overrides[main.require_instructor] = lambda: {
            "uid": "instructor-test",
            "email": "instructor@example.test",
        }

        records_response = self.client.get(
            "/instructor/classes/class-delete-test/attendance-sessions/session-test/records"
        )
        self.assertEqual(records_response.status_code, 200)
        self.assertEqual(records_response.json()[0]["id"], record_id)
        self.assertEqual(records_response.json()[0]["studentName"], "Taylor Student")
        self.assertEqual(records_response.json()[0]["studentNumber"], "ST-1042")
        self.assertNotIn("studentId", records_response.json()[0])

        correction_response = self.client.patch(
            f"/instructor/classes/class-delete-test/attendance-sessions/session-test/records/{record_id}",
            json={"expectedStatus": "Present", "status": "Absent"},
        )
        self.assertEqual(correction_response.status_code, 200)
        self.assertEqual(correction_response.json()["id"], record_id)
        self.assertEqual(correction_response.json()["status"], "Absent")
        self.assertEqual(correction_response.json()["studentName"], "Taylor Student")
        self.assertEqual(correction_response.json()["studentNumber"], "ST-1042")
        history = self.database._snapshot((*record_path, "correctionHistory", "history-1"))
        self.assertTrue(history.exists)
        self.assertEqual(_snapshot_data(history)["toStatus"], "Present")
        history_entries = self.database.documents.keys()
        self.assertEqual(sum(
            1 for path in history_entries
            if path[:len(record_path)] == record_path and path[-2] == "correctionHistory"
        ), 2)

    def test_legacy_record_without_student_id_is_migrated(self):
        legacy_session = (
            self.database.collection("classes").document("class-delete-test")
            .collection("attendanceSessions").document("legacy-session")
        )
        legacy_session.set({
            "classId": "class-delete-test",
            "instructorId": "instructor-test",
            "status": "ended",
            "finalizationStatus": "complete",
        })
        legacy_record = legacy_session.collection("records").document(self.uid)
        legacy_record.set({
            "classId": "class-delete-test",
            "sessionId": "legacy-session",
            "status": "Absent",
            "recordedAt": datetime(2025, 12, 1, tzinfo=timezone.utc),
            "originalStatus": "Present",
            "correctedAt": datetime(2025, 12, 2, tzinfo=timezone.utc),
            "correctedBy": "instructor-test",
        })
        legacy_record.collection("correctionHistory").document("legacy-correction").set({
            "fromStatus": "Present",
            "toStatus": "Absent",
            "correctedAt": datetime(2025, 12, 2, tzinfo=timezone.utc),
            "correctedBy": "instructor-test",
        })

        response, _ = self._delete()

        self.assertEqual(response.status_code, 204)
        records = [
            (path, data) for path, data in self.database.documents.items()
            if len(path) == 6 and path[-2] == "records"
        ]
        self.assertEqual(len(records), 2)
        migrated = next(data for path, data in records if data["sessionId"] == "legacy-session")
        migrated_path = next(path for path, data in records if data["sessionId"] == "legacy-session")
        self.assertNotEqual(migrated_path[-1], self.uid)
        self.assertNotIn("studentId", migrated)
        self.assertEqual(migrated["studentName"], "Taylor Student")
        self.assertEqual(migrated["studentNumber"], "ST-1042")
        self.assertEqual(migrated["status"], "Absent")
        self.assertEqual(migrated["recordedAt"], datetime(2025, 12, 1, tzinfo=timezone.utc))
        self.assertEqual(migrated["correctedAt"], datetime(2025, 12, 2, tzinfo=timezone.utc))
        history = self.database._snapshot((*migrated_path, "correctionHistory", "legacy-correction"))
        self.assertEqual(_snapshot_data(history)["fromStatus"], "Present")
        self.assertEqual(_snapshot_data(history)["toStatus"], "Absent")
        self.assertEqual(_snapshot_data(history)["correctedBy"], "instructor-test")
        self.assertEqual(_snapshot_data(history)["correctedAt"], datetime(2025, 12, 2, tzinfo=timezone.utc))

    def test_auth_deletion_failure_is_retryable_without_losing_attendance(self):
        response, _ = self._delete(
            auth_delete_side_effect=main.FirebaseError("unavailable", "auth unavailable")
        )
        self.assertEqual(response.status_code, 503)
        pending_profile = self.database._snapshot(("users", self.uid))
        self.assertTrue(pending_profile.exists)
        self.assertEqual(_snapshot_data(pending_profile), {
            "role": "student",
            "deletionStatus": "pending",
        })
        self.assertTrue(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))
        record = next(
            data for path, data in self.database.documents.items()
            if len(path) == 6 and path[-2] == "records"
        )
        self.assertEqual(record["studentName"], "Taylor Student")
        deletion_job = next(
            data for path, data in self.database.documents.items()
            if len(path) == 2 and path[0] == "_accountDeletionJobs"
        )
        self.assertIsNone(deletion_job.get("studentName"))
        self.assertIsNone(deletion_job.get("studentNumber"))

        retried, _ = self._delete()
        self.assertEqual(retried.status_code, 204)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_profile_deletion_failure_keeps_post_auth_recovery_journal(self):
        original_delete = FakeDocumentReference.delete
        failed_once = False

        def fail_profile_delete(reference):
            nonlocal failed_once
            if reference.path == ("users", self.uid) and not failed_once:
                failed_once = True
                raise GoogleAPICallError("temporary profile deletion failure")
            return original_delete(reference)

        with patch.object(FakeDocumentReference, "delete", fail_profile_delete):
            response, _ = self._delete()

        self.assertEqual(response.status_code, 503)
        self.assertTrue(self.database._snapshot(("users", self.uid)).exists)
        journal = self.database._snapshot(main._account_deletion_job(self.uid).path)
        self.assertEqual(_snapshot_data(journal)["phase"], "authentication_deletion")
        self.assertEqual(_snapshot_data(journal)["accountUid"], self.uid)

        future = datetime.now(timezone.utc) + timedelta(minutes=6)

        class FutureDateTime(datetime):
            @classmethod
            def now(cls, tz=None):
                return future if tz else future.replace(tzinfo=None)

        authentication_error = HTTPException(status_code=401, detail="Firebase account not found")
        with (
            patch.object(main, "datetime", FutureDateTime),
            patch.object(main, "_verified_firebase_identity", side_effect=authentication_error),
            patch.object(main.auth, "verify_id_token", return_value=self.claims),
            patch.object(main.auth, "get_user", side_effect=main.auth.UserNotFoundError("not found")),
        ):
            retry = self.client.delete("/account", headers={"Authorization": "Bearer completed-delete-token"})

        self.assertEqual(retry.status_code, 204, retry.text)
        self.assertFalse(self.database._snapshot(("users", self.uid)).exists)
        self.assertFalse(self.database._snapshot(main._account_deletion_job(self.uid).path).exists)

    def test_journal_cleanup_failure_is_visible_and_recoverable(self):
        delete_journal = main._delete_account_deletion_journal
        calls = 0

        def fail_once(job_ref):
            nonlocal calls
            calls += 1
            if calls == 1:
                raise GoogleAPICallError("temporary journal cleanup failure")
            return delete_journal(job_ref)

        with patch.object(
            main,
            "_delete_account_deletion_journal",
            side_effect=fail_once,
        ):
            response, _ = self._delete()
            self.assertEqual(response.status_code, 503)
            self.assertFalse(self.database._snapshot(("users", self.uid)).exists)
            self.assertTrue(self.database._snapshot(main._account_deletion_job(self.uid).path).exists)

            authentication_error = HTTPException(status_code=401, detail="Firebase account not found")
            with (
                patch.object(main, "_verified_firebase_identity", side_effect=authentication_error),
                patch.object(main.auth, "verify_id_token", return_value=self.claims),
                patch.object(main.auth, "get_user", side_effect=main.auth.UserNotFoundError("not found")),
            ):
                retry = self.client.delete("/account", headers={"Authorization": "Bearer completed-delete-token"})

        self.assertEqual(retry.status_code, 204, retry.text)
        self.assertFalse(
            self.database._snapshot(main._account_deletion_job(self.uid).path).exists,
            self.database.documents,
        )

    def test_firestore_cleanup_failure_can_resume_idempotently(self):
        with patch.object(
            main,
            "_migrate_student_attendance_record",
            side_effect=GoogleAPICallError("temporary Firestore failure"),
        ):
            response, _ = self._delete()
        self.assertEqual(response.status_code, 503)
        self.assertTrue(self.database._snapshot(("users", self.uid)).exists)
        self.assertEqual(
            _snapshot_data(self.database._snapshot(("users", self.uid)))["deletionStatus"],
            "pending",
        )

        retried, _ = self._delete()
        self.assertEqual(retried.status_code, 204)
        records = [
            data for path, data in self.database.documents.items()
            if len(path) == 6 and path[-2] == "records"
        ]
        self.assertEqual(len(records), 1)
        self.assertEqual(records[0]["studentName"], "Taylor Student")
        self.assertEqual(records[0]["studentNumber"], "ST-1042")

    def test_recent_authentication_is_required_before_any_deletion_work(self):
        self.claims = {
            "auth_time": datetime.now(timezone.utc).timestamp() - 301,
        }
        response, delete_user = self._delete()
        self.assertEqual(response.status_code, 403)
        delete_user.assert_not_called()
        self.assertTrue(self.database._snapshot(("users", self.uid)).exists)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_unfinalized_session_in_any_enrolled_class_blocks_deletion(self):
        another_class = self.database.collection("classes").document("class-with-active-session")
        another_class.set({"instructorId": "instructor-test"})
        another_class.collection("enrollments").document(self.uid).set({
            "classId": "class-with-active-session",
            "studentId": self.uid,
        })
        another_class.collection("attendanceSessions").document("active-session").set({
            "status": "active",
            "finalizationStatus": "not_started",
        })

        response, delete_user = self._delete()

        self.assertEqual(response.status_code, 409)
        delete_user.assert_not_called()
        self.assertIsNone(
            _snapshot_data(self.database._snapshot(("users", self.uid))).get("deletionStatus")
        )
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_retry_after_auth_deletion_completed_succeeds_after_recent_auth_window(self):
        stale_auth_time = datetime.now(timezone.utc).timestamp() - 600
        self.claims["auth_time"] = stale_auth_time
        job_ref = main._account_deletion_job(self.uid)
        job_ref.set({
            "accountUid": self.uid,
            "role": "student",
            "phase": "authentication_deletion",
            "authorizedAuthTime": stale_auth_time,
        })
        self.database.collection("users").document(self.uid).set({
            "role": "student",
            "deletionStatus": "pending",
        })
        authentication_error = HTTPException(status_code=401, detail="Firebase account not found")
        with (
            patch.object(main, "_verified_firebase_identity", side_effect=authentication_error),
            patch.object(main.auth, "verify_id_token", return_value=self.claims),
            patch.object(main.auth, "get_user", side_effect=main.auth.UserNotFoundError("not found")),
        ):
            response = self.client.delete("/account", headers={"Authorization": "Bearer completed-delete-token"})
        self.assertEqual(response.status_code, 204)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_reconciler_cleans_only_accounts_missing_from_auth(self):
        job_ref = main._account_deletion_job(self.uid)
        job_ref.set({
            "accountUid": self.uid,
            "role": "student",
            "phase": "authentication_deletion",
            "authorizedAuthTime": self.claims["auth_time"],
        })
        self.database.collection("users").document(self.uid).set({
            "role": "student",
            "deletionStatus": "pending",
        })

        with patch.object(main.auth, "get_user", side_effect=main.auth.UserNotFoundError("not found")):
            result = main.reconcile_completed_account_deletions()

        self.assertEqual(result, {"reconciled": 1, "skipped": 0, "failed": 0})
        self.assertFalse(self.database._snapshot(("users", self.uid)).exists)
        self.assertFalse(self.database._snapshot(job_ref.path).exists)

        job_ref.set({
            "accountUid": self.uid,
            "role": "student",
            "phase": "authentication_deletion",
            "authorizedAuthTime": self.claims["auth_time"],
        })
        self.database.collection("users").document(self.uid).set({
            "role": "student",
            "deletionStatus": "pending",
        })
        with patch.object(main.auth, "get_user", return_value=self.user):
            result = main.reconcile_completed_account_deletions()

        self.assertEqual(result, {"reconciled": 0, "skipped": 1, "failed": 0})
        self.assertTrue(self.database._snapshot(job_ref.path).exists)
        self.assertTrue(self.database._snapshot(("users", self.uid)).exists)

    def test_concurrent_deletion_request_is_rejected_while_first_request_holds_lock(self):
        migration_started = threading.Event()
        allow_migration_to_finish = threading.Event()
        first_responses = []
        original_resume = main._resume_student_record_tasks

        def pause_migration(*args, **kwargs):
            migration_started.set()
            if not allow_migration_to_finish.wait(timeout=5):
                raise RuntimeError("The concurrency test did not release the first request")
            return original_resume(*args, **kwargs)

        with (
            patch.object(main, "_verified_firebase_identity", return_value=(self.uid, self.user, self.claims)),
            patch.object(main.auth, "delete_user"),
            patch.object(main, "_resume_student_record_tasks", side_effect=pause_migration),
        ):
            first = threading.Thread(
                target=lambda: first_responses.append(
                    self.client.delete("/account", headers={"Authorization": "Bearer test"})
                )
            )
            first.start()
            self.assertTrue(migration_started.wait(timeout=5))
            with TestClient(main.app) as second_client:
                second_response = second_client.delete(
                    "/account",
                    headers={"Authorization": "Bearer test"},
                )
            allow_migration_to_finish.set()
            first.join(timeout=5)

        self.assertFalse(first.is_alive())
        self.assertEqual(second_response.status_code, 409)
        self.assertEqual(first_responses[0].status_code, 204)

    def test_migration_task_destination_id_is_stable_across_retries(self):
        job_ref = main._account_deletion_job(self.uid)
        job_ref.set({"accountUid": self.uid, "role": "student", "lockToken": "active-lock"})
        with patch.object(
            main.secrets,
            "token_urlsafe",
            side_effect=["opaque-destination-a", "opaque-destination-b"],
        ) as generate_id:
            main._prepare_student_record_tasks(job_ref, self.uid, "active-lock")
            main._prepare_student_record_tasks(job_ref, self.uid, "active-lock")

        tasks = job_ref.collection("records").stream()
        self.assertEqual(len(tasks), 1)
        self.assertEqual(_snapshot_data(tasks[0])["destinationId"], "opaque-destination-a")
        generate_id.assert_called_once_with(18)

    def test_instructor_deletion_removes_owned_classes_and_associated_data(self):
        instructor_id = "instructor-delete-test"
        self.database.collection("users").document(instructor_id).set({"role": "instructor"})
        class_ref = self.database.collection("classes").document("owned-class")
        class_ref.set({
            "instructorId": instructor_id,
        })
        class_ref.collection("enrollments").document("student-1").set({
            "studentId": "student-1",
        })
        session_ref = class_ref.collection("attendanceSessions").document("session-1")
        session_ref.set({"qrTokenHash": "a" * 64})
        session_ref.collection("records").document("record-1").set({"status": "Present"})
        session_ref.collection("records").document("record-1").collection(
            "correctionHistory"
        ).document("history-1").set({"status": "Absent"})
        self.database.collection("attendanceTokenLookup").document("a" * 64).set({
            "classId": "owned-class",
        })
        self.database.collection("classes").document("other-instructor-class").set({
            "instructorId": "another-instructor",
        })
        claims = {"auth_time": datetime.now(timezone.utc).timestamp()}
        user = types.SimpleNamespace(email="instructor@example.test")
        with (
            patch.object(main, "_verified_firebase_identity", return_value=(instructor_id, user, claims)),
            patch.object(main.auth, "delete_user") as delete_user,
        ):
            response = self.client.delete("/account", headers={"Authorization": "Bearer test"})
        self.assertEqual(response.status_code, 204)
        delete_user.assert_called_once_with(instructor_id, app=main.firebase_app)
        self.assertFalse(self.database._snapshot(("users", instructor_id)).exists)
        self.assertFalse(self.database._snapshot(("classes", "owned-class")).exists)
        self.assertFalse(self.database._snapshot(("classes", "owned-class", "enrollments", "student-1")).exists)
        self.assertFalse(self.database._snapshot(("classes", "owned-class", "attendanceSessions", "session-1", "records", "record-1")).exists)
        self.assertFalse(self.database._snapshot(("classes", "owned-class", "attendanceSessions", "session-1", "records", "record-1", "correctionHistory", "history-1")).exists)
        self.assertFalse(self.database._snapshot(("attendanceTokenLookup", "a" * 64)).exists)
        self.assertTrue(self.database._snapshot(("classes", "other-instructor-class")).exists)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))

    def test_instructor_class_cleanup_failure_can_resume(self):
        instructor_id = "instructor-retry-test"
        self.database.collection("users").document(instructor_id).set({"role": "instructor"})
        class_ref = self.database.collection("classes").document("retry-class")
        class_ref.set({"instructorId": instructor_id})
        class_ref.collection("enrollments").document("student-1").set({"studentId": "student-1"})
        claims = {"auth_time": datetime.now(timezone.utc).timestamp()}
        user = types.SimpleNamespace(email="instructor@example.test")
        original_recursive_delete = self.database.recursive_delete
        failed_once = False

        def fail_class_cleanup_once(reference):
            nonlocal failed_once
            if reference.path == ("classes", "retry-class") and not failed_once:
                failed_once = True
                raise GoogleAPICallError("temporary class cleanup failure")
            return original_recursive_delete(reference)

        with (
            patch.object(main, "_verified_firebase_identity", return_value=(instructor_id, user, claims)),
            patch.object(main.auth, "delete_user") as delete_user,
            patch.object(self.database, "recursive_delete", side_effect=fail_class_cleanup_once),
        ):
            response = self.client.delete("/account", headers={"Authorization": "Bearer test"})
            self.assertEqual(response.status_code, 503)
            self.assertTrue(self.database._snapshot(("users", instructor_id)).exists)
            self.assertTrue(self.database._snapshot(("classes", "retry-class")).exists)
            delete_user.assert_not_called()

            retry = self.client.delete("/account", headers={"Authorization": "Bearer test"})

        self.assertEqual(retry.status_code, 204)
        delete_user.assert_called_once_with(instructor_id, app=main.firebase_app)
        self.assertFalse(self.database._snapshot(("classes", "retry-class")).exists)
        self.assertFalse(any(path[0] == "_accountDeletionJobs" for path in self.database.documents))


if __name__ == "__main__":
    unittest.main()
