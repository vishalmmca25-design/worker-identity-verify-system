"""
database.py
SQLite persistence layer for the Face Verification Access Control system.

Tables
------
workers:
    worker_id      TEXT PRIMARY KEY   -- internal worker/employee ID
    name           TEXT
    role           TEXT
    site           TEXT
    assignment     TEXT               -- current task/duty/shift assigned to this worker
    face_image_path TEXT              -- reference enrollment photo
    active         INTEGER            -- 1 = allowed on site, 0 = revoked
    created_at     TEXT

access_events:
    id             INTEGER PRIMARY KEY AUTOINCREMENT
    worker_id      TEXT               -- NULL if face was not recognized
    timestamp      TEXT
    decision       TEXT               -- GRANTED / DENIED / NO_FACE / UNRECOGNIZED
    confidence     REAL               -- recognizer distance score (lower = closer match)
    photo_path     TEXT               -- snapshot captured at the gate
    note           TEXT

attendance:
    id             INTEGER PRIMARY KEY AUTOINCREMENT
    worker_id      TEXT               -- who this attendance record belongs to
    date           TEXT               -- YYYY-MM-DD, one row per worker per day
    check_in       TEXT               -- ISO timestamp of first recognized scan that day
    check_out      TEXT               -- ISO timestamp of a later recognized scan that day (nullable)
"""

import sqlite3
from pathlib import Path
from datetime import datetime
from contextlib import contextmanager

DB_PATH = Path(__file__).resolve().parent.parent / "data" / "access_control.db"


def _connect():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def get_conn():
    conn = _connect()
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS workers (
                worker_id        TEXT PRIMARY KEY,
                name              TEXT NOT NULL,
                role              TEXT,
                site              TEXT,
                assignment        TEXT,
                face_image_path   TEXT,
                active            INTEGER NOT NULL DEFAULT 1,
                created_at        TEXT NOT NULL
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS access_events (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                worker_id     TEXT,
                timestamp     TEXT NOT NULL,
                decision      TEXT NOT NULL,
                confidence    REAL,
                photo_path    TEXT,
                note          TEXT
            )
        """)
        conn.execute("""
            CREATE TABLE IF NOT EXISTS attendance (
                id            INTEGER PRIMARY KEY AUTOINCREMENT,
                worker_id     TEXT NOT NULL,
                date          TEXT NOT NULL,
                check_in      TEXT,
                check_out     TEXT,
                UNIQUE(worker_id, date)
            )
        """)

        # Lightweight migration: add `assignment` column if this DB predates it.
        cols = [r["name"] for r in conn.execute("PRAGMA table_info(workers)").fetchall()]
        if "assignment" not in cols:
            conn.execute("ALTER TABLE workers ADD COLUMN assignment TEXT")


# ---------------------------------------------------------------- workers --

def add_worker(worker_id: str, name: str, role: str, site: str, face_image_path: str, assignment: str = ""):
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO workers (worker_id, name, role, site, assignment, face_image_path, active, created_at)
               VALUES (?, ?, ?, ?, ?, ?, 1, ?)
               ON CONFLICT(worker_id) DO UPDATE SET
                    name=excluded.name, role=excluded.role, site=excluded.site,
                    assignment=excluded.assignment,
                    face_image_path=excluded.face_image_path, active=1""",
            (worker_id, name, role, site, assignment, face_image_path, datetime.now().isoformat()),
        )


def set_worker_assignment(worker_id: str, assignment: str):
    with get_conn() as conn:
        conn.execute("UPDATE workers SET assignment = ? WHERE worker_id = ?", (assignment, worker_id))


def get_worker(worker_id: str):
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM workers WHERE worker_id = ?", (worker_id,)).fetchone()
        return dict(row) if row else None


def set_worker_active(worker_id: str, active: bool):
    with get_conn() as conn:
        conn.execute("UPDATE workers SET active = ? WHERE worker_id = ?", (1 if active else 0, worker_id))


def list_workers():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM workers ORDER BY name").fetchall()
        return [dict(r) for r in rows]


def list_active_workers():
    with get_conn() as conn:
        rows = conn.execute("SELECT * FROM workers WHERE active = 1 ORDER BY name").fetchall()
        return [dict(r) for r in rows]


