"""
api.py
FastAPI backend for the Face Verification Access Control system.

Exposes the face-only (no QR) pipeline over HTTP so a browser-based React
frontend can: enroll workers (with an assigned task/site/shift), run live
recognition against a captured camera frame, automatically mark attendance
on a successful match, and browse the access + attendance history.

Run:
    uvicorn api:app --host 0.0.0.0 --port 8000 --reload
"""

import base64
import time
from pathlib import Path
from datetime import datetime

import cv2
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import database as db
import face_handler

BASE_DIR = Path(__file__).resolve().parent.parent
ENROLLMENT_DIR = BASE_DIR / "data" / "enrollment_photos"
EVENT_PHOTOS_DIR = BASE_DIR / "data" / "logs"
ENROLLMENT_DIR.mkdir(parents=True, exist_ok=True)
EVENT_PHOTOS_DIR.mkdir(parents=True, exist_ok=True)

db.init_db()

app = FastAPI(title="Gate Access Control API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # demo only — restrict to the real frontend origin in production
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/photos/enrollment", StaticFiles(directory=str(ENROLLMENT_DIR)), name="enrollment_photos")
app.mount("/photos/events", StaticFiles(directory=str(EVENT_PHOTOS_DIR)), name="event_photos")

DEFAULT_THRESHOLD = None  # None = let face_handler pick the right default for whichever backend is active

# ----------------------------------------------------------------- cache --
# The model is retrained/refit whenever the worker roster changes (cheap at
# small scale) and reused across recognize requests until then.
_identifier_cache = {"identifier": None, "preprocess": None, "load_from_path": None, "backend": None, "version": -1}
_roster_version = 0


def _bump_roster_version():
    global _roster_version
    _roster_version += 1


def _get_identifier(threshold):
    if _identifier_cache["identifier"] is not None and _identifier_cache["version"] == _roster_version:
        identifier = _identifier_cache["identifier"]
        if threshold is not None:
            identifier.confidence_threshold = threshold
        return _identifier_cache["identifier"], _identifier_cache["preprocess"], _identifier_cache["backend"]

    identifier, preprocess_fn, load_from_path_fn, backend = face_handler.select_identifier(threshold)

    workers = db.list_active_workers()
    worker_faces = {}
    for w in workers:
        try:
            worker_faces[w["worker_id"]] = load_from_path_fn(w["face_image_path"])
        except (FileNotFoundError, ValueError):
            continue  # skip workers whose stored photo became unreadable

    identifier.fit(worker_faces)

    _identifier_cache.update({
        "identifier": identifier, "preprocess": preprocess_fn,
        "load_from_path": load_from_path_fn, "backend": backend, "version": _roster_version,
    })
    return identifier, preprocess_fn, backend


def _decode_data_url_image(data_url: str):
    """Accepts a base64 data URL (e.g. from a <canvas>.toDataURL()) and returns a BGR ndarray."""
    if "," in data_url:
        data_url = data_url.split(",", 1)[1]
    raw = base64.b64decode(data_url)
    arr = np.frombuffer(raw, dtype=np.uint8)
    frame = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if frame is None:
        raise HTTPException(status_code=400, detail="Could not decode image")
    return frame


# --------------------------------------------------------------- schemas --

class RecognizeRequest(BaseModel):
    image: str  # base64 data URL
    threshold: float | None = DEFAULT_THRESHOLD


class EnrollRequest(BaseModel):
    name: str
    role: str = ""
    site: str = ""
    assignment: str = ""
    image: str  # base64 data URL


class WorkerActiveUpdate(BaseModel):
    active: bool


class AssignmentUpdate(BaseModel):
    assignment: str


# --------------------------------------------------------------- routes --

@app.get("/api/health")
def health():
    _, _, backend = _get_identifier(None)
    return {"status": "ok", "face_backend": backend}


@app.post("/api/recognize")
def recognize(req: RecognizeRequest):
    frame = _decode_data_url_image(req.image)
    timestamp = datetime.now()

    identifier, preprocess_fn, backend = _get_identifier(req.threshold)
    probe_face = preprocess_fn(frame)

    if probe_face is None:
        photo_name = f"unrecognized_{timestamp.strftime('%Y%m%d_%H%M%S_%f')}.jpg"
        photo_path = EVENT_PHOTOS_DIR / photo_name
        cv2.imwrite(str(photo_path), frame)
        db.log_event(None, "NO_FACE", None, str(photo_path), note="No face detected in frame")
        return {
            "decision": "NO_FACE",
            "worker": None,
            "confidence": None,
            "photo_url": f"/photos/events/{photo_name}",
            "attendance": None,
            "backend": backend,
        }

    worker_id, distance = identifier.identify(probe_face)

    worker = db.get_worker(worker_id) if worker_id else None
    if worker and not worker["active"]:
        decision = "DENIED"
        note = "Worker record is inactive/revoked"
    elif worker:
        decision = "GRANTED"
        note = ""
    else:
        decision = "UNRECOGNIZED"
        note = "Face did not match any enrolled worker within threshold"

    photo_name = f"{worker_id or 'unrecognized'}_{timestamp.strftime('%Y%m%d_%H%M%S_%f')}.jpg"
    photo_path = EVENT_PHOTOS_DIR / photo_name
    cv2.imwrite(str(photo_path), frame)

    db.log_event(worker_id, decision, distance, str(photo_path), note=note)

    attendance = None
    if decision == "GRANTED":
        attendance = db.mark_attendance(worker_id)

    return {
        "decision": decision,
        "worker": worker,
        "confidence": distance,
        "photo_url": f"/photos/events/{photo_name}",
        "attendance": attendance,
        "backend": backend,
    }


@app.get("/api/workers")
def get_workers():
    return db.list_workers()


@app.post("/api/workers")
def create_worker(req: EnrollRequest):
    frame = _decode_data_url_image(req.image)

    if face_handler.detect_largest_face(frame) is None:
        raise HTTPException(status_code=400, detail="No face detected in the provided photo")

    worker_id = db.next_worker_id()
    dest_photo = ENROLLMENT_DIR / f"{worker_id}.jpg"
    cv2.imwrite(str(dest_photo), frame)

    db.add_worker(worker_id, req.name, req.role, req.site, str(dest_photo), assignment=req.assignment)
    _bump_roster_version()

    return db.get_worker(worker_id)


@app.patch("/api/workers/{worker_id}")
def update_worker_active(worker_id: str, req: WorkerActiveUpdate):
    worker = db.get_worker(worker_id)
    if worker is None:
        raise HTTPException(status_code=404, detail="Worker not found")
    db.set_worker_active(worker_id, req.active)
    _bump_roster_version()
    return db.get_worker(worker_id)


@app.patch("/api/workers/{worker_id}/assignment")
def update_worker_assignment(worker_id: str, req: AssignmentUpdate):
    worker = db.get_worker(worker_id)
    if worker is None:
        raise HTTPException(status_code=404, detail="Worker not found")
    db.set_worker_assignment(worker_id, req.assignment)
    return db.get_worker(worker_id)


@app.delete("/api/workers/{worker_id}")
def remove_worker(worker_id: str):
    worker = db.get_worker(worker_id)
    if worker is None:
        raise HTTPException(status_code=404, detail="Worker not found")
    db.delete_worker(worker_id)
    _bump_roster_version()
    return {"deleted": worker_id}


@app.get("/api/events")
def get_events(limit: int = 50):
    return db.recent_events(limit)


@app.get("/api/attendance")
def get_attendance(date: str | None = None):
    """Attendance for a given date (YYYY-MM-DD); defaults to today."""
    date_str = date or datetime.now().date().isoformat()
    return {"date": date_str, "records": db.attendance_for_date(date_str)}


@app.get("/api/attendance/{worker_id}")
def get_worker_attendance(worker_id: str, limit: int = 30):
    worker = db.get_worker(worker_id)
    if worker is None:
        raise HTTPException(status_code=404, detail="Worker not found")
    return db.attendance_for_worker(worker_id, limit)
