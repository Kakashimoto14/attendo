import hashlib
import hmac
import logging
import os
import re
import secrets
import time
from datetime import datetime, timedelta, timezone
from typing import Literal, TypeGuard
from urllib.parse import quote, urlsplit
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import Depends, FastAPI, HTTPException, Path, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from google.api_core.exceptions import GoogleAPICallError
from google.cloud.firestore_v1 import DELETE_FIELD, SERVER_TIMESTAMP, transactional
from firebase_admin import auth
from firebase_admin.exceptions import FirebaseError
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from firebase import db, firebase_app
import notifications as push_notifications

logging.basicConfig(
    level=os.getenv("ATTENDO_LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger(__name__)
CLASS_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
CLASS_CODE_PATTERN = re.compile(r"^[A-Z0-9-]{4,24}$")
NEW_CLASS_CODE_PATTERN = re.compile(r"^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$")
ATTENDANCE_QR_TOKEN_TTL_SECONDS = 30
DEFAULT_SCHEDULE_TIMEZONE = os.getenv("ATTENDO_SCHEDULE_TIMEZONE", "Asia/Manila")


def _attendance_qr_token_ttl_seconds() -> int:
    """Return the shared QR token lifetime in every environment."""
    return ATTENDANCE_QR_TOKEN_TTL_SECONDS


def _class_data_without_legacy_coordinates(class_data: dict) -> dict:
    return {
        key: value
        for key, value in class_data.items()
        if key not in {"latitude", "longitude"}
    }


def _normalize_class_code(value, *, require_new_format: bool = False):
    if isinstance(value, str):
        value = value.strip().upper()
        pattern = NEW_CLASS_CODE_PATTERN if require_new_format else CLASS_CODE_PATTERN
        if not pattern.fullmatch(value):
            if require_new_format:
                raise ValueError("Class code must use the XXXX-XXXX format")
            raise ValueError("Class code must contain 4-24 letters, numbers, or hyphens")
    return value


def _class_code_is_in_use(
    transaction,
    code: str,
    except_class_id: str | None = None,
) -> bool:
    matches = transaction.get(
        db.collection("classes").where("code", "==", code)
    )
    return any(snapshot.id != except_class_id for snapshot in matches)


def _new_invitation_code() -> str:
    characters = "".join(secrets.choice(CLASS_CODE_ALPHABET) for _ in range(8))
    return f"{characters[:4]}-{characters[4:]}"


def _invitation_url(code: str) -> str:
    public_website_url = os.getenv("ATTENDO_PUBLIC_WEBSITE_URL", "").strip()
    if public_website_url:
        parsed = urlsplit(public_website_url)
        if (
            parsed.scheme == "https"
            and parsed.netloc
            and parsed.path in {"", "/"}
            and parsed.username is None
            and parsed.password is None
            and not parsed.query
            and not parsed.fragment
        ):
            return f"{public_website_url.rstrip('/')}/join/{quote(code, safe='')}"
    return f"attendo://join/{code}"


def _student_class_details(
    class_id: str,
    class_data: dict[str, object],
) -> dict[str, object]:
    instructor_name = ""
    instructor_id = class_data.get("instructorId")
    if isinstance(instructor_id, str) and instructor_id:
        instructor_snapshot = (
            db.collection("users").document(instructor_id).get()
        )
        instructor_profile = (
            instructor_snapshot.to_dict() if instructor_snapshot.exists else None
        )
        if instructor_profile:
            instructor_name = (
                instructor_profile.get("fullName")
                or instructor_profile.get("email")
                or ""
            )

    return {
        **class_data,
        "id": class_id,
        "classId": class_id,
        "instructor": instructor_name,
    }


def _require_class_instructor_profile(class_data, transaction=None):
    instructor_id = class_data.get("instructorId")
    if not isinstance(instructor_id, str) or not instructor_id.strip() or "/" in instructor_id:
        raise HTTPException(status_code=409, detail="This class invitation is unavailable")

    instructor_snapshot = db.collection("users").document(instructor_id).get(
        transaction=transaction
    )
    instructor_profile = (
        instructor_snapshot.to_dict() if instructor_snapshot.exists else None
    )
    if (
        not instructor_profile
        or instructor_profile.get("role") != "instructor"
        or instructor_profile.get("deletionStatus") == "pending"
    ):
        raise HTTPException(status_code=409, detail="This class invitation is unavailable")
    return instructor_profile


def _public_class_invitation_preview(class_data):
    instructor_profile = _require_class_instructor_profile(class_data)
    name = class_data.get("name")
    if not isinstance(name, str) or not name.strip():
        raise HTTPException(status_code=409, detail="This class invitation is unavailable")
    full_name = instructor_profile.get("fullName")
    instructor_name = (
        full_name.strip()
        if isinstance(full_name, str) and full_name.strip()
        else "Instructor"
    )

    return {
        "name": name.strip(),
        "section": class_data.get("section") if isinstance(class_data.get("section"), str) else "",
        "subject": class_data.get("subject") if isinstance(class_data.get("subject"), str) else "",
        "instructorName": instructor_name,
    }


def _run_firestore_transaction(callback):
    @transactional
    def run(transaction):
        return callback(transaction)

    return run(db.transaction())


def _require_account_not_deleting(transaction, uid: str, role: str) -> None:
    profile_ref = db.collection("users").document(uid)
    profile = profile_ref.get(transaction=transaction)
    data = profile.to_dict() if profile.exists else None
    if not data or data.get("role") != role:
        raise HTTPException(status_code=403, detail="A valid account profile is required")
    if data.get("deletionStatus") == "pending":
        raise HTTPException(status_code=403, detail="Account deletion is in progress")


def _require_owned_class(class_snapshot, instructor_id: str) -> dict[str, object]:
    class_data = class_snapshot.to_dict() if class_snapshot.exists else None
    if not class_data or class_data.get("instructorId") != instructor_id:
        raise HTTPException(status_code=404, detail="Class not found")
    return class_data


def _require_owned_attendance_session(
    session_snapshot,
    class_id: str,
    instructor_id: str,
) -> dict[str, object]:
    session_data = session_snapshot.to_dict() if session_snapshot.exists else None
    if (
        not session_data
        or session_data.get("classId") != class_id
        or session_data.get("instructorId") != instructor_id
    ):
        raise HTTPException(status_code=404, detail="Attendance session not found")
    return session_data


def _class_has_attendance_in_progress(
    class_ref,
    class_data: dict[str, object],
    transaction,
) -> bool:
    sessions = class_ref.collection("attendanceSessions")
    session_id = class_data.get("activeAttendanceSessionId")
    if isinstance(session_id, str) and session_id:
        session_snapshot = sessions.document(session_id).get(
            transaction=transaction
        )
        if session_snapshot.exists:
            session_data = session_snapshot.to_dict() or {}
            if not (
                session_data.get("status") == "ended"
                and session_data.get("finalizationStatus") == "complete"
            ):
                return True

    pending_sessions = transaction.get(
        sessions.where("finalizationStatus", "==", "pending")
    )
    return any(pending_sessions)


def _attendance_enrollment_student_id(
    enrollment_snapshot,
    class_id: str,
) -> str | None:
    enrollment_data = enrollment_snapshot.to_dict()
    if (
        not isinstance(enrollment_data, dict)
        or enrollment_data.get("classId") != class_id
    ):
        logger.warning(
            "Skipping malformed or mismatched enrollment during attendance finalization"
        )
        return None

    if "studentId" in enrollment_data:
        student_id = enrollment_data.get("studentId")
    else:
        student_id = enrollment_snapshot.id

    if (
        not isinstance(student_id, str)
        or not student_id
        or student_id != student_id.strip()
        or len(student_id) > 128
        or "/" in student_id
        or any(ord(character) < 32 for character in student_id)
    ):
        logger.warning(
            "Skipping enrollment with an invalid student ID during attendance finalization"
        )
        return None

    return student_id


def _attendance_token_is_unexpired(
    expires_at,
    now: datetime,
) -> bool:
    if not isinstance(expires_at, datetime):
        return False
    if expires_at.tzinfo is None:
        expires_at = expires_at.replace(tzinfo=timezone.utc)
    return expires_at > now


def _is_attendance_token_hash(value: object) -> TypeGuard[str]:
    return (
        isinstance(value, str)
        and len(value) == 64
        and re.fullmatch(r"[a-f0-9]{64}", value) is not None
    )


def _attendance_session_response(
    session_id: str,
    session_data: dict[str, object],
) -> "AttendanceSessionResponse":
    return AttendanceSessionResponse.model_validate({"id": session_id, **session_data})


def _attendance_record_identity_is_valid(
    record_data: dict[str, object],
    record_id: str,
) -> bool:
    student_id = record_data.get("studentId")
    if isinstance(student_id, str):
        return student_id == record_id
    return (
        student_id is None
        and isinstance(record_data.get("studentName"), str)
        and isinstance(record_data.get("studentNumber"), str)
    )


def _attendance_record_response(
    record_snapshot,
    class_id: str,
    session_id: str,
) -> "AttendanceRecordResponse":
    record_data = record_snapshot.to_dict() or {}
    if (
        not _attendance_record_identity_is_valid(record_data, record_snapshot.id)
        or record_data.get("classId") != class_id
        or record_data.get("sessionId") != session_id
        or record_data.get("status") not in {"Present", "Absent"}
    ):
        raise HTTPException(
            status_code=500,
            detail="An attendance record contains invalid data",
        )
    return AttendanceRecordResponse(id=record_snapshot.id, **record_data)


def _create_absent_record_if_missing(
    record_ref,
    class_id: str,
    session_id: str,
    student_id: str,
    student_name: str,
    student_number: str,
) -> bool:
    def create_if_missing(transaction) -> bool:
        record_snapshot = record_ref.get(transaction=transaction)
        if record_snapshot.exists:
            record_data = record_snapshot.to_dict() or {}
            if (
                record_data.get("studentId") != student_id
                or record_data.get("classId") != class_id
                or record_data.get("sessionId") != session_id
                or record_data.get("status") not in {"Present", "Absent"}
            ):
                raise HTTPException(
                    status_code=500,
                    detail="An attendance record contains invalid data",
                )
            return False

        transaction.create(
            record_ref,
            {
                "classId": class_id,
                "sessionId": session_id,
                "studentId": student_id,
                "studentName": student_name,
                "studentNumber": student_number,
                "status": "Absent",
                "recordedAt": SERVER_TIMESTAMP,
            },
        )
        return True

    return _run_firestore_transaction(create_if_missing)


class ClassScheduleMeeting(BaseModel):
    model_config = ConfigDict(extra="forbid")

    day: Literal[
        "Monday",
        "Tuesday",
        "Wednesday",
        "Thursday",
        "Friday",
        "Saturday",
        "Sunday",
    ]
    start: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    end: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")

    @model_validator(mode="after")
    def validate_time_range(self):
        if self.end <= self.start:
            raise ValueError("Meeting end time must be after its start time")
        return self


class ClassFields(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=80)
    section: str = Field(min_length=1, max_length=40)
    room: str = Field(min_length=1, max_length=50)
    schedule: list[ClassScheduleMeeting] = Field(min_length=1)
    color: str = Field(min_length=1, max_length=64)
    code: str = Field(min_length=9, max_length=9)
    archived: bool
    scheduleTimezone: str | None = None

    @model_validator(mode="before")
    @classmethod
    def ignore_legacy_classroom_coordinates(cls, value):
        if isinstance(value, dict):
            value = dict(value)
            value.pop("latitude", None)
            value.pop("longitude", None)
        return value

    @field_validator("name", "section", "room", "color", "code", mode="before")
    @classmethod
    def normalize_required_text(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("Field must not be blank")
        return value

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value):
        return _normalize_class_code(value, require_new_format=True)

    @field_validator("scheduleTimezone")
    @classmethod
    def validate_schedule_timezone(cls, value):
        if value is None:
            return value
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Schedule timezone must be an IANA timezone")
        value = value.strip()
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise ValueError("Schedule timezone must be a valid IANA timezone") from error
        return value

class ClassPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=80)
    section: str | None = Field(default=None, min_length=1, max_length=40)
    room: str | None = Field(default=None, min_length=1, max_length=50)
    schedule: list[ClassScheduleMeeting] | None = Field(default=None, min_length=1)
    color: str | None = Field(default=None, min_length=1, max_length=64)
    code: str | None = Field(default=None, min_length=9, max_length=9)
    archived: bool | None = None
    scheduleTimezone: str | None = None

    @model_validator(mode="before")
    @classmethod
    def ignore_legacy_classroom_coordinates(cls, value):
        if isinstance(value, dict):
            value = dict(value)
            value.pop("latitude", None)
            value.pop("longitude", None)
        return value

    @field_validator("name", "section", "room", "color", "code", mode="before")
    @classmethod
    def normalize_required_text(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("Field must not be blank")
        return value

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value):
        return _normalize_class_code(value, require_new_format=True)

    @field_validator("scheduleTimezone")
    @classmethod
    def validate_schedule_timezone(cls, value):
        if value is None:
            return value
        if not isinstance(value, str) or not value.strip():
            raise ValueError("Schedule timezone must be an IANA timezone")
        value = value.strip()
        try:
            ZoneInfo(value)
        except (ZoneInfoNotFoundError, ValueError) as error:
            raise ValueError("Schedule timezone must be a valid IANA timezone") from error
        return value

    @model_validator(mode="after")
    def validate_patch_fields(self):
        if not self.model_fields_set:
            raise ValueError("At least one class field must be provided")
        if any(getattr(self, field) is None for field in self.model_fields_set):
            raise ValueError("Class fields must not be null")
        return self


class StudentEnrollmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    code: str = Field(min_length=4, max_length=24)

    @field_validator("code", mode="before")
    @classmethod
    def normalize_code(cls, value):
        return _normalize_class_code(value)


class StudentProfileUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fullName: str = Field(min_length=1, max_length=120)
    studentNumber: str = Field(pattern=r"^\d{2}-\d{5}$")
    course: str = Field(min_length=1, max_length=120)
    section: str = Field(min_length=1, max_length=80)
    yearLevel: Literal["1st Year", "2nd Year", "3rd Year", "4th Year", "5th Year"]

    @field_validator("fullName", mode="before")
    @classmethod
    def normalize_full_name(cls, value):
        if isinstance(value, str):
            value = " ".join(value.split())
        return value

    @field_validator("studentNumber", mode="before")
    @classmethod
    def normalize_student_number(cls, value):
        if isinstance(value, str):
            if not re.fullmatch(r"\d{2}-\d{5}", value):
                raise ValueError(
                    "Student number must use XX-XXXXX format (two digits, a hyphen, and five digits)"
                )
        return value

    @field_validator("course", "section", mode="before")
    @classmethod
    def normalize_profile_text(cls, value):
        if isinstance(value, str):
            value = value.strip()
        return value


class StudentPushPreferenceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    enabled: bool


class StudentPushDeviceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    deviceId: str = Field(pattern=r"^[A-Za-z0-9_-]{16,80}$")
    token: str = Field(min_length=20, max_length=4096)

    @field_validator("token")
    @classmethod
    def validate_fcm_token(cls, value):
        if not value or any(character.isspace() for character in value):
            raise ValueError("A valid FCM device token is required")
        return value


class StudentPushDeviceRemovalRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    deviceId: str = Field(pattern=r"^[A-Za-z0-9_-]{16,80}$")


class AttendanceSessionResponse(BaseModel):
    id: str
    classId: str
    instructorId: str
    status: Literal["active", "ended"]
    startedAt: datetime
    endedAt: datetime | None = None
    finalizationStatus: Literal["not_started", "pending", "complete"]
    finalizedAt: datetime | None = None


class AttendanceRecordResponse(BaseModel):
    id: str
    classId: str
    sessionId: str
    studentId: str | None = None
    studentName: str | None = None
    studentNumber: str | None = None
    status: Literal["Present", "Absent"]
    recordedAt: datetime
    originalStatus: Literal["Present", "Absent"] | None = None
    correctedAt: datetime | None = None
    correctedBy: str | None = None


class AttendanceRecordCorrectionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expectedStatus: Literal["Present", "Absent"]
    status: Literal["Present", "Absent"]


class EndAttendanceSessionResponse(BaseModel):
    session: AttendanceSessionResponse
    absentRecordsCreated: int


class AttendanceQRTokenResponse(BaseModel):
    classId: str
    sessionId: str
    token: str
    expiresAt: datetime


class StudentAttendanceCheckInRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    token: str = Field(
        min_length=43,
        max_length=43,
        pattern=r"^[A-Za-z0-9_-]{43}$",
    )
    classId: str = Field(min_length=1, max_length=150, pattern=r"^[^/]+$")


class InstructorProfileCompletion(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fullName: str = Field(min_length=1, max_length=120)

    @field_validator("fullName", mode="before")
    @classmethod
    def normalize_full_name(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("Full name must not be blank")
        return value


class InstructorProfileUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    fullName: str = Field(min_length=1, max_length=120)

    @field_validator("fullName", mode="before")
    @classmethod
    def normalize_full_name(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("Display name must not be blank")
        return value


app = FastAPI()


def _cors_origins_from_environment(value: str | None = None) -> list[str]:
    configured = os.getenv("ATTENDO_CORS_ORIGINS", "") if value is None else value
    origins = {
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
    }
    for item in configured.split(","):
        origin = item.strip().rstrip("/")
        if not origin:
            continue
        parsed = urlsplit(origin)
        if (
            origin == "*"
            or parsed.scheme not in {"http", "https"}
            or not parsed.hostname
            or parsed.username is not None
            or parsed.password is not None
            or parsed.path
            or parsed.query
            or parsed.fragment
        ):
            raise ValueError("ATTENDO_CORS_ORIGINS must contain explicit HTTP(S) origins")
        origins.add(origin)
    return sorted(origins)


app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins_from_environment(),
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=[
        "Authorization",
        "Content-Type",
        "X-Attendo-Diagnostic-Request-ID",
    ],
    expose_headers=["X-Attendo-Auth-Rejection"],
)
request_logger = logging.getLogger("attendo.requests")


@app.middleware("http")
async def log_requests(request: Request, call_next):
    """Record method, path, status and duration only: never headers, tokens, bodies or query strings."""
    started = time.perf_counter()
    try:
        response = await call_next(request)
    except Exception:
        request_logger.exception(
            "request failed method=%s path=%s", request.method, request.url.path
        )
        raise
    request_logger.info(
        "request method=%s path=%s status=%s duration_ms=%.1f",
        request.method,
        request.url.path,
        response.status_code,
        (time.perf_counter() - started) * 1000,
    )
    return response


bearer_scheme = HTTPBearer(auto_error=False)
LOCAL_DIAGNOSTIC_HOSTS = {"localhost", "127.0.0.1", "::1"}
AUTH_DIAGNOSTIC_REQUEST_ID_PATTERN = re.compile(
    r"^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
    re.IGNORECASE,
)
AUTH_VERIFIER_DIAGNOSTIC_REASONS = {
    "audience_or_issuer_mismatch",
    "invalid_signature",
    "expired_token",
    "revoked_token",
    "malformed_token",
    "invalid_value",
    "other_invalid_token",
}


def _local_auth_diagnostic_enabled(request: Request | None) -> bool:
    return bool(
        request
        and request.url.path == "/auth/me"
        and request.query_params.get("attendo_auth_diagnostic") == "1"
        and request.url.hostname in LOCAL_DIAGNOSTIC_HOSTS
    )


def _auth_rejection_headers(category: str, *, diagnostic: bool) -> dict[str, str]:
    if not diagnostic:
        return {}
    return {"X-Attendo-Auth-Rejection": category}


def _local_auth_diagnostic_request_id(request: Request | None) -> str | None:
    environment = os.getenv("ATTENDO_ENVIRONMENT", "").strip().casefold()
    enabled = os.getenv("ATTENDO_AUTH_DIAGNOSTICS", "").strip() == "1"
    if not (
        request
        and enabled
        and environment in {"local", "dev", "development"}
        and request.url.hostname in LOCAL_DIAGNOSTIC_HOSTS
    ):
        return None

    request_id = request.headers.get("X-Attendo-Diagnostic-Request-ID", "")
    if not AUTH_DIAGNOSTIC_REQUEST_ID_PATTERN.fullmatch(request_id):
        return None
    return request_id.lower()


def _auth_verifier_exception_class(error: Exception) -> str:
    if isinstance(error, auth.RevokedIdTokenError):
        return "RevokedIdTokenError"
    if isinstance(error, auth.ExpiredIdTokenError):
        return "ExpiredIdTokenError"
    if isinstance(error, auth.InvalidIdTokenError):
        return "InvalidIdTokenError"
    if isinstance(error, ValueError):
        return "ValueError"
    return "OtherVerifierError"


def _auth_verifier_diagnostic_reason(error: Exception) -> str:
    if isinstance(error, auth.RevokedIdTokenError):
        return "revoked_token"
    if isinstance(error, auth.ExpiredIdTokenError):
        return "expired_token"

    message = str(error).casefold()
    if "audience" in message or "issuer" in message or "project" in message:
        return "audience_or_issuer_mismatch"
    if "signature" in message:
        return "invalid_signature"
    if "expired" in message:
        return "expired_token"
    if any(term in message for term in ("segment", "decode", "malformed", "jwt format")):
        return "malformed_token"
    if isinstance(error, ValueError):
        return "invalid_value"
    return "other_invalid_token"


def _log_auth_verifier_diagnostic(
    request_id: str | None,
    *,
    accepted: bool,
    error: Exception | None = None,
) -> None:
    if request_id is None:
        return
    project_id = getattr(firebase_app, "project_id", None)
    if not isinstance(project_id, str) or not re.fullmatch(r"[A-Za-z0-9:-]{1,128}", project_id):
        project_id = "unavailable"
    if accepted:
        logger.info(
            "Auth diagnostic request_id=%s result=token_verified project_id=%s",
            request_id,
            project_id,
        )
        return

    safe_error = error or Exception()
    exception_class = _auth_verifier_exception_class(safe_error)
    reason = _auth_verifier_diagnostic_reason(safe_error)
    if reason not in AUTH_VERIFIER_DIAGNOSTIC_REASONS:
        reason = "other_invalid_token"
    logger.info(
        "Auth diagnostic request_id=%s result=token_rejected project_id=%s exception_class=%s reason=%s",
        request_id,
        project_id,
        exception_class,
        reason,
    )


def _firebase_token_rejection_category(error: Exception) -> str:
    if isinstance(error, auth.RevokedIdTokenError):
        return "revoked_token"
    if isinstance(error, auth.ExpiredIdTokenError):
        return "expired_token"

    message = str(error).casefold()
    if "audience" in message or "issuer" in message or "project" in message:
        return "audience_or_issuer_mismatch"
    if "signature" in message:
        return "invalid_signature"
    if "expired" in message:
        return "expired_token"
    return "invalid_token"


def _verified_firebase_identity(
    credentials: HTTPAuthorizationCredentials | None,
    *,
    diagnostic: bool = False,
    diagnostic_request_id: str | None = None,
):
    if credentials is None:
        logger.warning("Firebase ID token rejected category=missing_or_malformed_bearer")
        headers = {
            "WWW-Authenticate": "Bearer",
            **_auth_rejection_headers("missing_or_malformed_bearer", diagnostic=diagnostic),
        }
        raise HTTPException(
            status_code=401,
            detail="Bearer token required",
            headers=headers,
        )

    try:
        decoded_token = auth.verify_id_token(
            credentials.credentials,
            app=firebase_app,
        )
        _log_auth_verifier_diagnostic(diagnostic_request_id, accepted=True)
    except (auth.InvalidIdTokenError, ValueError) as error:
        category = _firebase_token_rejection_category(error)
        _log_auth_verifier_diagnostic(
            diagnostic_request_id,
            accepted=False,
            error=error,
        )
        logger.warning(
            "Firebase ID token rejected category=%s",
            category,
        )
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Firebase ID token",
            headers={
                "WWW-Authenticate": "Bearer",
                **_auth_rejection_headers(category, diagnostic=diagnostic),
            },
        ) from error
    except auth.CertificateFetchError as error:
        logger.exception("Firebase ID token verification is unavailable")
        raise HTTPException(
            status_code=503,
            detail="Firebase Authentication is unavailable",
        ) from error

    uid = decoded_token.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Firebase ID token",
            headers={
                "WWW-Authenticate": "Bearer",
                **_auth_rejection_headers("invalid_uid_claim", diagnostic=diagnostic),
            },
        )

    try:
        user = auth.get_user(uid, app=firebase_app)
    except auth.UserNotFoundError as error:
        raise HTTPException(
            status_code=401,
            detail="Firebase account not found",
            headers={
                "WWW-Authenticate": "Bearer",
                **_auth_rejection_headers("firebase_user_not_found", diagnostic=diagnostic),
            },
        ) from error
    except FirebaseError as error:
        logger.exception("Firebase user lookup failed")
        raise HTTPException(
            status_code=503,
            detail="Firebase Authentication is unavailable",
        ) from error

    auth_time = decoded_token.get("auth_time")
    valid_after = user.tokens_valid_after_timestamp
    if user.disabled:
        logger.warning("Firebase ID token rejected category=disabled_account")
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Firebase ID token",
            headers={
                "WWW-Authenticate": "Bearer",
                **_auth_rejection_headers("disabled_account", diagnostic=diagnostic),
            },
        )
    if not isinstance(auth_time, (int, float)):
        logger.warning("Firebase ID token rejected category=missing_auth_time")
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Firebase ID token",
            headers={
                "WWW-Authenticate": "Bearer",
                **_auth_rejection_headers("missing_auth_time", diagnostic=diagnostic),
            },
        )
    if valid_after is not None and auth_time < valid_after / 1000:
        logger.warning("Firebase ID token rejected category=revoked_or_stale_auth_time")
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired Firebase ID token",
            headers={
                "WWW-Authenticate": "Bearer",
                **_auth_rejection_headers("revoked_or_stale_auth_time", diagnostic=diagnostic),
            },
        )

    if not user.email_verified or not user.email:
        raise HTTPException(
            status_code=403,
            detail="A verified email address is required",
        )

    return uid, user, decoded_token


