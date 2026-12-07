import base64
import json
import os
from pathlib import Path

import firebase_admin
from dotenv import load_dotenv
from firebase_admin import credentials, firestore

load_dotenv(Path(__file__).with_name(".env"))


def _service_account_credentials():
    """Load the Admin SDK service account from the environment.

    Local development points GOOGLE_APPLICATION_CREDENTIALS at a key file kept outside
    the repository. Serverless hosting (Vercel) cannot ship that file, so the same JSON
    may instead be supplied in FIREBASE_SERVICE_ACCOUNT_JSON, either as raw JSON or
    base64-encoded JSON. The value is never logged.
    """
    inline_value = os.getenv("FIREBASE_SERVICE_ACCOUNT_JSON", "").strip()
    if inline_value:
        if not inline_value.startswith("{"):
            try:
                inline_value = base64.b64decode(inline_value, validate=True).decode("utf-8")
            except (ValueError, UnicodeDecodeError) as error:
                raise RuntimeError(
                    "FIREBASE_SERVICE_ACCOUNT_JSON must contain JSON or base64-encoded JSON"
                ) from error
        try:
            service_account = json.loads(inline_value)
        except json.JSONDecodeError as error:
            raise RuntimeError("FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON") from error
        return credentials.Certificate(service_account)

    credentials_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS")
    if not credentials_path:
        raise RuntimeError(
            "Set GOOGLE_APPLICATION_CREDENTIALS or FIREBASE_SERVICE_ACCOUNT_JSON"
        )
    return credentials.Certificate(credentials_path)


try:
    firebase_app = firebase_admin.get_app()
except ValueError:
    firebase_app = firebase_admin.initialize_app(_service_account_credentials())

db = firestore.client(app=firebase_app)
