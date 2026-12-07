"""Collect live API evidence for Chapter 4 against a running Attendo backend.

Reads configuration ONLY from environment variables (nothing is hard-coded):
    BASE_URL           e.g. http://127.0.0.1:8000 or https://<backend>.onrender.com
    INSTRUCTOR_TOKEN   Firebase ID token of the demo instructor account
    STUDENT_TOKEN      Firebase ID token of the demo student account (Email/Password,
                       verified, student number 24-00001)
    RUN_EXPIRY_TEST    optional, "1" waits 31 s to prove an expired QR token is rejected

PowerShell example:
    $env:BASE_URL = "http://127.0.0.1:8000"
    $env:INSTRUCTOR_TOKEN = "<paste token>"      # never commit or screenshot this
    $env:STUDENT_TOKEN = "<paste token>"
    python docs/defense-pack/run_live_evidence.py

The script creates a disposable class "Live Evidence Class", enrolls the demo student,
runs one attendance session (QR rotation, replay and duplicate checks, finalization,
correction), then archives and deletes the class. Results are written, with tokens,
IDs, codes and emails redacted, to docs/defense-pack/live-api-evidence.md.
Only the Python standard library is used.
"""
from __future__ import annotations

import json
import os
import re
import secrets
import statistics
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

OUTPUT = Path(__file__).resolve().parent / "live-api-evidence.md"
CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")


def env(name: str, required: bool = True) -> str:
    value = os.environ.get(name, "").strip()
    if required and not value:
        print(f"Missing environment variable {name}. See the header of this script.", file=sys.stderr)
        raise SystemExit(2)
    return value


def mask(value: object) -> str:
    text = str(value or "")
    if len(text) <= 6:
        return "•••" if text else ""
    return f"{text[:4]}…({len(text)} chars)"


def redact(text: str) -> str:
    return EMAIL_RE.sub("[redacted-email]", text)


class Client:
    def __init__(self, base_url: str, timeout: float = 20.0):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def call(self, method: str, path: str, *, token: str | None = None,
             authorization: str | None = None, body: object | None = None):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        request = urllib.request.Request(self.base_url + path, data=data, method=method)
        request.add_header("Accept", "application/json")
        if data is not None:
            request.add_header("Content-Type", "application/json")
        if token:
            request.add_header("Authorization", f"Bearer {token}")
        elif authorization:
            request.add_header("Authorization", authorization)
        started = time.perf_counter()
        try:
            with urllib.request.urlopen(request, timeout=self.timeout) as response:
                status, raw = response.status, response.read()
        except urllib.error.HTTPError as error:
            status, raw = error.code, error.read()
        except urllib.error.URLError as error:
            elapsed = (time.perf_counter() - started) * 1000
            return 0, {"detail": f"connection error: {error.reason}"}, elapsed
        elapsed = (time.perf_counter() - started) * 1000
        try:
            payload = json.loads(raw.decode("utf-8")) if raw else None
        except ValueError:
            payload = {"detail": raw.decode("utf-8", "replace")[:200]}
        return status, payload, elapsed


def detail_of(payload: object) -> str:
    if isinstance(payload, dict) and "detail" in payload:
        detail = payload["detail"]
        if isinstance(detail, list):  # FastAPI 422
            fields = sorted({".".join(str(p) for p in item.get("loc", [])[1:]) for item in detail if isinstance(item, dict)})
            return "validation error: " + ", ".join(f for f in fields if f)
        return redact(str(detail))[:160]
    return ""