def _verified_firebase_user(
    credentials: HTTPAuthorizationCredentials | None,
    *,
    diagnostic: bool = False,
    diagnostic_request_id: str | None = None,
):
    uid, user, _ = _verified_firebase_identity(
        credentials,
        diagnostic=diagnostic,
        diagnostic_request_id=diagnostic_request_id,
    )
    return uid, user


def require_instructor(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, str]:
    diagnostic = _local_auth_diagnostic_enabled(request)
    uid, user = _verified_firebase_user(credentials, diagnostic=diagnostic)

    try:
        profile = db.collection("users").document(uid).get()
    except GoogleAPICallError as error:
        logger.exception("Instructor authorization profile lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor profile service is unavailable",
        ) from error

    profile_data = profile.to_dict() if profile.exists else None
    if not profile_data or profile_data.get("role") != "instructor":
        raise HTTPException(
            status_code=403,
            detail="An instructor profile is required",
            headers=_auth_rejection_headers("instructor_profile_required", diagnostic=diagnostic),
        )
    if profile_data.get("deletionStatus") == "pending":
        raise HTTPException(
            status_code=403,
            detail="Account deletion is in progress",
            headers=_auth_rejection_headers("account_deletion_in_progress", diagnostic=diagnostic),
        )

    return {"uid": uid, "email": user.email}


