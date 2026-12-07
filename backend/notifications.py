"""Student QR push notification outbox and durable delivery helpers."""

import hashlib
import logging
import re
from datetime import datetime, timedelta, timezone

from firebase_admin import messaging
from firebase_admin.exceptions import FirebaseError
from google.cloud.firestore_v1 import transactional

logger = logging.getLogger(__name__)

DEVICE_COLLECTION = "pushNotificationDevices"
OUTBOX_COLLECTION = "pushNotificationOutbox"
DELIVERY_COLLECTION = "pushNotificationDeliveries"
SESSION_STARTED_TYPE = "qr_attendance_session_started"
NOTIFICATION_CHANNEL_ID = "attendo_student_alerts"
DEVICE_ID_PATTERN = re.compile(r"^[A-Za-z0-9_-]{16,80}$")


def stable_id(*parts: str) -> str:
    value = "\x1f".join(parts).encode("utf-8")
    return hashlib.sha256(value).hexdigest()


def _notification_content(event: dict) -> tuple[str, str, dict[str, str]]:
    event_type = event.get("eventType")
    class_id = event.get("classId")
    class_name = str(event.get("className") or "Your class")
    data = {"type": str(event_type), "classId": str(class_id)}
    if event_type == SESSION_STARTED_TYPE:
        session_id = event.get("sessionId")
        if isinstance(session_id, str):
            data["sessionId"] = session_id
        return (
            "Attendance session started",
            f"Your instructor has started QR attendance for {class_name}.",
            data,
        )
    raise ValueError("Unsupported student notification type")


def _claim_delivery(database, delivery_ref, *, now: datetime) -> bool:
    @transactional
    def claim(transaction) -> bool:
        snapshot = delivery_ref.get(transaction=transaction)
        current = snapshot.to_dict() if snapshot.exists else {}
        if current.get("status") in {"sent", "skipped", "invalid_token"}:
            return False
        lease_until = current.get("leaseUntil")
        retry_at = current.get("nextAttemptAt")
        if isinstance(lease_until, datetime) and lease_until > now:
            return False
        if isinstance(retry_at, datetime) and retry_at > now:
            return False
        changes = {
            "status": "sending",
            "attempts": int(current.get("attempts", 0)) + 1,
            "leaseUntil": now + timedelta(minutes=2),
            "updatedAt": now,
        }
        if snapshot.exists:
            transaction.update(delivery_ref, changes)
        else:
            transaction.create(delivery_ref, changes)
        return True

    return claim(database.transaction())


def _finish_delivery(delivery_ref, *, status: str, now: datetime, error: str | None = None) -> None:
    current = delivery_ref.get().to_dict() or {}
    attempts = max(1, int(current.get("attempts", 1)))
    changes = {
        "status": status,
        "leaseUntil": None,
        "updatedAt": now,
        "lastError": error,
    }
    if status == "pending":
        changes["nextAttemptAt"] = now + timedelta(
            minutes=min(60, 2 ** min(attempts - 1, 6))
        )
    else:
        changes["nextAttemptAt"] = None
    delivery_ref.update(changes)


