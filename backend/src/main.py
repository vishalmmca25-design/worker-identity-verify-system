"""
main.py
Real-time Face Verification Access Control pipeline — face-only (no QR).

Pipeline
--------
Camera Capture -> Face Detection -> Face Identification (1:N against the
enrolled roster) -> Access Decision -> Event Logging

Run:
    python main.py                 # default webcam (index 0)
    python main.py --camera 1      # a different camera index
    python main.py --threshold 65  # stricter face-match threshold

Note: the React frontend + api.py talk to the same database and the same
face_handler logic — this CLI is a standalone alternative entry point
(e.g. for a dedicated kiosk machine with no browser UI).
"""

import argparse
import time
from pathlib import Path
from datetime import datetime

import cv2

import database as db
import face_handler

BASE_DIR = Path(__file__).resolve().parent.parent
EVENT_PHOTOS_DIR = BASE_DIR / "data" / "logs"

# Seconds to wait before logging another event for the same identified worker,
# so standing at the gate doesn't generate dozens of duplicate rows.
RESCAN_COOLDOWN_SEC = 5


class AccessControlSystem:
    def __init__(self, camera_index=0, confidence_threshold=None):
        db.init_db()
        EVENT_PHOTOS_DIR.mkdir(parents=True, exist_ok=True)
        self.camera_index = camera_index
        self.threshold = confidence_threshold
        self._last_seen = {}  # key -> last processed timestamp, for cooldown
        self._identifier = None
        self._preprocess = None
        self._backend = None
        self._refresh_roster()

    def _refresh_roster(self):
        """(Re)build the identifier from the current set of active workers in the database."""
        identifier, preprocess_fn, load_from_path_fn, backend = face_handler.select_identifier(self.threshold)
        workers = db.list_active_workers()
        worker_faces = {}
        for w in workers:
            try:
                worker_faces[w["worker_id"]] = load_from_path_fn(w["face_image_path"])
            except (FileNotFoundError, ValueError):
                continue
        identifier.fit(worker_faces)
        self._identifier, self._preprocess, self._backend = identifier, preprocess_fn, backend

    # ---------------------------------------------------------- decision --

    def _decide(self, frame):
        """Run face detection + identification for a captured frame.
        Returns a dict describing the outcome, and writes an event log row."""
        timestamp = datetime.now()
        probe_face = self._preprocess(frame)

        if probe_face is None:
            photo_path = EVENT_PHOTOS_DIR / f"noface_{timestamp.strftime('%Y%m%d_%H%M%S')}.jpg"
            cv2.imwrite(str(photo_path), frame)
            db.log_event(None, "NO_FACE", None, str(photo_path), note="No face detected in frame")
            return {"decision": "NO_FACE", "worker": None, "confidence": None}

        worker_id, distance = self._identifier.identify(probe_face)
        worker = db.get_worker(worker_id) if worker_id else None

        photo_path = EVENT_PHOTOS_DIR / f"{worker_id or 'unrecognized'}_{timestamp.strftime('%Y%m%d_%H%M%S')}.jpg"
        cv2.imwrite(str(photo_path), frame)

        if worker and not worker["active"]:
            decision, note = "DENIED", "Worker record is inactive/revoked"
        elif worker:
            decision, note = "GRANTED", ""
        else:
            decision, note = "UNRECOGNIZED", "Face did not match any enrolled worker within threshold"

        db.log_event(worker_id, decision, distance, str(photo_path), note=note)
        return {"decision": decision, "worker": worker, "confidence": distance}

    # ------------------------------------------------------------- loop --

    def run(self):
        cap = cv2.VideoCapture(self.camera_index)
        if not cap.isOpened():
            raise RuntimeError(f"Could not open camera index {self.camera_index}")

        print("Access control running (face-only identification). Press ESC to quit, 'r' to refresh roster.")
        last_result, last_result_time = None, 0
        RESULT_DISPLAY_SEC = 3

        try:
            while True:
                ok, frame = cap.read()
                if not ok:
                    print("Camera read failed.")
                    break

                display = frame.copy()
                box = face_handler.detect_largest_face(frame)

                if box is not None:
                    x, y, w, h = box
                    cv2.rectangle(display, (x, y), (x + w, y + h), (255, 200, 0), 2)

                    key_id = "FACE_PRESENT"
                    now = time.time()
                    cooldown_ok = (
                        key_id not in self._last_seen
                        or now - self._last_seen[key_id] > RESCAN_COOLDOWN_SEC
                    )
                    if cooldown_ok:
                        self._last_seen[key_id] = now
                        result = self._decide(frame)
                        last_result, last_result_time = result, now
                        self._print_result(result)

                if last_result and time.time() - last_result_time < RESULT_DISPLAY_SEC:
                    self._draw_banner(display, last_result)

                cv2.imshow("Access Control - Face Identification", display)
                key = cv2.waitKey(1) & 0xFF
                if key == 27:  # ESC
                    break
                if key == ord("r"):
                    self._refresh_roster()
                    print("Roster refreshed.")
        finally:
            cap.release()
            cv2.destroyAllWindows()

    # ----------------------------------------------------------- helpers --

    @staticmethod
    def _print_result(result):
        decision = result["decision"]
        worker = result["worker"]
        name = worker["name"] if worker else "Unrecognized person"
        conf = result.get("confidence")
        conf_str = f", distance={conf:.1f}" if conf is not None else ""
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {decision} - {name}{conf_str}")

    @staticmethod
    def _draw_banner(frame, result):
        decision = result["decision"]
        worker = result["worker"]
        name = worker["name"] if worker else "Unrecognized person"
        color = (0, 200, 0) if decision == "GRANTED" else (0, 0, 220)
        text = f"{decision}: {name}"
        cv2.rectangle(frame, (0, 0), (frame.shape[1], 50), color, -1)
        cv2.putText(frame, text, (15, 33), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (255, 255, 255), 2)


def main():
    parser = argparse.ArgumentParser(description="Face Verification Access Control (face-only, no QR)")
    parser.add_argument("--camera", type=int, default=0, help="Camera index")
    parser.add_argument("--threshold", type=float, default=None,
                         help="Match threshold (lower = stricter). Scale depends on active "
                              "backend: LBPH distance (~50-90) or ArcFace cosine distance (~0.3-0.6). "
                              "Leave unset to use the active backend's default.")
    args = parser.parse_args()

    system = AccessControlSystem(camera_index=args.camera, confidence_threshold=args.threshold)
    system.run()


if __name__ == "__main__":
    main()