def require_student(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, str | None]:
    uid, user = _verified_firebase_user(credentials)

    try:
        profile = db.collection("users").document(uid).get()
    except GoogleAPICallError as error:
        logger.exception("Student authorization profile lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The student profile service is unavailable",
        ) from error

    profile_data = profile.to_dict() if profile.exists else None
    if not profile_data or profile_data.get("role") != "student":
        raise HTTPException(
            status_code=403,
            detail="A student profile is required",
        )
    if profile_data.get("deletionStatus") == "pending":
        raise HTTPException(status_code=403, detail="Account deletion is in progress")

    return {"uid": uid, "email": user.email}


@app.put("/student/profile")
def update_student_profile(
    profile_update: StudentProfileUpdateRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, str]:
    uid = student.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="A student profile is required")

    profile_ref = db.collection("users").document(uid)

    def update_profile(transaction) -> None:
        snapshot = profile_ref.get(transaction=transaction)
        current = snapshot.to_dict() if snapshot.exists else None
        if not current or current.get("role") != "student":
            raise HTTPException(status_code=403, detail="A student profile is required")
        if current.get("deletionStatus") == "pending":
            raise HTTPException(status_code=403, detail="Account deletion is in progress")

        matches = transaction.get(
            db.collection("users").where(
                "studentNumber", "==", profile_update.studentNumber
            )
        )
        if any(match.id != uid for match in matches):
            raise HTTPException(status_code=409, detail="Student number is already in use")

        transaction.update(profile_ref, {
            "fullName": profile_update.fullName,
            "studentNumber": profile_update.studentNumber,
            "course": profile_update.course,
            "section": profile_update.section,
            "yearLevel": profile_update.yearLevel,
        })

    try:
        _run_firestore_transaction(update_profile)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student profile update failed")
        raise HTTPException(
            status_code=503,
            detail="The student profile service is unavailable",
        ) from error

    return {
        "fullName": profile_update.fullName,
        "studentNumber": profile_update.studentNumber,
        "course": profile_update.course,
        "section": profile_update.section,
        "yearLevel": profile_update.yearLevel,
    }


def _push_preference_ref(uid: str):
    return (
        db.collection("users")
        .document(uid)
        .collection("pushNotificationSettings")
        .document("preferences")
    )


@app.get("/student/push-notifications")
def get_student_push_notification_preference(
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, bool]:
    uid = student.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="A student profile is required")
    try:
        preference = _push_preference_ref(uid).get()
    except GoogleAPICallError as error:
        logger.exception("Student push preference lookup failed")
        raise HTTPException(status_code=503, detail="Push settings are unavailable") from error
    enabled = preference.exists and (preference.to_dict() or {}).get("enabled") is True
    return {"enabled": enabled}


@app.put("/student/push-notifications")
def set_student_push_notification_preference(
    preference: StudentPushPreferenceRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, bool]:
    uid = student.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="A student profile is required")
    preference_ref = _push_preference_ref(uid)
    profile_ref = db.collection("users").document(uid)

    def update_preference(transaction) -> None:
        profile = profile_ref.get(transaction=transaction)
        profile_data = profile.to_dict() if profile.exists else None
        if not profile_data or profile_data.get("role") != "student":
            raise HTTPException(status_code=403, detail="A student profile is required")
        if profile_data.get("deletionStatus") == "pending":
            raise HTTPException(status_code=403, detail="Account deletion is in progress")
        current = preference_ref.get(transaction=transaction)
        changes = {"enabled": preference.enabled, "updatedAt": SERVER_TIMESTAMP}
        if current.exists:
            transaction.update(preference_ref, changes)
        else:
            transaction.create(preference_ref, changes)

    try:
        _run_firestore_transaction(update_preference)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student push preference update failed")
        raise HTTPException(status_code=503, detail="Push settings could not be saved") from error
    return {"enabled": preference.enabled}


@app.put("/student/push-notifications/device")
def register_student_push_device(
    device: StudentPushDeviceRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, bool]:
    uid = student.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="A student profile is required")
    profile_ref = db.collection("users").document(uid)
    preference_ref = _push_preference_ref(uid)
    device_ref = profile_ref.collection(push_notifications.DEVICE_COLLECTION).document(
        device.deviceId
    )

    def register(transaction) -> None:
        profile = profile_ref.get(transaction=transaction)
        profile_data = profile.to_dict() if profile.exists else None
        preference = preference_ref.get(transaction=transaction)
        if not profile_data or profile_data.get("role") != "student":
            raise HTTPException(status_code=403, detail="A student profile is required")
        if profile_data.get("deletionStatus") == "pending":
            raise HTTPException(status_code=403, detail="Account deletion is in progress")
        if not preference.exists or (preference.to_dict() or {}).get("enabled") is not True:
            raise HTTPException(status_code=409, detail="Enable push notifications first")
        current = device_ref.get(transaction=transaction)
        changes = {
            "token": device.token,
            "active": True,
            "platform": "android",
            "updatedAt": SERVER_TIMESTAMP,
        }
        if current.exists:
            transaction.update(device_ref, changes)
        else:
            transaction.create(device_ref, {**changes, "createdAt": SERVER_TIMESTAMP})

    try:
        _run_firestore_transaction(register)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student push device registration failed")
        raise HTTPException(status_code=503, detail="This device could not be registered") from error
    return {"registered": True}


@app.delete("/student/push-notifications/device")
def unregister_student_push_device(
    device: StudentPushDeviceRemovalRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> Response:
    uid = student.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="A student profile is required")
    device_ref = (
        db.collection("users")
        .document(uid)
        .collection(push_notifications.DEVICE_COLLECTION)
        .document(device.deviceId)
    )
    try:
        snapshot = device_ref.get()
        if snapshot.exists:
            device_ref.update({"active": False, "updatedAt": SERVER_TIMESTAMP})
    except GoogleAPICallError as error:
        logger.exception("Student push device removal failed")
        raise HTTPException(status_code=503, detail="This device could not be removed") from error
    return Response(status_code=204)


def require_notification_scheduler(request: Request) -> None:
    configured_secret = os.getenv("ATTENDO_NOTIFICATION_SCHEDULER_SECRET", "")
    supplied_secret = request.headers.get("X-Attendo-Scheduler-Secret", "")
    if not configured_secret:
        raise HTTPException(status_code=503, detail="Notification scheduler is not configured")
    if not hmac.compare_digest(supplied_secret, configured_secret):
        raise HTTPException(status_code=401, detail="Scheduler authentication failed")


@app.post("/internal/notifications/run-scheduler")
def run_notification_scheduler(
    _authorized: None = Depends(require_notification_scheduler),
) -> dict[str, int]:
    now = datetime.now(timezone.utc)
    try:
        processed = push_notifications.process_pending_notification_events(
            db,
            now=now,
        )
        return {"eventsDelivered": processed}
    except GoogleAPICallError as error:
        logger.exception("Student notification scheduler run failed")
        raise HTTPException(status_code=503, detail="Notification delivery is temporarily unavailable") from error


@app.post("/student/profile/email-sync")
def synchronize_student_email(
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, str]:
    uid = student.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="A student profile is required")

    try:
        auth_user = auth.get_user(uid, app=firebase_app)
    except auth.UserNotFoundError as error:
        raise HTTPException(status_code=401, detail="Firebase account not found") from error
    except FirebaseError as error:
        logger.exception("Student email synchronization identity lookup failed")
        raise HTTPException(
            status_code=503,
            detail="Firebase Authentication is unavailable",
        ) from error

    email = auth_user.email
    if not auth_user.email_verified or not isinstance(email, str) or not email.strip():
        raise HTTPException(
            status_code=403,
            detail="A verified email address is required before synchronization",
        )

    try:
        db.collection("users").document(uid).update({"email": email})
    except GoogleAPICallError as error:
        logger.exception("Student email synchronization Firestore update failed")
        raise HTTPException(
            status_code=503,
            detail="The student profile service is unavailable",
        ) from error

    return {"email": email}


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/firebase-check")
def firebase_check() -> dict[str, str]:
    try:
        db.collection("_health").limit(1).get()
    except GoogleAPICallError as error:
        logger.exception("Firestore health check failed")
        raise HTTPException(
            status_code=503,
            detail="Service temporarily unavailable",
        ) from error

    return {"status": "ok"}


def _account_deletion_job(uid: str):
    job_id = hashlib.sha256(uid.encode("utf-8")).hexdigest()
    return db.collection("_accountDeletionJobs").document(job_id)


def _student_enrollment_references(uid: str):
    references = []
    class_snapshots = db.collection("classes").stream()
    for class_snapshot in class_snapshots:
        enrollments = class_snapshot.reference.collection("enrollments")
        for enrollment in enrollments.stream():
            data = enrollment.to_dict() or {}
            if data.get("studentId") == uid or enrollment.id == uid:
                references.append(enrollment.reference)
    return references


def _student_attendance_record_refs(uid: str):
    record_refs = {}
    for record in db.collection_group("records").where("studentId", "==", uid).stream():
        record_refs[record.reference.path] = record.reference

    # Older records used the Firebase UID as the document ID without a studentId field.
    for class_snapshot in db.collection("classes").stream():
        for session in class_snapshot.reference.collection("attendanceSessions").stream():
            for record in session.reference.collection("records").stream():
                if record.id == uid:
                    record_refs[record.reference.path] = record.reference
    return list(record_refs.values())


def _record_task_id(record_ref) -> str:
    path = record_ref.path
    path_parts = path.split("/") if isinstance(path, str) else list(path)
    return hashlib.sha256("/".join(path_parts).encode("utf-8")).hexdigest()


def _is_string_path(value: object) -> TypeGuard[list[str]]:
    return isinstance(value, list) and all(isinstance(part, str) for part in value)


def _record_ref_from_path(path: list[str]):
    if len(path) != 6 or path[0] != "classes" or path[2] != "attendanceSessions" or path[4] != "records":
        raise HTTPException(status_code=500, detail="An account deletion task is invalid")
    return (
        db.collection(path[0]).document(path[1])
        .collection(path[2]).document(path[3])
        .collection(path[4]).document(path[5])
    )


