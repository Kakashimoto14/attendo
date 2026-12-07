"""Vercel serverless entry point for the Attendo FastAPI backend.

Vercel runs this file as a Python function. Every request under /api/* is rewritten
here (see vercel.json); the unchanged backend application is mounted at /api so its
routes, validation, authentication and OpenAPI docs (/api/docs) behave exactly as
they do under `uvicorn main:app` locally.
"""
import sys
from pathlib import Path

from starlette.applications import Starlette
from starlette.routing import Mount

BACKEND_DIR = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(BACKEND_DIR))

from main import app as attendo_api  # noqa: E402

app = Starlette(routes=[Mount("/api", app=attendo_api)])