def main() -> int:
    for stream in (sys.stdout, sys.stderr):  # Windows consoles default to cp1252
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8", errors="replace")
    base_url = env("BASE_URL")
    instructor = env("INSTRUCTOR_TOKEN")
    student = env("STUDENT_TOKEN")
    run_expiry = env("RUN_EXPIRY_TEST", required=False) == "1"
    api = Client(base_url)
    results: list[dict] = []
    context: dict[str, str] = {}
    flags: set[str] = set()

    def display_path(path: str) -> str:
        for key, value in context.items():
            if value and len(value) > 3:
                path = path.replace(f"/{value}", "/{" + key + "}")
        return path

    def check(check_id, area, description, method, path, expected, **kwargs):
        status, payload, elapsed = api.call(method, path, **kwargs)
        ok = status in (expected if isinstance(expected, tuple) else (expected,))
        results.append({
            "id": check_id, "area": area, "description": description,
            "request": f"{method} {display_path(path)}",
            "expected": " or ".join(str(e) for e in (expected if isinstance(expected, tuple) else (expected,))),
            "actual": status, "ok": ok, "ms": round(elapsed, 1), "note": detail_of(payload),
        })
        print(f"[{'PASS' if ok else 'FAIL'}] {check_id} {description}: {status} ({elapsed:.0f} ms)")
        return status, payload

    # ---- health and external service
    check("LE-01", "FastAPI", "Health probe", "GET", "/health", 200)
    check("LE-02", "Cloud database", "Firestore connectivity", "GET", "/firebase-check", 200)
    check("LE-03", "External service / Auth", "Valid instructor token accepted (Firebase Auth)", "GET", "/auth/me", 200, token=instructor)

    # ---- authentication / authorization / validation
    check("LE-04", "Authentication", "Missing token rejected", "GET", "/instructor/classes", 401)
    check("LE-05", "Authentication", "Invalid token rejected", "GET", "/instructor/classes", 401,
          authorization="Bearer not-a-real-firebase-token")
    check("LE-06", "Authorization", "Student token on instructor route", "GET", "/instructor/classes", 403, token=student)
    check("LE-07", "Authorization", "Instructor token on student route", "GET", "/student/enrollments", 403, token=instructor)
    check("LE-08", "Validation", "Invalid payload (blank name, unknown field)", "POST", "/instructor/classes", 422,
          token=instructor, body={"name": "", "section": "BSIT 3-A", "isAdmin": True})

    # ---- CRUD
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(4)) + "-" + "".join(secrets.choice(CODE_ALPHABET) for _ in range(4))
    class_body = {"name": "Live Evidence Class", "section": "BSIT 3-A", "room": "Room 204",
                  "schedule": [{"day": "Monday", "start": "08:00", "end": "10:00"}],
                  "color": "#0878d1", "code": code, "archived": False}
    try:
        status, payload = check("LE-09", "CRUD", "Create class", "POST", "/instructor/classes", 201, token=instructor, body=class_body)
        if status != 201 or not isinstance(payload, dict):
            raise RuntimeError("class creation failed; later checks skipped")
        class_id = context["class_id"] = payload["id"]
        cpath = f"/instructor/classes/{class_id}"
        status, payload = check("LE-10", "CRUD", "List classes (created class present)", "GET", "/instructor/classes", 200, token=instructor)
        if status == 200 and not any(c.get("id") == class_id for c in payload or []):
            results[-1]["ok"] = False
            results[-1]["note"] = "created class not in list"
        check("LE-11", "CRUD", "Update class room", "PATCH", cpath, 200, token=instructor, body={"room": "Room 305"})
        check("LE-12", "CRUD", "Delete non-archived class refused", "DELETE", cpath, 409, token=instructor)

        # ---- attendance lifecycle and QR replay protection
        check("LE-13", "Frontend workflow (API)", "Student enrolls with class code", "POST", "/student/enrollments", (201, 409),
              token=student, body={"code": code})
        status, payload = check("LE-14", "CRUD", "Start attendance session", "POST", f"{cpath}/attendance-sessions", 201, token=instructor)
        if status != 201:
            raise RuntimeError("session start failed; QR checks skipped")
        session_id = context["session_id"] = payload["id"]
        spath = f"{cpath}/attendance-sessions/{session_id}"
        status, token_a = check("LE-15", "Security (QR)", "Issue QR token A", "POST", f"{spath}/qr-token", 200, token=instructor)
        if status == 200:
            ttl = (datetime.fromisoformat(token_a["expiresAt"].replace("Z", "+00:00")) - datetime.now(timezone.utc)).total_seconds()
            results[-1]["note"] = f"token length {len(token_a['token'])}, expires in ~{ttl:.0f} s (client clock)"
        status, token_b = check("LE-16", "Security (QR)", "Issue QR token B (rotates A)", "POST", f"{spath}/qr-token", 200, token=instructor)
        check("LE-17", "Security (QR)", "Check-in with replaced token A rejected", "POST", "/student/attendance/check-in", 401,
              token=student, body={"token": token_a["token"], "classId": class_id})
        status, record = check("LE-18", "Cloud database", "Check-in with current token B (Present)", "POST", "/student/attendance/check-in", 201,
                               token=student, body={"token": token_b["token"], "classId": class_id})
        record_id = record.get("id") if isinstance(record, dict) else None
        if record_id:
            context["record_id"] = record_id
        check("LE-19", "Security (QR)", "Duplicate check-in rejected", "POST", "/student/attendance/check-in", (409, 401),
              token=student, body={"token": token_b["token"], "classId": class_id})
        check("LE-20", "Validation", "Malformed QR token rejected", "POST", "/student/attendance/check-in", 422,
              token=student, body={"token": "short", "classId": class_id})
        if run_expiry:
            status, token_c = check("LE-21", "Security (QR)", "Issue QR token C", "POST", f"{spath}/qr-token", 200, token=instructor)
            print("Waiting 31 s for token C to expire ...")
            time.sleep(31)
            check("LE-22", "Security (QR)", "Expired token C rejected", "POST", "/student/attendance/check-in", 401,
                  token=student, body={"token": token_c["token"], "classId": class_id})
        status, payload = check("LE-23", "Cloud database", "End session and finalize", "POST", f"{spath}/end", 200, token=instructor)
        if status == 200:
            results[-1]["note"] = f"finalization={payload['session']['finalizationStatus']}, absentRecordsCreated={payload['absentRecordsCreated']}"
            flags.add("ended")
        if record_id:
            status, payload = check("LE-24", "CRUD", "Correct record Present->Absent", "PATCH", f"{spath}/records/{record_id}", 200,
                                    token=instructor, body={"expectedStatus": "Present", "status": "Absent"})
            if status == 200:
                results[-1]["note"] = f"originalStatus={payload.get('originalStatus')}, status={payload.get('status')}"
        check("LE-25", "CRUD", "Archive class", "PATCH", cpath, 200, token=instructor, body={"archived": True})
        status, _ = check("LE-26", "CRUD", "Delete archived class", "DELETE", cpath, 204, token=instructor)
        if status == 204:
            flags.add("deleted")
    except (RuntimeError, KeyError, TypeError) as error:
        print(f"Stopped early: {error}", file=sys.stderr)
        results.append({"id": "LE-ERR", "area": "—", "description": f"Run stopped early: {error}", "request": "",
                         "expected": "", "actual": "", "ok": False, "ms": "", "note": ""})
    finally:
        class_id = context.get("class_id")
        if class_id and "deleted" not in flags:  # best-effort cleanup
            cpath = f"/instructor/classes/{class_id}"
            if context.get("session_id") and "ended" not in flags:
                api.call("POST", f"{cpath}/attendance-sessions/{context['session_id']}/end", token=instructor)
            api.call("PATCH", cpath, token=instructor, body={"archived": True})
            api.call("DELETE", cpath, token=instructor)

    # ---- response times
    timing = {}
    for label, path, token in (("GET /health", "/health", None), ("GET /instructor/classes", "/instructor/classes", instructor)):
        samples = []
        for _ in range(10):
            status, _, elapsed = api.call("GET", path, token=token)
            if status == 200:
                samples.append(elapsed)
        timing[label] = samples

    write_report(base_url, results, timing, run_expiry)
    failed = [r for r in results if not r["ok"]]
    print(f"\n{len(results) - len(failed)}/{len(results)} checks passed. Report: {OUTPUT}")
    return 1 if failed else 0