def _migrate_student_attendance_record(
    task_ref,
    task_data: dict[str, object],
    uid: str,
    student_name: str,
    student_number: str,
) -> None:
    source_path = task_data.get("sourcePath")
    if not _is_string_path(source_path):
        raise HTTPException(status_code=500, detail="An account deletion task is invalid")
    source_ref = _record_ref_from_path(source_path)
    destination_ref = source_ref.parent.document(task_data["destinationId"])
    if task_data.get("phase") == "record_replaced":
        db.recursive_delete(source_ref)
        _mark_record_task_complete(task_ref)
        return

    source_snapshot = source_ref.get()
    destination_snapshot = destination_ref.get()
    if not source_snapshot.exists:
        if not destination_snapshot.exists:
            raise HTTPException(status_code=500, detail="An attendance record could not be recovered")
        db.recursive_delete(source_ref)
        _mark_record_task_complete(task_ref)
        return

    record_data = source_snapshot.to_dict() or {}
    record_student_id = record_data.get("studentId")
    if not (
        record_student_id == uid
        or (record_student_id is None and source_ref.id == uid)
    ) or record_data.get("status") not in {"Present", "Absent"}:
        raise HTTPException(status_code=500, detail="An attendance record could not be verified")
    if destination_snapshot.exists:
        raise HTTPException(status_code=500, detail="An attendance record migration conflicts")

    history = list(source_ref.collection("correctionHistory").stream())
    for history_snapshot in history:
        old_history_ref = history_snapshot.reference
        new_history_ref = destination_ref.collection("correctionHistory").document(history_snapshot.id)

        def copy_history(transaction) -> None:
            old_history = old_history_ref.get(transaction=transaction)
            new_history = new_history_ref.get(transaction=transaction)
            if not old_history.exists or new_history.exists:
                return
            history_data = old_history.to_dict() or {}
            for key in ("studentId", "studentUid", "uid", "email"):
                history_data.pop(key, None)
            transaction.create(new_history_ref, history_data)

        _run_firestore_transaction(copy_history)

    preserved_record = {
        key: value for key, value in record_data.items()
        if key not in {"studentId", "studentUid", "uid", "email"}
    }
    preserved_record["studentName"] = student_name
    preserved_record["studentNumber"] = student_number

    def replace_record(transaction) -> None:
        source = source_ref.get(transaction=transaction)
        destination = destination_ref.get(transaction=transaction)
        task = task_ref.get(transaction=transaction)
        if destination.exists:
            raise HTTPException(status_code=500, detail="An attendance record migration conflicts")
        if not source.exists:
            raise HTTPException(status_code=500, detail="An attendance record could not be recovered")
        transaction.create(destination_ref, preserved_record)
        transaction.delete(source_ref)
        transaction.update(task_ref, {"phase": "record_replaced"})

    _run_firestore_transaction(replace_record)
    db.recursive_delete(source_ref)
    _mark_record_task_complete(task_ref)


def _mark_record_task_complete(task_ref) -> None:
    def mark(transaction) -> None:
        task = task_ref.get(transaction=transaction)
        if task.exists:
            transaction.update(task_ref, {
                "complete": True,
                "phase": "complete",
                "sourcePath": [],
                "destinationId": "",
            })

    _run_firestore_transaction(mark)


_ACCOUNT_DELETION_LOCK_DURATION = timedelta(minutes=10)


def _renew_account_deletion_lock(job_ref, lock_token: str) -> None:
    now = datetime.now(timezone.utc)

    def renew(transaction) -> None:
        job = job_ref.get(transaction=transaction)
        if not job.exists or (job.to_dict() or {}).get("lockToken") != lock_token:
            raise HTTPException(status_code=409, detail="Account deletion is being handled by another request")
        transaction.update(job_ref, {
            "lockExpiresAt": now + _ACCOUNT_DELETION_LOCK_DURATION,
            "lockUpdatedAt": now,
        })

    _run_firestore_transaction(renew)


def _claim_account_deletion_lock(uid: str, role: str, profile_ref, job_ref):
    now = datetime.now(timezone.utc)
    lock_token = secrets.token_urlsafe(24)

    def claim(transaction) -> tuple[str, str] | None:
        profile = profile_ref.get(transaction=transaction)
        job = job_ref.get(transaction=transaction)
        profile_data = profile.to_dict() if profile.exists else None
        if not profile_data or profile_data.get("role") != role:
            raise HTTPException(status_code=403, detail="A valid Attendo account profile is required")
        job_data = job.to_dict() if job.exists else {}
        if job.exists and job_data.get("accountUid") not in {None, uid}:
            raise HTTPException(status_code=409, detail="Account deletion cannot be resumed")
        lock_expiry = job_data.get("lockExpiresAt")
        if (
            isinstance(job_data.get("lockToken"), str)
            and isinstance(lock_expiry, datetime)
            and lock_expiry > now
        ):
            raise HTTPException(status_code=409, detail="Account deletion is already in progress. Try again shortly.")

        identity = None
        if role == "student":
            if profile_data.get("deletionStatus") != "pending":
                full_name = profile_data.get("fullName", "")
                student_number = profile_data.get("studentNumber", "")
                if not isinstance(full_name, str) or not isinstance(student_number, str):
                    raise HTTPException(status_code=409, detail="Student profile information must be corrected before account deletion")
                identity = (full_name, student_number)

            for enrollment_ref in _student_enrollment_references(uid):
                enrollment = enrollment_ref.get(transaction=transaction)
                if not enrollment.exists:
                    continue
                class_ref = enrollment_ref.parent.parent
                if class_ref is None:
                    continue
                session_query = class_ref.collection("attendanceSessions").order_by("__name__")
                sessions = transaction.get(session_query)
                if any(
                    not (
                        (session.to_dict() or {}).get("status") == "ended"
                        and (session.to_dict() or {}).get("finalizationStatus") == "complete"
                    )
                    for session in sessions
                ):
                    raise HTTPException(status_code=409, detail="Wait until active attendance sessions have finished before deleting your account")

        updates = {
            "role": role,
            "accountUid": uid,
            "lockToken": lock_token,
            "lockExpiresAt": now + _ACCOUNT_DELETION_LOCK_DURATION,
            "lockUpdatedAt": now,
        }
        if identity is not None:
            updates.update({"studentName": identity[0], "studentNumber": identity[1]})
        if not job.exists:
            updates["phase"] = "firestore_cleanup"
            transaction.create(job_ref, updates)
        else:
            transaction.update(job_ref, updates)
        transaction.update(profile_ref, {"deletionStatus": "pending"})
        return identity

    return lock_token, _run_firestore_transaction(claim)


def _delete_instructor_owned_classes(uid: str, job_ref, lock_token: str) -> None:
    """Delete each owned class and its private class data; retries process remaining classes."""
    for class_snapshot in db.collection("classes").where("instructorId", "==", uid).stream():
        _renew_account_deletion_lock(job_ref, lock_token)
        class_ref = class_snapshot.reference
        session_snapshots = list(class_ref.collection("attendanceSessions").stream())
        token_hashes = {
            session_data["qrTokenHash"]
            for session_data in (snapshot.to_dict() or {} for snapshot in session_snapshots)
            if _is_attendance_token_hash(session_data.get("qrTokenHash"))
        }
        for token_hash in token_hashes:
            db.collection("attendanceTokenLookup").document(token_hash).delete()
        db.recursive_delete(class_ref)


def _release_account_deletion_lock(job_ref, lock_token: str) -> None:
    def release(transaction) -> None:
        job = job_ref.get(transaction=transaction)
        if job.exists and (job.to_dict() or {}).get("lockToken") == lock_token:
            transaction.update(job_ref, {"lockToken": None, "lockExpiresAt": None})

    _run_firestore_transaction(release)


def _mark_auth_deletion_authorized(job_ref, lock_token: str, auth_time: float) -> None:
    now = datetime.now(timezone.utc)

    def mark(transaction) -> None:
        job = job_ref.get(transaction=transaction)
        if not job.exists or (job.to_dict() or {}).get("lockToken") != lock_token:
            raise HTTPException(status_code=409, detail="Account deletion is being handled by another request")
        transaction.update(job_ref, {
            "phase": "authentication_deletion",
            "authorizedAuthTime": auth_time,
            "authorizationCheckedAt": now,
            "lockExpiresAt": now + _ACCOUNT_DELETION_LOCK_DURATION,
            "lockUpdatedAt": now,
        })

    _run_firestore_transaction(mark)


def _claim_post_auth_cleanup(
    uid: str,
    role: str,
    job_ref,
    profile_ref,
    lock_token: str,
    authorized_auth_time: float | None = None,
) -> bool:
    now = datetime.now(timezone.utc)

    def claim(transaction) -> bool:
        job = job_ref.get(transaction=transaction)
        job_data = job.to_dict() if job.exists else None
        if (
            not job_data
            or job_data.get("phase") != "authentication_deletion"
            or job_data.get("accountUid") != uid
            or job_data.get("role") != role
            or (
                authorized_auth_time is not None
                and job_data.get("authorizedAuthTime") != authorized_auth_time
            )
        ):
            return False
        lock_expiry = job_data.get("lockExpiresAt")
        if (
            isinstance(job_data.get("lockToken"), str)
            and isinstance(lock_expiry, datetime)
            and lock_expiry > now
        ):
            return False
        profile = profile_ref.get(transaction=transaction)
        if profile.exists:
            profile_data = profile.to_dict() or {}
            if (
                profile_data.get("role") != role
                or profile_data.get("deletionStatus") != "pending"
            ):
                return False
        transaction.update(job_ref, {
            "lockToken": lock_token,
            "lockExpiresAt": now + _ACCOUNT_DELETION_LOCK_DURATION,
            "lockUpdatedAt": now,
        })
        return True

    return _run_firestore_transaction(claim)


def _finish_post_auth_cleanup(job_ref, profile_ref) -> None:
    profile_snapshot = profile_ref.get()
    if profile_snapshot.exists:
        profile_data = profile_snapshot.to_dict() or {}
        if profile_data.get("deletionStatus") != "pending":
            raise HTTPException(status_code=409, detail="Account deletion cleanup could not be verified")
        profile_ref.delete()
    _delete_account_deletion_journal(job_ref)


def _delete_account_deletion_journal(job_ref) -> None:
    # Remove children first so a failure leaves a visible parent journal to retry.
    for task_snapshot in job_ref.collection("records").stream():
        db.recursive_delete(task_snapshot.reference)
    job_ref.delete()


def reconcile_completed_account_deletions() -> dict[str, int]:
    """Clean only journals whose Auth account is already absent and phase is final."""
    counts = {"reconciled": 0, "skipped": 0, "failed": 0}
    for job_snapshot in db.collection("_accountDeletionJobs").stream():
        job_data = job_snapshot.to_dict() or {}
        uid = job_data.get("accountUid")
        role = job_data.get("role")
        if (
            job_data.get("phase") != "authentication_deletion"
            or not isinstance(uid, str)
            or role not in {"student", "instructor"}
        ):
            counts["skipped"] += 1
            continue
        job_ref = job_snapshot.reference
        profile_ref = db.collection("users").document(uid)
        try:
            auth.get_user(uid, app=firebase_app)
        except auth.UserNotFoundError:
            lock_token = secrets.token_urlsafe(24)
            try:
                if not _claim_post_auth_cleanup(
                    uid,
                    role,
                    job_ref,
                    profile_ref,
                    lock_token,
                ):
                    counts["skipped"] += 1
                    continue
                try:
                    _finish_post_auth_cleanup(job_ref, profile_ref)
                    counts["reconciled"] += 1
                finally:
                    _release_account_deletion_lock(job_ref, lock_token)
            except (GoogleAPICallError, FirebaseError, HTTPException):
                counts["failed"] += 1
                logger.exception("Account deletion journal reconciliation failed")
            continue
        except FirebaseError:
            counts["failed"] += 1
            logger.exception("Account deletion reconciliation could not verify Firebase Authentication")
            continue
        counts["skipped"] += 1
    logger.info(
        "Account deletion reconciliation finished: reconciled=%s skipped=%s failed=%s",
        counts["reconciled"],
        counts["skipped"],
        counts["failed"],
    )
    return counts


def _prepare_student_record_tasks(job_ref, uid: str, lock_token: str) -> None:
    for record_ref in _student_attendance_record_refs(uid):
        task_ref = job_ref.collection("records").document(_record_task_id(record_ref))
        source_path = (
            record_ref.path.split("/")
            if isinstance(record_ref.path, str)
            else list(record_ref.path)
        )

        def create_task(transaction) -> None:
            job = job_ref.get(transaction=transaction)
            if not job.exists or (job.to_dict() or {}).get("lockToken") != lock_token:
                raise HTTPException(status_code=409, detail="Account deletion is being handled by another request")
            existing_task = task_ref.get(transaction=transaction)
            if existing_task.exists:
                return
            transaction.create(task_ref, {
                "sourcePath": source_path,
                "destinationId": secrets.token_urlsafe(18),
                "complete": False,
            })

        _run_firestore_transaction(create_task)


def _resume_student_record_tasks(
    job_ref,
    uid: str,
    name: str,
    number: str,
    lock_token: str,
) -> None:
    for task_snapshot in job_ref.collection("records").stream():
        _renew_account_deletion_lock(job_ref, lock_token)
        task_data = task_snapshot.to_dict() or {}
        if task_data.get("complete") is True:
            continue
        _migrate_student_attendance_record(
            task_snapshot.reference,
            task_data,
            uid,
            name,
            number,
        )