def _send_for_student(
    database,
    *,
    event: dict,
    event_id: str,
    student_id: str,
    title: str,
    body: str,
    message_data: dict[str, str],
    now: datetime,
) -> bool:
    user_ref = database.collection("users").document(student_id)
    profile = user_ref.get()
    profile_data = profile.to_dict() if profile.exists else None
    if (
        not profile_data
        or profile_data.get("role") != "student"
        or profile_data.get("deletionStatus") == "pending"
    ):
        return False

    preference = user_ref.collection("pushNotificationSettings") \
        .document("preferences").get()
    if not preference.exists or (preference.to_dict() or {}).get("enabled") is not True:
        return False

    transient_failure = False
    devices = user_ref.collection(DEVICE_COLLECTION).stream()
    for device_snapshot in devices:
        device_ref = device_snapshot.reference
        device = device_snapshot.to_dict() or {}
        token = device.get("token")
        if device.get("active") is not True or not isinstance(token, str) or not token:
            continue
        device_id = device_snapshot.id
        delivery_id = stable_id(event_id, student_id, device_id)
        delivery_ref = database.collection(DELIVERY_COLLECTION).document(delivery_id)
        if not _claim_delivery(database, delivery_ref, now=now):
            delivery_status = (delivery_ref.get().to_dict() or {}).get("status")
            if delivery_status in {"pending", "sending"}:
                transient_failure = True
            continue

        try:
            message = messaging.Message(
                token=token,
                notification=messaging.Notification(title=title, body=body),
                data=message_data,
                android=messaging.AndroidConfig(
                    priority="high",
                    notification=messaging.AndroidNotification(
                        channel_id=NOTIFICATION_CHANNEL_ID,
                    ),
                ),
            )
            messaging.send(message)
            _finish_delivery(delivery_ref, status="sent", now=now)
        except (messaging.UnregisteredError, messaging.SenderIdMismatchError):
            device_ref.update({"active": False, "invalidatedAt": now})
            _finish_delivery(
                delivery_ref,
                status="invalid_token",
                now=now,
                error="FCM token is no longer valid",
            )
        except FirebaseError as error:
            transient_failure = True
            logger.warning(
                "Push delivery failed event=%s student=%s device=%s category=firebase",
                event_id,
                student_id,
                device_id,
            )
            _finish_delivery(
                delivery_ref,
                status="pending",
                now=now,
                error=type(error).__name__,
            )
        except Exception as error:
            transient_failure = True
            logger.exception(
                "Push delivery failed event=%s student=%s device=%s",
                event_id,
                student_id,
                device_id,
            )
            _finish_delivery(
                delivery_ref,
                status="pending",
                now=now,
                error=type(error).__name__,
            )
    return transient_failure


def process_notification_event(database, event_snapshot, *, now: datetime) -> bool:
    event_id = event_snapshot.id
    event = event_snapshot.to_dict() or {}
    if event.get("status") != "pending":
        return False
    next_attempt = event.get("nextAttemptAt")
    if isinstance(next_attempt, datetime) and next_attempt > now:
        return False
    event_type = event.get("eventType")
    class_id = event.get("classId")
    if event_type != SESSION_STARTED_TYPE or not isinstance(class_id, str):
        event_snapshot.reference.update({"status": "failed", "lastError": "invalid_event"})
        return False
    class_snapshot = database.collection("classes").document(class_id).get()
    if not class_snapshot.exists:
        event_snapshot.reference.update({"status": "complete", "completedAt": now})
        return False
    try:
        title, body, message_data = _notification_content(event)
    except ValueError:
        event_snapshot.reference.update({"status": "failed", "lastError": "invalid_event"})
        return False
    enrollments = class_snapshot.reference.collection("enrollments").stream()
    student_ids = set()
    transient_failure = False
    for enrollment_snapshot in enrollments:
        enrollment = enrollment_snapshot.to_dict() or {}
        if enrollment.get("classId") not in {None, class_id}:
            continue
        student_id = enrollment.get("studentId")
        if not isinstance(student_id, str) or not student_id:
            student_id = enrollment_snapshot.id
        if student_id in student_ids:
            continue
        student_ids.add(student_id)
        transient_failure = _send_for_student(
            database,
            event=event,
            event_id=event_id,
            student_id=student_id,
            title=title,
            body=body,
            message_data=message_data,
            now=now,
        ) or transient_failure

    event_snapshot.reference.update({
        "status": "pending" if transient_failure else "complete",
        "attemptedAt": now,
        "completedAt": None if transient_failure else now,
        "nextAttemptAt": now + timedelta(minutes=1) if transient_failure else None,
    })
    return not transient_failure


def process_pending_notification_events(database, *, now: datetime, limit: int = 100) -> int:
    snapshots = (
        database.collection(OUTBOX_COLLECTION)
        .where("status", "==", "pending")
        .where("nextAttemptAt", "<=", now)
        .order_by("nextAttemptAt")
        .limit(limit)
        .stream()
    )
    processed = 0
    for snapshot in snapshots:
        if process_notification_event(database, snapshot, now=now):
            processed += 1
    return processed