def write_report(base_url: str, results: list[dict], timing: dict, run_expiry: bool) -> None:
    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")
    host = re.sub(r"^https?://", "", base_url).split("/")[0]
    lines = [
        "# Live API Evidence (generated)",
        "",
        f"Generated by `run_live_evidence.py` on {now} against `{host}`. Tokens, document IDs, class codes and emails are not recorded. "
        "Copy the tables into Chapter 4 (Tables 4.5–4.7) and attach the matching Postman/terminal screenshots.",
        "",
        "Table 4.x. Live API test results",
        "",
        "| Check | CDM area | Scenario | Request | Expected | Actual | Time (ms) | Result | Observation |",
        "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in results:
        lines.append(f"| {r['id']} | {r['area']} | {r['description']} | `{r['request']}` | {r['expected']} | {r['actual']} | "
                     f"{r['ms']} | {'PASS' if r['ok'] else 'FAIL'} | {r['note'].replace('|', '/')} |")
    passed = sum(1 for r in results if r["ok"])
    lines += ["", f"Summary: **{passed} of {len(results)} checks passed.**"
              + ("" if run_expiry else " Expired-token wait test not run (set `RUN_EXPIRY_TEST=1`)."), "",
              "Table 4.x. Measured API response times (10 sequential requests each)", "",
              "| Endpoint | Successful samples | Min (ms) | Average (ms) | Max (ms) |", "| --- | --- | --- | --- | --- |"]
    for label, samples in timing.items():
        if samples:
            lines.append(f"| `{label}` | {len(samples)} | {min(samples):.1f} | {statistics.mean(samples):.1f} | {max(samples):.1f} |")
        else:
            lines.append(f"| `{label}` | 0 | — | — | — |")
    lines += ["", "Response times include network latency from the test machine to the backend host and, for authenticated "
              "requests, Firebase token verification and Firestore reads.", ""]
    OUTPUT.write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    raise SystemExit(main())