def _is_completed_account_deletion_retry(
    credentials: HTTPAuthorizationCredentials | None,
) -> bool:
    if credentials is None:
        return False
    try:
        claims = auth.verify_id_token(credentials.credentials, app=firebase_app)
    except (auth.InvalidIdTokenError, auth.RevokedIdTokenError, ValueError):
        return False
    except auth.CertificateFetchError as error:
        logger.exception("Firebase Authentication recovery check is unavailable")
        raise HTTPException(status_code=503, detail="Account deletion status is temporarily unavailable") from error

    uid = claims.get("uid")
    auth_time = claims.get("auth_time")
    if not isinstance(uid, str) or not isinstance(auth_time, (int, float)):
        return False
    try:
        auth.get_user(uid, app=firebase_app)
    except auth.UserNotFoundError:
        job_ref = _account_deletion_job(uid)
        lock_token = secrets.token_urlsafe(24)
        try:
            profile_ref = db.collection("users").document(uid)
            job_snapshot = job_ref.get()
            job_data = job_snapshot.to_dict() if job_snapshot.exists else None
            role = (job_data or {}).get("role")
            if role not in {"student", "instructor"} or not _claim_post_auth_cleanup(
                uid,
                role,
                job_ref,
                profile_ref,
                lock_token,
                float(auth_time),
            ):
                return False
            # Journal deletion is required for completion; leave it recoverable on failure.
            _finish_post_auth_cleanup(job_ref, profile_ref)
            return True
        except GoogleAPICallError as error:
            logger.exception("Account deletion recovery lookup failed")
            raise HTTPException(status_code=503, detail="Account deletion status is temporarily unavailable") from error
        except HTTPException:
            raise
        finally:
            try:
                _release_account_deletion_lock(job_ref, lock_token)
            except GoogleAPICallError:
                logger.exception("Account deletion recovery lock cleanup is pending")
    except FirebaseError as error:
        logger.exception("Firebase account deletion recovery check failed")
        raise HTTPException(status_code=503, detail="Account deletion status is temporarily unavailable") from error
    return False


@app.delete("/account", status_code=204, response_class=Response)
def delete_account(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> Response:
    try:
        uid, user, decoded_token = _verified_firebase_identity(credentials)
    except HTTPException as authentication_error:
        if authentication_error.status_code == 401 and _is_completed_account_deletion_retry(credentials):
            return Response(status_code=204)
        raise
    auth_time = decoded_token.get("auth_time")
    now = datetime.now(timezone.utc).timestamp()
    if (
        not isinstance(auth_time, (int, float))
        or auth_time > now + 60
        or now - auth_time > 300
    ):
        raise HTTPException(status_code=403, detail="Recent authentication is required. Sign in again to delete your account.")

    profile_ref = db.collection("users").document(uid)
    job_ref = _account_deletion_job(uid)
    try:
        profile_snapshot = profile_ref.get()
        profile = profile_snapshot.to_dict() if profile_snapshot.exists else None
    except GoogleAPICallError as error:
        logger.exception("Account deletion state lookup failed")
        raise HTTPException(status_code=503, detail="Account deletion is temporarily unavailable. Try again.") from error
    role = profile.get("role") if profile else None
    if role not in {"student", "instructor"}:
        raise HTTPException(status_code=403, detail="A valid Attendo account profile is required")

    lock_token = ""
    try:
        lock_token, student_identity = _claim_account_deletion_lock(
            uid,
            role,
            profile_ref,
            job_ref,
        )
        if role == "student":
            if student_identity is None:
                pending_tasks = [
                    task for task in job_ref.collection("records").stream()
                    if (task.to_dict() or {}).get("complete") is not True
                ]
                current_job = job_ref.get()
                current_job_data = current_job.to_dict() if current_job.exists else None
                saved_name = (current_job_data or {}).get("studentName")
                saved_number = (current_job_data or {}).get("studentNumber")
                if isinstance(saved_name, str) and isinstance(saved_number, str):
                    student_name, student_number = saved_name, saved_number
                elif not pending_tasks and saved_name is None and saved_number is None:
                    # The snapshot is cleared only after every attendance task is complete.
                    student_name = ""
                    student_number = ""
                else:
                    raise HTTPException(status_code=409, detail="Account deletion cannot be safely resumed")
            else:
                student_name, student_number = student_identity
            for enrollment_ref in _student_enrollment_references(uid):
                _renew_account_deletion_lock(job_ref, lock_token)
                enrollment_ref.delete()
            _prepare_student_record_tasks(job_ref, uid, lock_token)
            _resume_student_record_tasks(
                job_ref,
                uid,
                student_name,
                student_number,
                lock_token,
            )
            # The saved identity is needed only until every record migration finishes.
            _renew_account_deletion_lock(job_ref, lock_token)
            job_ref.update({"studentName": None, "studentNumber": None})

        if profile_ref.get().exists:
            profile_ref.set({"role": role, "deletionStatus": "pending"})
        if role == "instructor":
            _delete_instructor_owned_classes(uid, job_ref, lock_token)
        _mark_auth_deletion_authorized(
            job_ref,
            lock_token,
            float(auth_time),
        )
        if role == "student":
            db.recursive_delete(
                profile_ref.collection(push_notifications.DEVICE_COLLECTION)
            )
            profile_ref.collection("pushNotificationSettings").document(
                "preferences"
            ).delete()
        auth.delete_user(uid, app=firebase_app)
        if profile_ref.get().exists:
            profile_ref.delete()
        _delete_account_deletion_journal(job_ref)
    except HTTPException:
        raise
    except (GoogleAPICallError, FirebaseError) as error:
        logger.exception("Account deletion did not complete for authenticated account")
        raise HTTPException(status_code=503, detail="Account deletion could not be completed. You can safely try again.") from error
    finally:
        if lock_token:
            try:
                _release_account_deletion_lock(job_ref, lock_token)
            except GoogleAPICallError:
                logger.exception("Account deletion lock cleanup is pending")

    return Response(status_code=204)


@app.get("/auth/me")
def current_user(
    instructor: dict[str, str] = Depends(require_instructor),
) -> dict[str, str]:
    return instructor


@app.get("/instructor/classes")
def list_instructor_classes(
    instructor: dict[str, str] = Depends(require_instructor),
) -> list[dict[str, object]]:
    try:
        snapshots = (
            db.collection("classes")
            .where("instructorId", "==", instructor["uid"])
            .stream()
        )
        return [
            {
                **_class_data_without_legacy_coordinates(snapshot.to_dict() or {}),
                "id": snapshot.id,
            }
            for snapshot in snapshots
        ]
    except GoogleAPICallError as error:
        logger.exception("Instructor classes lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor class service is unavailable",
        ) from error


@app.post("/instructor/classes", status_code=201)
def create_instructor_class(
    class_fields: ClassFields,
    instructor: dict[str, str] = Depends(require_instructor),
) -> dict[str, object]:
    class_data = class_fields.model_dump()
    configured_timezone = class_data.get("scheduleTimezone") or DEFAULT_SCHEDULE_TIMEZONE
    try:
        ZoneInfo(configured_timezone)
    except (ZoneInfoNotFoundError, ValueError) as error:
        raise HTTPException(
            status_code=503,
            detail="The class schedule timezone is not configured on the server",
        ) from error
    class_data["scheduleTimezone"] = configured_timezone
    class_data["instructorId"] = instructor["uid"]
    class_ref = db.collection("classes").document()

    @transactional
    def create_class(transaction) -> None:
        _require_account_not_deleting(transaction, instructor["uid"], "instructor")
        if _class_code_is_in_use(transaction, class_data["code"]):
            raise HTTPException(status_code=409, detail="Class code is already in use")
        transaction.create(class_ref, class_data)

    try:
        create_class(db.transaction())
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor class creation failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor class service is unavailable",
        ) from error

    return {**class_data, "id": class_ref.id}


@app.patch("/instructor/classes/{class_id}")
def update_instructor_class(
    class_fields: ClassPatch,
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> dict[str, object]:
    class_ref = db.collection("classes").document(class_id)
    changes = class_fields.model_dump(exclude_unset=True)

    @transactional
    def update_owned_class(transaction) -> dict[str, object]:
        snapshot = class_ref.get(transaction=transaction)
        if not snapshot.exists:
            raise HTTPException(status_code=404, detail="Class not found")

        existing_class = snapshot.to_dict() or {}
        if existing_class.get("instructorId") != instructor["uid"]:
            raise HTTPException(status_code=404, detail="Class not found")

        if "code" in changes and changes["code"] != existing_class.get("code"):
            if _class_code_is_in_use(
                transaction,
                changes["code"],
                except_class_id=class_ref.id,
            ):
                raise HTTPException(status_code=409, detail="Class code is already in use")

        transaction.update(class_ref, changes)
        return {
            **_class_data_without_legacy_coordinates(
                {**existing_class, **changes}
            ),
            "id": class_ref.id,
        }

    try:
        return update_owned_class(db.transaction())
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor class update failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor class service is unavailable",
        ) from error


@app.delete(
    "/instructor/classes/{class_id}",
    status_code=204,
    response_class=Response,
)
def delete_instructor_class(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> Response:
    class_ref = db.collection("classes").document(class_id)

    def validate_deletion(transaction) -> None:
        snapshot = class_ref.get(transaction=transaction)
        existing_class = _require_owned_class(snapshot, instructor["uid"])
        if existing_class.get("archived") is not True:
            raise HTTPException(
                status_code=409,
                detail="Only archived classes can be permanently deleted",
            )
        if _class_has_attendance_in_progress(
            class_ref,
            existing_class,
            transaction,
        ):
            raise HTTPException(
                status_code=409,
                detail="A class with attendance in progress cannot be deleted",
            )

    try:
        _run_firestore_transaction(validate_deletion)
        session_snapshots = list(
            class_ref.collection("attendanceSessions").stream()
        )
        token_hashes = {
            session_data["qrTokenHash"]
            for session_data in (snapshot.to_dict() or {} for snapshot in session_snapshots)
            if _is_attendance_token_hash(session_data.get("qrTokenHash"))
        }
        for token_hash in token_hashes:
            db.collection("attendanceTokenLookup").document(token_hash).delete()
        db.recursive_delete(class_ref)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor class deletion failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor class service is unavailable",
        ) from error

    return Response(status_code=204)