def delete_worker(worker_id: str):
    with get_conn() as conn:
        conn.execute("DELETE FROM workers WHERE worker_id = ?", (worker_id,))


def next_worker_id():
    """Generate the next sequential worker ID, e.g. W1001, W1002, ..."""
    with get_conn() as conn:
        row = conn.execute(
            "SELECT worker_id FROM workers WHERE worker_id LIKE 'W%' ORDER BY worker_id DESC LIMIT 1"
        ).fetchone()
        if row is None:
            return "W1001"
        try:
            n = int(row["worker_id"][1:]) + 1
        except ValueError:
            n = 1001
        return f"W{n}"


# ----------------------------------------------------------- access events --

def log_event(worker_id, decision: str, confidence: float, photo_path: str, note: str = ""):
    with get_conn() as conn:
        conn.execute(
            """INSERT INTO access_events (worker_id, timestamp, decision, confidence, photo_path, note)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (worker_id, datetime.now().isoformat(), decision, confidence, photo_path, note),
        )


def recent_events(limit: int = 50):
    with get_conn() as conn:
        rows = conn.execute(
            """SELECT e.*, w.name AS worker_name
               FROM access_events e LEFT JOIN workers w ON e.worker_id = w.worker_id
               ORDER BY e.id DESC LIMIT ?""",
            (limit,),
        ).fetchall()
        return [dict(r) for r in rows]


# ------------------------------------------------------------- attendance --

def mark_attendance(worker_id: str, min_gap_minutes: int = 1):
    """
    Record a recognized-and-granted scan against today's attendance.

    First scan of the day for this worker -> check-in.
    A later scan the same day (after at least `min_gap_minutes`, to avoid
    accidental double-taps re-toggling) -> check-out.
    A scan after check-out already exists -> just updates check-out again
    (treats it as "still here" / latest-seen time), so re-scans throughout
    the day keep check-out current without creating duplicate rows.

    Returns
    -------
    dict: {"type": "check_in" | "check_out" | "already_checked_in", "record": {...}}
    """
    now = datetime.now()
    today = now.date().isoformat()

    with get_conn() as conn:
        row = conn.execute(
            "SELECT * FROM attendance WHERE worker_id = ? AND date = ?",
            (worker_id, today),
        ).fetchone()

        if row is None:
            conn.execute(
                "INSERT INTO attendance (worker_id, date, check_in, check_out) VALUES (?, ?, ?, NULL)",
                (worker_id, today, now.isoformat()),
            )
            record = dict(conn.execute(
                "SELECT * FROM attendance WHERE worker_id = ? AND date = ?", (worker_id, today)
            ).fetchone())
            return {"type": "check_in", "record": record}

        record = dict(row)
        check_in_time = datetime.fromisoformat(record["check_in"])
        elapsed_min = (now - check_in_time).total_seconds() / 60.0

        if elapsed_min < min_gap_minutes:
            return {"type": "already_checked_in", "record": record}

        conn.execute(
            "UPDATE attendance SET check_out = ? WHERE worker_id = ? AND date = ?",
            (now.isoformat(), worker_id, today),
        )
        record = dict(conn.execute(
            "SELECT * FROM attendance WHERE worker_id = ? AND date = ?", (worker_id, today)
        ).fetchone())
        return {"type": "check_out", "record": record}


def attendance_for_date(date_str: str):
    with get_conn() as conn:
        rows = conn.execute(
            """SELECT a.*, w.name AS worker_name, w.role, w.site, w.assignment
               FROM attendance a JOIN workers w ON a.worker_id = w.worker_id
               WHERE a.date = ? ORDER BY a.check_in DESC""",
            (date_str,),
        ).fetchall()
        return [dict(r) for r in rows]


def attendance_for_worker(worker_id: str, limit: int = 30):
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM attendance WHERE worker_id = ? ORDER BY date DESC LIMIT ?",
            (worker_id, limit),
        ).fetchall()
        return [dict(r) for r in rows]


if __name__ == "__main__":
    init_db()
    print(f"Database initialized at {DB_PATH}")
