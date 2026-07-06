# Gate Access Control — Face Verification (No QR)

Worker identification at a site entry point using face recognition only —
no badge or QR scan. A camera captures a frame, the system detects the face,
identifies it against the enrolled worker roster, shows what the worker is
currently assigned to, automatically marks attendance, and logs the event
with a snapshot.

```
Camera Capture → Face Detection → Face Identification (1:N) → Assignment + Attendance → Access Decision → Event Logging
```

## Two identification backends

| Backend | What it is | When it's used |
|---|---|---|
| **ArcFace** | A real deep-learning face embedding model (512-d vector per face), matched by cosine distance — run via ONNX Runtime | Automatically, if `backend/models/arcface.onnx` is present |
| **LBPH** (fallback) | OpenCV's classical texture-histogram method — no neural network, no embeddings | Automatically, if no ArcFace model file is found |

**This repo does not ship pretrained ArcFace weights** — they're
100–260MB and distributed via Git LFS / cloud storage, not something that
can be bundled into a source checkout. Without them, the system runs on
LBPH out of the box (works, but less accurate — more sensitive to lighting
and pose). See `backend/models/README.md` for exactly where to get real
ArcFace weights and how to install them; once the file is in place, restart
the backend and it switches over automatically — no code changes needed.

Check which backend is active any time via `GET /api/health`
(`face_backend` field) or the badge in the frontend sidebar.

## What happens on a successful match

1. Face is identified against the roster (ArcFace or LBPH, whichever is active)
2. If matched to an active worker → `GRANTED`, and:
   - Their **current assignment** (task/site/shift) is shown
   - **Attendance is marked automatically** — first scan of the day is a
     check-in, a later scan the same day is a check-out (see Attendance page)
3. Every attempt — match, mismatch, or no face at all — is logged with a
   timestamped snapshot

## Project structure

```
gate-access-system/
├── backend/
│   ├── requirements.txt
│   ├── models/
│   │   ├── README.md         # how to get + install real ArcFace weights
│   │   └── arcface.onnx      # (not included — see models/README.md)
│   └── src/
│       ├── database.py       # SQLite: workers, access_events, attendance
│       ├── face_handler.py    # Face detection + ArcFace/LBPH identification
│       ├── api.py              # FastAPI backend for the React frontend
│       ├── main.py              # Standalone CLI/kiosk pipeline (no browser needed)
│       ├── enrollment.py         # CLI worker enrollment (webcam or photo file)
│       └── view_logs.py           # CLI log/roster viewer
└── frontend/                # React + Vite + Tailwind dashboard
    ├── package.json
    └── src/
        ├── pages/             # Gate (live recognition), Roster, Attendance, Log
        ├── components/        # Sidebar, GateLight, EnrollModal
        └── lib/                # API client, webcam hook
```

## 1. Run the backend API

```bash
cd backend
pip install -r requirements.txt
cd src
uvicorn api:app --host 0.0.0.0 --port 8000 --reload
```

This serves:
- `POST /api/recognize` — submit a captured frame, get back a decision + assignment + attendance
- `GET/POST /api/workers` — roster; enrollment now also accepts an `assignment` field
- `PATCH /api/workers/{id}` (active/revoked), `PATCH /api/workers/{id}/assignment`, `DELETE /api/workers/{id}`
- `GET /api/events` — access event log
- `GET /api/attendance?date=YYYY-MM-DD` — attendance for a given day (defaults to today)
- `GET /api/attendance/{worker_id}` — a worker's attendance history
- `/photos/enrollment/...` and `/photos/events/...` — static photo serving

## 2. Run the React frontend

```bash
cd frontend
npm install
npm run dev
```

Open the printed local URL (typically `http://localhost:5173`). The Vite
dev server proxies `/api` and `/photos` to `http://localhost:8000`, so make
sure the backend is running first. The browser will ask for camera
permission — allow it.

**Pages:**
- **Gate** — live camera view, "Scan Face" / auto-scan, a gate-light
  indicator (GRANTED / DENIED / UNRECOGNIZED / NO FACE), and on a match:
  the worker's current assignment and their check-in/check-out status
- **Roster** — enrolled workers, an editable Assignment column, active/revoked
  toggle, delete, and an "Enroll Worker" flow (captures a photo from the
  browser webcam, plus name/role/site/assignment)
- **Attendance** — daily check-in/check-out log with a date picker, hours
  on site, and who's currently checked in
- **Log** — raw access event history with snapshot thumbnails, decision,
  and match distance

For a production build: `npm run build` (outputs to `frontend/dist/`), then
serve that as static files from whatever you're using in front of the API.

## 3. (Optional) Standalone CLI / kiosk mode

If you'd rather run a dedicated kiosk machine without a browser:

```bash
cd backend/src
python enrollment.py --name "Asha Kumar" --role "Electrician" --site "Site-A" --photo /path/to/photo.jpg
python main.py --camera 0
```

This uses the same database and `face_handler` logic as the API — workers
enrolled through one are visible to the other, and it uses whichever
backend (ArcFace/LBPH) is currently active.

## Decision outcomes

| Decision | Meaning |
|---|---|
| `GRANTED` | Face matched an active enrolled worker — attendance is marked |
| `DENIED` | Face matched a worker whose record has been revoked |
| `UNRECOGNIZED` | Face detected, but no enrolled worker matched within the threshold |
| `NO_FACE` | No face detected in the captured frame |

**Threshold / match strictness**: leave `threshold` unset (the default) to
let the active backend pick its own sensible default — LBPH and ArcFace use
completely different distance scales (LBPH: ~50-90, ArcFace: ~0.3-0.6
cosine distance), so a value tuned for one is meaningless for the other.
Override only if you've tuned it for your specific camera/lighting and know
which backend is active.

## Notes for real deployment

- **Liveness/anti-spoofing**: there is no check here for a printed photo or
  phone screen held up to the camera. Add a liveness check before using this
  for unsupervised access control.
- **Roster scale**: both backends refit/retrain across the whole roster when
  it changes (cached via `api.py`'s `_roster_version`) and reused across
  requests until then. Fine for tens to low hundreds of workers; a much
  larger roster would benefit from a proper vector index for the ArcFace
  embeddings instead of a linear scan.
- **CORS**: `api.py` currently allows all origins for convenience in
  development — restrict `allow_origins` to your actual frontend origin
  before deploying.
- **Attendance edge cases**: the current logic is intentionally simple —
  first scan of the day = check-in, a later scan = check-out, repeated
  scans just keep check-out current. If you need multiple in/out cycles
  per day (e.g. lunch breaks), extend `database.py::mark_attendance`.