@app.get("/instructor/classes/{class_id}/invitation")
def get_class_invitation(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> dict[str, object]:
    class_ref = db.collection("classes").document(class_id)
    try:
        class_snapshot = class_ref.get()
    except GoogleAPICallError as error:
        logger.exception("Instructor invitation lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor invitation service is unavailable",
        ) from error

    class_data = class_snapshot.to_dict() if class_snapshot.exists else None
    if not class_data or class_data.get("instructorId") != instructor["uid"]:
        raise HTTPException(status_code=404, detail="Class not found")

    return {
        "classId": class_ref.id,
        "code": class_data.get("code"),
        "invitationUrl": _invitation_url(str(class_data["code"])),
        "archived": bool(class_data.get("archived", False)),
    }


@app.post("/instructor/classes/{class_id}/invitation/rotate")
def rotate_class_invitation(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> dict[str, object]:
    class_ref = db.collection("classes").document(class_id)

    @transactional
    def rotate_code(transaction) -> dict[str, object]:
        class_snapshot = class_ref.get(transaction=transaction)
        if not class_snapshot.exists:
            raise HTTPException(status_code=404, detail="Class not found")

        class_data = class_snapshot.to_dict() or {}
        if class_data.get("instructorId") != instructor["uid"]:
            raise HTTPException(status_code=404, detail="Class not found")

        for _ in range(5):
            code = _new_invitation_code()
            if not _class_code_is_in_use(
                transaction,
                code,
                except_class_id=class_ref.id,
            ):
                transaction.update(class_ref, {"code": code})
                return {
                    "classId": class_ref.id,
                    "code": code,
                    "invitationUrl": _invitation_url(code),
                    "archived": bool(class_data.get("archived", False)),
                }

        raise HTTPException(
            status_code=503,
            detail="Unable to generate a unique class invitation code",
        )

    try:
        return rotate_code(db.transaction())
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor invitation rotation failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor invitation service is unavailable",
        ) from error


@app.get("/instructor/classes/{class_id}/enrollments")
def list_class_enrollments(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> list[dict[str, object]]:
    class_ref = db.collection("classes").document(class_id)
    try:
        class_snapshot = class_ref.get()
        class_data = class_snapshot.to_dict() if class_snapshot.exists else None
        if not class_data or class_data.get("instructorId") != instructor["uid"]:
            raise HTTPException(status_code=404, detail="Class not found")

        enrollments = class_ref.collection("enrollments").stream()
        results = []
        for snapshot in enrollments:
            enrollment_data = snapshot.to_dict() or {}
            student_id = enrollment_data.get("studentId")
            if not isinstance(student_id, str) or not student_id:
                student_id = snapshot.id

            student_snapshot = db.collection("users").document(student_id).get()
            student_profile = (
                student_snapshot.to_dict() if student_snapshot.exists else {}
            ) or {}
            full_name = student_profile.get("fullName")
            student_number = student_profile.get("studentNumber")

            results.append({
                **enrollment_data,
                "id": snapshot.id,
                "studentId": student_id,
                "fullName": full_name if isinstance(full_name, str) else "",
                "studentNumber": (
                    student_number if isinstance(student_number, str) else ""
                ),
            })
        return results
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor enrollment lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor enrollment service is unavailable",
        ) from error


@app.post(
    "/instructor/classes/{class_id}/attendance-sessions",
    status_code=201,
    response_model=AttendanceSessionResponse,
)
def start_attendance_session(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> AttendanceSessionResponse:
    class_ref = db.collection("classes").document(class_id)
    session_ref = class_ref.collection("attendanceSessions").document()
    instructor_id = instructor["uid"]

    def create_session(transaction) -> None:
        class_snapshot = class_ref.get(transaction=transaction)
        class_data = _require_owned_class(class_snapshot, instructor_id)
        enrollment_query = class_ref.collection("enrollments")
        for enrollment_snapshot in enrollment_query.stream(
            transaction=transaction
        ):
            enrollment_data = enrollment_snapshot.to_dict() or {}
            student_id = enrollment_data.get("studentId")
            if not isinstance(student_id, str) or not student_id:
                student_id = enrollment_snapshot.id
            student_profile = db.collection("users").document(student_id).get(
                transaction=transaction
            )
            if (student_profile.to_dict() or {}).get("deletionStatus") == "pending":
                raise HTTPException(
                    status_code=409,
                    detail="An enrolled student account is being deleted",
                )
        if class_data.get("archived"):
            raise HTTPException(
                status_code=409,
                detail="Archived classes cannot start attendance sessions",
            )
        if _class_has_attendance_in_progress(
            class_ref,
            class_data,
            transaction,
        ):
            raise HTTPException(
                status_code=409,
                detail="An attendance session is active or being finalized",
            )

        transaction.create(
            session_ref,
            {
                "classId": class_id,
                "instructorId": instructor_id,
                "status": "active",
                "startedAt": SERVER_TIMESTAMP,
                "endedAt": None,
                "finalizationStatus": "not_started",
                "finalizedAt": None,
            },
        )
        outbox_ref = db.collection(push_notifications.OUTBOX_COLLECTION).document(
            f"qr-session-{session_ref.id}"
        )
        transaction.create(outbox_ref, {
            "eventId": outbox_ref.id,
            "eventType": push_notifications.SESSION_STARTED_TYPE,
            "classId": class_id,
            "className": str(class_data.get("name") or "Your class"),
            "sessionId": session_ref.id,
            "createdAt": SERVER_TIMESTAMP,
            "nextAttemptAt": SERVER_TIMESTAMP,
            "status": "pending",
        })
        transaction.update(
            class_ref,
            {"activeAttendanceSessionId": session_ref.id},
        )

    try:
        _run_firestore_transaction(create_session)
        session_snapshot = session_ref.get()
        if not session_snapshot.exists:
            raise HTTPException(
                status_code=503,
                detail="The attendance session could not be loaded",
            )
        try:
            outbox_snapshot = db.collection(push_notifications.OUTBOX_COLLECTION) \
                .document(f"qr-session-{session_ref.id}").get()
            if outbox_snapshot.exists:
                push_notifications.process_notification_event(
                    db,
                    outbox_snapshot,
                    now=datetime.now(timezone.utc),
                )
        except Exception:
            # The outbox is durable and the scheduler retries delivery.
            logger.exception("QR session notification delivery deferred session=%s", session_ref.id)
        return _attendance_session_response(
            session_ref.id,
            session_snapshot.to_dict() or {},
        )
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance session creation failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance session service is unavailable",
        ) from error


@app.get(
    "/instructor/classes/{class_id}/attendance-sessions",
    response_model=list[AttendanceSessionResponse],
)
def list_attendance_sessions(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> list[AttendanceSessionResponse]:
    class_ref = db.collection("classes").document(class_id)
    instructor_id = instructor["uid"]
    try:
        class_snapshot = class_ref.get()
        class_data = _require_owned_class(class_snapshot, instructor_id)
        session_snapshots = (
            class_ref.collection("attendanceSessions").stream()
        )
        return [
            _attendance_session_response(snapshot.id, snapshot.to_dict() or {})
            for snapshot in session_snapshots
        ]
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance session list lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance session service is unavailable",
        ) from error


@app.delete(
    "/instructor/classes/{class_id}/attendance-sessions/{session_id}",
    status_code=204,
    response_class=Response,
)
def delete_attendance_session(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    session_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> Response:
    class_ref = db.collection("classes").document(class_id)
    session_ref = class_ref.collection("attendanceSessions").document(session_id)
    instructor_id = instructor["uid"]

    def validate_deletion(transaction) -> dict[str, object]:
        class_snapshot = class_ref.get(transaction=transaction)
        class_data = _require_owned_class(class_snapshot, instructor_id)
        session_snapshot = session_ref.get(transaction=transaction)
        session_data = _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        if (
            session_data.get("status") != "ended"
            or session_data.get("finalizationStatus") != "complete"
        ):
            raise HTTPException(
                status_code=409,
                detail="Only finalized attendance sessions can be deleted",
            )
        if class_data.get("activeAttendanceSessionId") == session_id:
            transaction.update(class_ref, {"activeAttendanceSessionId": None})
        return session_data

    try:
        session_data = _run_firestore_transaction(validate_deletion)
        token_hash = session_data.get("qrTokenHash")
        if _is_attendance_token_hash(token_hash):
            db.collection("attendanceTokenLookup").document(token_hash).delete()
        db.recursive_delete(session_ref)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance session deletion failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance session service is unavailable",
        ) from error

    return Response(status_code=204)


@app.get(
    "/instructor/classes/{class_id}/attendance-sessions/active",
    response_model=AttendanceSessionResponse | None,
)
def get_active_attendance_session(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> AttendanceSessionResponse | None:
    class_ref = db.collection("classes").document(class_id)
    instructor_id = instructor["uid"]
    try:
        class_snapshot = class_ref.get()
        class_data = _require_owned_class(class_snapshot, instructor_id)
        session_id = class_data.get("activeAttendanceSessionId")
        if not isinstance(session_id, str) or not session_id:
            return None

        session_snapshot = (
            class_ref.collection("attendanceSessions").document(session_id).get()
        )
        if not session_snapshot.exists:
            return None
        session_data = session_snapshot.to_dict() or {}
        if (
            session_data.get("status") != "active"
            or session_data.get("classId") != class_id
            or session_data.get("instructorId") != instructor_id
        ):
            return None
        return _attendance_session_response(session_id, session_data)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Active attendance session lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance session service is unavailable",
        ) from error


@app.post(
    "/instructor/classes/{class_id}/attendance-sessions/{session_id}/qr-token",
    response_model=AttendanceQRTokenResponse,
)
def issue_attendance_qr_token(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    session_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> AttendanceQRTokenResponse:
    class_ref = db.collection("classes").document(class_id)
    session_ref = class_ref.collection("attendanceSessions").document(session_id)
    instructor_id = instructor["uid"]

    def issue_token(transaction) -> AttendanceQRTokenResponse:
        class_snapshot = class_ref.get(transaction=transaction)
        class_data = _require_owned_class(class_snapshot, instructor_id)
        if class_data.get("archived"):
            raise HTTPException(
                status_code=409,
                detail="Archived classes cannot issue attendance QR tokens",
            )
        session_snapshot = session_ref.get(transaction=transaction)
        session_data = _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        if (
            session_data.get("status") != "active"
            or session_data.get("finalizationStatus") != "not_started"
            or class_data.get("activeAttendanceSessionId") != session_id
        ):
            raise HTTPException(
                status_code=409,
                detail="QR tokens are available only for active attendance sessions",
            )

        token = secrets.token_urlsafe(32)
        token_hash = hashlib.sha256(token.encode("ascii")).hexdigest()
        expires_at = datetime.now(timezone.utc) + timedelta(
            seconds=_attendance_qr_token_ttl_seconds()
        )
        previous_token_hash = session_data.get("qrTokenHash")
        if _is_attendance_token_hash(previous_token_hash):
            transaction.delete(
                db.collection("attendanceTokenLookup")
                .document(previous_token_hash)
            )
        transaction.create(
            db.collection("attendanceTokenLookup").document(token_hash),
            {
                "tokenHash": token_hash,
                "classId": class_id,
                "sessionId": session_id,
                "expiresAt": expires_at,
            },
        )
        transaction.update(
            session_ref,
            {
                "qrTokenHash": token_hash,
                "qrTokenIssuedAt": SERVER_TIMESTAMP,
                "qrTokenExpiresAt": expires_at,
            },
        )
        return AttendanceQRTokenResponse(
            classId=class_id,
            sessionId=session_id,
            token=token,
            expiresAt=expires_at,
        )

    try:
        return _run_firestore_transaction(issue_token)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance QR token generation failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance QR token service is unavailable",
        ) from error


@app.post(
    "/instructor/classes/{class_id}/attendance-sessions/{session_id}/end",
    response_model=EndAttendanceSessionResponse,
)
def end_attendance_session(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    session_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> EndAttendanceSessionResponse:
    class_ref = db.collection("classes").document(class_id)
    session_ref = class_ref.collection("attendanceSessions").document(session_id)
    instructor_id = instructor["uid"]

    def end_session(transaction) -> bool:
        class_snapshot = class_ref.get(transaction=transaction)
        class_data = _require_owned_class(class_snapshot, instructor_id)
        session_snapshot = session_ref.get(transaction=transaction)
        session_data = _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        if session_data.get("status") not in {"active", "ended"}:
            raise HTTPException(
                status_code=409,
                detail="The attendance session cannot be ended",
            )

        session_changes = {}
        if session_data.get("status") == "active":
            session_changes.update({
                "status": "ended",
                "endedAt": SERVER_TIMESTAMP,
                "endedBy": instructor_id,
                "finalizationStatus": "pending",
            })
        elif session_data.get("finalizationStatus") != "complete":
            session_changes["finalizationStatus"] = "pending"

        if session_changes:
            transaction.update(session_ref, session_changes)
            token_hash = session_data.get("qrTokenHash")
            if _is_attendance_token_hash(token_hash):
                transaction.delete(
                    db.collection("attendanceTokenLookup").document(token_hash)
                )
        if (
            class_data.get("activeAttendanceSessionId") in {None, session_id}
            and session_data.get("finalizationStatus") != "complete"
        ):
            transaction.update(
                class_ref,
                {"activeAttendanceSessionId": session_id},
            )

        return session_data.get("finalizationStatus") != "complete"

    def complete_finalization(transaction) -> None:
        class_snapshot = class_ref.get(transaction=transaction)
        class_data = _require_owned_class(class_snapshot, instructor_id)
        session_snapshot = session_ref.get(transaction=transaction)
        session_data = _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        if session_data.get("status") != "ended":
            raise HTTPException(
                status_code=409,
                detail="The attendance session is not ended",
            )
        if session_data.get("finalizationStatus") != "complete":
            transaction.update(
                session_ref,
                {
                    "finalizationStatus": "complete",
                    "finalizedAt": SERVER_TIMESTAMP,
                },
            )
        if class_data.get("activeAttendanceSessionId") == session_id:
            transaction.update(class_ref, {"activeAttendanceSessionId": None})

    try:
        needs_finalization = _run_firestore_transaction(end_session)
        absent_records_created = 0
        if needs_finalization:
            enrollment_snapshots = class_ref.collection("enrollments").stream()
            processed_student_ids = set()
            for enrollment_snapshot in enrollment_snapshots:
                student_id = _attendance_enrollment_student_id(
                    enrollment_snapshot,
                    class_id,
                )
                if student_id is None or student_id in processed_student_ids:
                    continue
                student_profile = (
                    db.collection("users").document(student_id).get()
                )
                profile_data = (
                    student_profile.to_dict()
                    if student_profile.exists
                    else None
                )
                if not profile_data or profile_data.get("role") != "student":
                    logger.warning(
                        "Skipping enrollment without a valid student profile during attendance finalization"
                    )
                    continue

                processed_student_ids.add(student_id)
                record_ref = (
                    session_ref.collection("records").document(student_id)
                )
                student_name = profile_data.get("fullName")
                student_number = profile_data.get("studentNumber")
                if _create_absent_record_if_missing(
                    record_ref,
                    class_id,
                    session_id,
                    student_id,
                    student_name if isinstance(student_name, str) else "",
                    student_number if isinstance(student_number, str) else "",
                ):
                    absent_records_created += 1
            _run_firestore_transaction(complete_finalization)

        session_snapshot = session_ref.get()
        session_data = _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        return EndAttendanceSessionResponse(
            session=_attendance_session_response(session_id, session_data),
            absentRecordsCreated=absent_records_created,
        )
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance session finalization failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance session service is unavailable",
        ) from error


@app.get(
    "/instructor/classes/{class_id}/attendance-sessions/{session_id}/records",
    response_model=list[AttendanceRecordResponse],
    response_model_exclude_none=True,
)
def list_attendance_records(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    session_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> list[AttendanceRecordResponse]:
    class_ref = db.collection("classes").document(class_id)
    instructor_id = instructor["uid"]
    try:
        _require_owned_class(class_ref.get(), instructor_id)
        session_ref = class_ref.collection("attendanceSessions").document(session_id)
        session_snapshot = session_ref.get()
        _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        records = []
        for snapshot in session_ref.collection("records").stream():
            record = _attendance_record_response(snapshot, class_id, session_id)
            if record.studentId and (not record.studentName or not record.studentNumber):
                profile_snapshot = (
                    db.collection("users").document(record.studentId).get()
                )
                profile_data = (
                    profile_snapshot.to_dict()
                    if profile_snapshot.exists
                    else None
                )
                if profile_data and profile_data.get("role") == "student":
                    profile_name = profile_data.get("fullName")
                    profile_number = profile_data.get("studentNumber")
                    record = record.model_copy(update={
                        "studentName": (
                            record.studentName
                            or (profile_name if isinstance(profile_name, str) else None)
                        ),
                        "studentNumber": (
                            record.studentNumber
                            or (
                                profile_number
                                if isinstance(profile_number, str)
                                else None
                            )
                        ),
                    })
            records.append(record)
        return records
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance record lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance record service is unavailable",
        ) from error


@app.patch(
    "/instructor/classes/{class_id}/attendance-sessions/{session_id}/records/{record_id}",
    response_model=AttendanceRecordResponse,
    response_model_exclude_none=True,
)
def correct_attendance_record(
    correction: AttendanceRecordCorrectionRequest,
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    session_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    record_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    instructor: dict[str, str] = Depends(require_instructor),
) -> AttendanceRecordResponse:
    class_ref = db.collection("classes").document(class_id)
    session_ref = class_ref.collection("attendanceSessions").document(session_id)
    record_ref = session_ref.collection("records").document(record_id)
    instructor_id = instructor["uid"]

    def update_record(transaction) -> bool:
        class_snapshot = class_ref.get(transaction=transaction)
        _require_owned_class(class_snapshot, instructor_id)
        session_snapshot = session_ref.get(transaction=transaction)
        session_data = _require_owned_attendance_session(
            session_snapshot,
            class_id,
            instructor_id,
        )
        if (
            session_data.get("status") != "ended"
            or session_data.get("finalizationStatus") != "complete"
        ):
            raise HTTPException(
                status_code=409,
                detail="Only finalized attendance records can be corrected",
            )

        record_snapshot = record_ref.get(transaction=transaction)
        if not record_snapshot.exists:
            raise HTTPException(status_code=404, detail="Attendance record not found")
        record_data = record_snapshot.to_dict() or {}
        current_status = record_data.get("status")
        original_status = record_data.get("originalStatus", current_status)
        if (
            not _attendance_record_identity_is_valid(record_data, record_id)
            or record_data.get("classId") != class_id
            or record_data.get("sessionId") != session_id
            or current_status not in {"Present", "Absent"}
            or original_status not in {"Present", "Absent"}
        ):
            raise HTTPException(
                status_code=500,
                detail="The attendance record contains invalid data",
            )
        if current_status != correction.expectedStatus:
            raise HTTPException(
                status_code=409,
                detail="The attendance record changed. Reload it before correcting.",
            )
        if current_status == correction.status:
            return False

        transaction.update(
            record_ref,
            {
                "status": correction.status,
                "originalStatus": original_status,
                "correctedAt": SERVER_TIMESTAMP,
                "correctedBy": instructor_id,
            },
        )
        history_ref = record_ref.collection("correctionHistory").document()
        transaction.create(
            history_ref,
            {
                "fromStatus": current_status,
                "toStatus": correction.status,
                "correctedAt": SERVER_TIMESTAMP,
                "correctedBy": instructor_id,
            },
        )
        return True

    try:
        _run_firestore_transaction(update_record)
        updated_snapshot = record_ref.get()
        return _attendance_record_response(
            updated_snapshot,
            class_id,
            session_id,
        )
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Attendance record correction failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance record service is unavailable",
        ) from error


@app.post(
    "/student/attendance/check-in",
    status_code=201,
    response_model=AttendanceRecordResponse,
    response_model_exclude_none=True,
)
def check_in_student(
    check_in_request: StudentAttendanceCheckInRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> AttendanceRecordResponse:
    token_hash = hashlib.sha256(
        check_in_request.token.encode("ascii")
    ).hexdigest()
    token_ref = (
        db.collection("attendanceTokenLookup")
        .document(token_hash)
    )
    student_id = student["uid"]
    if not isinstance(student_id, str) or not student_id:
        raise HTTPException(
            status_code=403,
            detail="A student profile is required",
        )

    def create_check_in(transaction) -> tuple[str, str, str]:
        _require_account_not_deleting(transaction, student_id, "student")
        student_profile_snapshot = db.collection("users").document(student_id).get(
            transaction=transaction
        )
        student_profile = (
            student_profile_snapshot.to_dict()
            if student_profile_snapshot.exists
            else None
        )
        if not student_profile or student_profile.get("role") != "student":
            raise HTTPException(status_code=403, detail="A student profile is required")

        token_snapshot = token_ref.get(transaction=transaction)
        if not token_snapshot.exists:
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired attendance token",
            )

        token_data = token_snapshot.to_dict() or {}
        class_id = token_data.get("classId")
        session_id = token_data.get("sessionId")
        if (
            not isinstance(token_data.get("tokenHash"), str)
            or not hmac.compare_digest(token_data["tokenHash"], token_hash)
            or not isinstance(class_id, str)
            or not class_id
            or "/" in class_id
            or not isinstance(session_id, str)
            or not session_id
            or "/" in session_id
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired attendance token",
            )

        if check_in_request.classId != class_id:
            raise HTTPException(
                status_code=409,
                detail="The scanned QR code does not match the selected class",
            )

        class_ref = db.collection("classes").document(class_id)
        session_ref = (
            class_ref.collection("attendanceSessions").document(session_id)
        )
        session_snapshot = session_ref.get(transaction=transaction)
        session_data = (
            session_snapshot.to_dict()
            if session_snapshot.exists
            else None
        )
        class_snapshot = class_ref.get(transaction=transaction)
        class_data = class_snapshot.to_dict() if class_snapshot.exists else None
        if (
            not session_data
            or not class_data
            or session_data.get("classId") != class_id
            or session_data.get("instructorId") != class_data.get("instructorId")
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired attendance token",
            )
        if class_data.get("archived"):
            raise HTTPException(status_code=409, detail="This class is archived")
        if (
            session_data.get("status") != "active"
            or session_data.get("finalizationStatus") != "not_started"
            or class_data.get("activeAttendanceSessionId") != session_id
        ):
            raise HTTPException(
                status_code=409,
                detail="The attendance session is no longer active",
            )

        stored_token_hash = session_data.get("qrTokenHash")
        now = datetime.now(timezone.utc)
        if (
            not isinstance(stored_token_hash, str)
            or not hmac.compare_digest(stored_token_hash, token_hash)
            or not _attendance_token_is_unexpired(
                token_data.get("expiresAt"),
                now,
            )
            or not _attendance_token_is_unexpired(
                session_data.get("qrTokenExpiresAt"),
                now,
            )
        ):
            raise HTTPException(
                status_code=401,
                detail="Invalid or expired attendance token",
            )

        enrollments = class_ref.collection("enrollments")
        enrollment_snapshots = list(
            transaction.get(
                enrollments.where("studentId", "==", student_id)
            )
        )
        direct_enrollment = enrollments.document(student_id).get(
            transaction=transaction
        )
        if direct_enrollment.exists:
            enrollment_snapshots.append(direct_enrollment)
        if not any(
            _attendance_enrollment_student_id(snapshot, class_id) == student_id
            for snapshot in enrollment_snapshots
        ):
            raise HTTPException(
                status_code=403,
                detail="Student is not enrolled in this class",
            )

        record_ref = (
            session_ref.collection("records").document(student_id)
        )
        record_snapshot = record_ref.get(transaction=transaction)
        if record_snapshot.exists:
            raise HTTPException(
                status_code=409,
                detail="Attendance has already been recorded",
            )

        transaction.create(
            record_ref,
            {
                "classId": class_id,
                "sessionId": session_id,
                "studentId": student_id,
                "studentName": (
                    student_profile.get("fullName")
                    if isinstance(student_profile.get("fullName"), str)
                    else ""
                ),
                "studentNumber": (
                    student_profile.get("studentNumber")
                    if isinstance(student_profile.get("studentNumber"), str)
                    else ""
                ),
                "status": "Present",
                "recordedAt": SERVER_TIMESTAMP,
            },
        )
        return class_id, session_id, student_id

    try:
        class_id, session_id, checked_in_student_id = (
            _run_firestore_transaction(create_check_in)
        )
        record_ref = (
            db.collection("classes")
            .document(class_id)
            .collection("attendanceSessions")
            .document(session_id)
            .collection("records")
            .document(checked_in_student_id)
        )
        record_snapshot = record_ref.get()
        if not record_snapshot.exists:
            raise HTTPException(
                status_code=503,
                detail="The attendance record could not be loaded",
            )
        return _attendance_record_response(
            record_snapshot,
            class_id,
            session_id,
        )
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student attendance check-in failed")
        raise HTTPException(
            status_code=503,
            detail="The attendance check-in service is unavailable",
        ) from error


@app.post("/student/enrollments", status_code=201)
def enroll_student(
    enrollment_request: StudentEnrollmentRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, str]:
    class_query = db.collection("classes").where(
        "code", "==", enrollment_request.code
    )

    @transactional
    def create_enrollment(transaction) -> dict[str, str]:
        matching_classes = list(transaction.get(class_query))
        if not matching_classes:
            raise HTTPException(status_code=404, detail="Class code not found")
        if len(matching_classes) != 1:
            raise HTTPException(status_code=409, detail="Class code is ambiguous")

        class_snapshot = matching_classes[0]
        class_ref = class_snapshot.reference
        fresh_class_snapshot = class_ref.get(transaction=transaction)
        class_data = (
            fresh_class_snapshot.to_dict()
            if fresh_class_snapshot.exists
            else None
        )
        if not class_data:
            raise HTTPException(status_code=404, detail="Class code not found")
        if class_data.get("archived") is True:
            raise HTTPException(status_code=409, detail="This class is archived")
        _require_class_instructor_profile(class_data, transaction=transaction)
        if _class_has_attendance_in_progress(
            class_ref,
            class_data,
            transaction,
        ):
            raise HTTPException(
                status_code=409,
                detail="Enrollment is unavailable while attendance is active or being finalized",
            )

        student_id = student["uid"]
        if not isinstance(student_id, str):
            raise HTTPException(
                status_code=403,
                detail="A student profile is required",
            )
        _require_account_not_deleting(transaction, student_id, "student")
        enrollment_ref = (
            class_snapshot.reference
            .collection("enrollments")
            .document(student_id)
        )
        enrollment_snapshot = enrollment_ref.get(transaction=transaction)
        if enrollment_snapshot.exists:
            raise HTTPException(
                status_code=409,
                detail="Student is already enrolled in this class",
            )

        transaction.create(
            enrollment_ref,
            {
                "classId": class_snapshot.id,
                "studentId": student_id,
                "joinedAt": SERVER_TIMESTAMP,
            },
        )
        return {"classId": class_snapshot.id, "studentId": student_id}

    try:
        return create_enrollment(db.transaction())
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student class enrollment failed")
        raise HTTPException(
            status_code=503,
            detail="The class enrollment service is unavailable",
        ) from error


@app.delete(
    "/student/classes/{class_id}/enrollment",
    status_code=204,
    response_class=Response,
)
def unenroll_student(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    student: dict[str, str | None] = Depends(require_student),
) -> Response:
    student_id = student.get("uid")
    if not isinstance(student_id, str) or not student_id:
        raise HTTPException(status_code=403, detail="A student profile is required")

    class_ref = db.collection("classes").document(class_id)

    @transactional
    def delete_own_enrollment(transaction) -> None:
        _require_account_not_deleting(transaction, student_id, "student")
        class_snapshot = class_ref.get(transaction=transaction)
        if not class_snapshot.exists:
            raise HTTPException(status_code=404, detail="Class not found")

        enrollments = class_ref.collection("enrollments")
        enrollment_snapshots = list(
            transaction.get(
                enrollments.where("studentId", "==", student_id)
            )
        )
        direct_enrollment = enrollments.document(student_id).get(
            transaction=transaction
        )
        if direct_enrollment.exists:
            enrollment_snapshots.append(direct_enrollment)

        own_enrollments = {}
        for enrollment_snapshot in enrollment_snapshots:
            if (
                _attendance_enrollment_student_id(enrollment_snapshot, class_id)
                == student_id
            ):
                own_enrollments[enrollment_snapshot.reference.path] = (
                    enrollment_snapshot.reference
                )

        if not own_enrollments:
            raise HTTPException(
                status_code=404,
                detail="Student is not enrolled in this class",
            )
        if _class_has_attendance_in_progress(
            class_ref,
            class_snapshot.to_dict() or {},
            transaction,
        ):
            raise HTTPException(
                status_code=409,
                detail="You cannot leave while attendance is active or being finalized",
            )

        for enrollment_ref in own_enrollments.values():
            transaction.delete(enrollment_ref)

    try:
        delete_own_enrollment(db.transaction())
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student class unenrollment failed")
        raise HTTPException(
            status_code=503,
            detail="The class unenrollment service is unavailable",
        ) from error

    return Response(status_code=204)


@app.post("/public/class-invitations/preview")
def preview_public_class_invitation(
    invitation_request: StudentEnrollmentRequest,
) -> dict[str, str]:
    """Return only share-safe class details for the public invitation page."""
    try:
        matching_classes = list(
            db.collection("classes")
            .where("code", "==", invitation_request.code)
            .limit(2)
            .stream()
        )
        if not matching_classes:
            raise HTTPException(status_code=404, detail="Class code not found")
        if len(matching_classes) != 1:
            raise HTTPException(status_code=409, detail="Class code is ambiguous")

        class_data = matching_classes[0].to_dict() or {}
        if class_data.get("archived") is True:
            raise HTTPException(
                status_code=409,
                detail="This class is no longer accepting invitations.",
            )
        return _public_class_invitation_preview(class_data)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Public class invitation preview failed")
        raise HTTPException(
            status_code=503,
            detail="The class invitation service is unavailable",
        ) from error


@app.post("/student/enrollments/preview")
def preview_student_enrollment(
    enrollment_request: StudentEnrollmentRequest,
    student: dict[str, str | None] = Depends(require_student),
) -> dict[str, object]:
    try:
        matching_classes = list(
            db.collection("classes")
            .where("code", "==", enrollment_request.code)
            .limit(2)
            .stream()
        )
        if not matching_classes:
            raise HTTPException(status_code=404, detail="Class code not found")
        if len(matching_classes) != 1:
            raise HTTPException(status_code=409, detail="Class code is ambiguous")

        class_snapshot = matching_classes[0]
        class_data = class_snapshot.to_dict() or {}
        if class_data.get("archived") is True:
            raise HTTPException(status_code=409, detail="This class is archived")
        _require_class_instructor_profile(class_data)

        student_id = student["uid"]
        if not isinstance(student_id, str):
            raise HTTPException(
                status_code=403,
                detail="A student profile is required",
            )
        enrollment = (
            class_snapshot.reference
            .collection("enrollments")
            .document(student_id)
            .get()
        )
        if enrollment.exists:
            raise HTTPException(
                status_code=409,
                detail="Student is already enrolled in this class",
            )

        return _student_class_details(class_snapshot.id, class_data)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student class preview failed")
        raise HTTPException(
            status_code=503,
            detail="The class enrollment service is unavailable",
        ) from error


@app.get(
    "/student/classes/{class_id}/classmates",
    response_model=list[str],
)
def list_student_classmates(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    student: dict[str, str | None] = Depends(require_student),
) -> list[str]:
    student_id = student.get("uid")
    if not isinstance(student_id, str) or not student_id:
        raise HTTPException(status_code=403, detail="A student profile is required")

    class_ref = db.collection("classes").document(class_id)
    try:
        if not class_ref.get().exists:
            raise HTTPException(status_code=404, detail="Class not found")

        enrolled_student_ids = set()
        requester_is_enrolled = False
        for enrollment in class_ref.collection("enrollments").stream():
            enrollment_data = enrollment.to_dict() or {}
            enrollment_class_id = enrollment_data.get("classId")
            if enrollment_class_id is not None and enrollment_class_id != class_id:
                continue
            enrolled_id = (
                enrollment_data.get("studentId")
                if "studentId" in enrollment_data
                else enrollment.id
            )
            if (
                not isinstance(enrolled_id, str)
                or not enrolled_id
                or enrolled_id != enrolled_id.strip()
                or len(enrolled_id) > 128
                or "/" in enrolled_id
                or any(ord(character) < 32 for character in enrolled_id)
            ):
                continue
            if enrolled_id == student_id:
                requester_is_enrolled = True
            else:
                enrolled_student_ids.add(enrolled_id)

        if not requester_is_enrolled:
            raise HTTPException(
                status_code=403,
                detail="Student is not enrolled in this class",
            )

        classmates = []
        for enrolled_id in enrolled_student_ids:
            profile_snapshot = db.collection("users").document(enrolled_id).get()
            profile = profile_snapshot.to_dict() if profile_snapshot.exists else None
            full_name = (profile or {}).get("fullName")
            if (
                (profile or {}).get("role") == "student"
                and isinstance(full_name, str)
                and full_name.strip()
            ):
                classmates.append(full_name.strip())
        return sorted(classmates, key=str.casefold)
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student classmates lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The student classmates service is unavailable",
        ) from error


@app.get(
    "/student/classes/{class_id}/attendance-records",
    response_model=list[AttendanceRecordResponse],
    response_model_exclude_none=True,
)
def list_student_class_attendance_records(
    class_id: str = Path(min_length=1, max_length=150, pattern=r"^[^/]+$"),
    student: dict[str, str | None] = Depends(require_student),
) -> list[AttendanceRecordResponse]:
    student_id = student["uid"]
    if not isinstance(student_id, str) or not student_id:
        raise HTTPException(status_code=403, detail="A student profile is required")

    class_ref = db.collection("classes").document(class_id)
    try:
        class_snapshot = class_ref.get()
        if not class_snapshot.exists:
            raise HTTPException(status_code=404, detail="Class not found")

        enrollments = class_ref.collection("enrollments")
        enrollment_snapshots = list(
            enrollments.where("studentId", "==", student_id).stream()
        )
        direct_enrollment = enrollments.document(student_id).get()
        if direct_enrollment.exists:
            enrollment_snapshots.append(direct_enrollment)
        if not any(
            _attendance_enrollment_student_id(snapshot, class_id) == student_id
            for snapshot in enrollment_snapshots
        ):
            raise HTTPException(
                status_code=403,
                detail="Student is not enrolled in this class",
            )

        records_by_id: dict[str, AttendanceRecordResponse] = {}
        sessions = class_ref.collection("attendanceSessions").stream()
        for session_snapshot in sessions:
            session_data = session_snapshot.to_dict() or {}
            if (
                session_data.get("classId") != class_id
                or session_data.get("status") not in {"active", "ended"}
                or session_data.get("finalizationStatus")
                not in {"not_started", "pending", "complete"}
            ):
                continue

            session_id = session_snapshot.id
            session_ref = class_ref.collection("attendanceSessions").document(
                session_id
            )
            student_records = session_ref.collection("records")
            record_snapshots = list(
                student_records.where("studentId", "==", student_id).stream()
            )
            direct_record = student_records.document(student_id).get()
            if direct_record.exists:
                record_snapshots.append(direct_record)

            for record_snapshot in record_snapshots:
                record_data = record_snapshot.to_dict() or {}
                if (
                    record_snapshot.id != student_id
                    or record_data.get("studentId") not in {None, student_id}
                    or record_data.get("classId") != class_id
                    or record_data.get("sessionId") != session_id
                    or record_data.get("status") not in {"Present", "Absent"}
                    or (
                        record_data.get("status") == "Absent"
                        and session_data.get("finalizationStatus") != "complete"
                    )
                ):
                    continue

                response = _attendance_record_response(
                    record_snapshot,
                    class_id,
                    session_id,
                )
                response_data = response.model_dump()
                response_data["studentId"] = student_id
                records_by_id[session_id] = AttendanceRecordResponse.model_validate(
                    response_data
                )

        return sorted(
            records_by_id.values(),
            key=lambda record: (
                record.recordedAt.replace(tzinfo=timezone.utc)
                if record.recordedAt.tzinfo is None
                else record.recordedAt
            ),
            reverse=True,
        )
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Student attendance history lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The student attendance history service is unavailable",
        ) from error


@app.get("/student/enrollments")
def list_student_enrollments(
    student: dict[str, str | None] = Depends(require_student),
) -> list[dict[str, object]]:
    student_id = student["uid"]
    if not isinstance(student_id, str):
        raise HTTPException(status_code=403, detail="A student profile is required")

    try:
        enrollment_snapshots = (
            db.collection_group("enrollments")
            .where("studentId", "==", student_id)
            .stream()
        )
        classes = []
        for enrollment in enrollment_snapshots:
            class_ref = enrollment.reference.parent.parent
            if class_ref is None:
                continue
            class_snapshot = class_ref.get()
            if not class_snapshot.exists:
                continue
            class_data = class_snapshot.to_dict() or {}
            if class_data.get("archived") is True:
                continue
            classes.append(_student_class_details(class_ref.id, class_data))
        return classes
    except GoogleAPICallError as error:
        logger.exception("Student enrollment lookup failed")
        raise HTTPException(
            status_code=503,
            detail="The student enrollment service is unavailable",
        ) from error


@app.post("/instructor/profile")
def instructor_profile(
    request: Request,
    completion: InstructorProfileCompletion | None = None,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, object | None]:
    uid, user = _verified_firebase_user(
        credentials,
        diagnostic_request_id=_local_auth_diagnostic_request_id(request),
    )

    profile_ref = db.collection("users").document(uid)

    @transactional
    def create_profile_if_missing(transaction) -> None:
        snapshot = profile_ref.get(transaction=transaction)
        if snapshot.exists:
            existing_profile = snapshot.to_dict() or {}
            if existing_profile.get("role") == "student":
                raise HTTPException(
                    status_code=403,
                    detail="A student profile already exists for this account",
                )
            if existing_profile.get("role") == "instructor":
                return
            raise HTTPException(
                status_code=409,
                detail="An incompatible profile already exists for this account",
            )
        if completion is None:
            raise HTTPException(
                status_code=404,
                detail="Instructor profile completion is required",
            )
        profile_data = {
            "uid": uid,
            "fullName": completion.fullName,
            "email": user.email,
            "role": "instructor",
            "photoURL": user.photo_url,
            "createdAt": SERVER_TIMESTAMP,
            "updatedAt": SERVER_TIMESTAMP,
        }
        transaction.set(
            profile_ref,
            profile_data,
        )

    try:
        create_profile_if_missing(db.transaction())
        saved_profile = profile_ref.get().to_dict()
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor profile Firestore operation failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor profile service is unavailable",
        ) from error

    if saved_profile is None:
        logger.error("Instructor profile was not available after saving for uid %s", uid)
        raise HTTPException(
            status_code=503,
            detail="The instructor profile could not be loaded",
        )
    return saved_profile


@app.patch("/instructor/profile")
def update_instructor_profile(
    profile_update: InstructorProfileUpdate,
    instructor: dict[str, str] = Depends(require_instructor),
) -> dict[str, str]:
    uid = instructor.get("uid")
    if not isinstance(uid, str) or not uid:
        raise HTTPException(status_code=403, detail="An instructor profile is required")

    profile_ref = db.collection("users").document(uid)

    @transactional
    def save_profile_name(transaction) -> str | None:
        snapshot = profile_ref.get(transaction=transaction)
        profile_data = snapshot.to_dict() if snapshot.exists else None
        if not profile_data or profile_data.get("role") != "instructor":
            raise HTTPException(status_code=403, detail="An instructor profile is required")
        if profile_data.get("deletionStatus") == "pending":
            raise HTTPException(status_code=403, detail="Account deletion is in progress")
        previous_name = profile_data.get("fullName")
        transaction.update(profile_ref, {
            "fullName": profile_update.fullName,
            "updatedAt": SERVER_TIMESTAMP,
        })
        return previous_name if isinstance(previous_name, str) else None

    try:
        previous_name = save_profile_name(db.transaction())
    except HTTPException:
        raise
    except GoogleAPICallError as error:
        logger.exception("Instructor profile update failed")
        raise HTTPException(
            status_code=503,
            detail="The instructor profile service is unavailable",
        ) from error

    try:
        auth_user = auth.get_user(uid, app=firebase_app)
        if auth_user.display_name != profile_update.fullName:
            auth.update_user(
                uid,
                display_name=profile_update.fullName,
                app=firebase_app,
            )
    except FirebaseError as error:
        logger.exception("Firebase display name update failed")

        @transactional
        def restore_profile_name(transaction) -> None:
            snapshot = profile_ref.get(transaction=transaction)
            current = snapshot.to_dict() if snapshot.exists else None
            if not current or current.get("fullName") != profile_update.fullName:
                return
            transaction.update(profile_ref, {
                "fullName": previous_name if previous_name is not None else DELETE_FIELD,
                "updatedAt": SERVER_TIMESTAMP,
            })

        try:
            restore_profile_name(db.transaction())
        except GoogleAPICallError:
            logger.exception("Instructor profile rollback failed after Auth update error")
        raise HTTPException(
            status_code=503,
            detail="The display name could not be synchronized with Firebase Authentication",
        ) from error

    return {"fullName": profile_update.fullName, "role": "instructor"}
