"""
enrollment.py
Register a new worker: capture or load a reference photo, verify a face can
be detected in it, and store the record in SQLite. No QR badge step — the
worker is identified later purely by face match.

Usage
-----
    # From an existing photo file (worker ID is auto-generated):
    python enrollment.py --name "Asha Kumar" --role "Electrician" \
        --site "Site-A" --photo /path/to/photo.jpg

    # Capture live from a webcam (press SPACE to capture, ESC to cancel):
    python enrollment.py --name "Asha Kumar" --role "Electrician" \
        --site "Site-A" --webcam
"""

import argparse
import shutil
from pathlib import Path

import cv2

import database as db
import face_handler

BASE_DIR = Path(__file__).resolve().parent.parent
PHOTOS_DIR = BASE_DIR / "data" / "enrollment_photos"


def capture_from_webcam(save_path: Path, camera_index: int = 0):
    cap = cv2.VideoCapture(camera_index)
    if not cap.isOpened():
        raise RuntimeError("Could not open webcam.")

    print("Press SPACE to capture the enrollment photo, ESC to cancel.")
    captured = False
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                raise RuntimeError("Failed to read from webcam.")

            box = face_handler.detect_largest_face(frame)
            display = frame.copy()
            if box is not None:
                x, y, w, h = box
                cv2.rectangle(display, (x, y), (x + w, y + h), (0, 255, 0), 2)

            cv2.imshow("Enrollment - SPACE to capture, ESC to cancel", display)
            key = cv2.waitKey(1) & 0xFF
            if key == 27:  # ESC
                break
            if key == 32 and box is not None:  # SPACE, only if a face is visible
                cv2.imwrite(str(save_path), frame)
                captured = True
                break
    finally:
        cap.release()
        cv2.destroyAllWindows()

    return captured


def enroll_worker(name, role, site, photo_path=None, use_webcam=False, worker_id=None):
    db.init_db()
    PHOTOS_DIR.mkdir(parents=True, exist_ok=True)

    worker_id = worker_id or db.next_worker_id()
    dest_photo = PHOTOS_DIR / f"{worker_id}.jpg"

    if use_webcam:
        ok = capture_from_webcam(dest_photo)
        if not ok:
            print("Enrollment cancelled — no photo captured.")
            return False
    elif photo_path:
        src = Path(photo_path)
        if not src.exists():
            print(f"Error: photo file not found: {src}")
            return False
        shutil.copy(src, dest_photo)
    else:
        print("Error: provide either --photo <path> or --webcam")
        return False

    # Validate that a face can actually be detected before accepting enrollment
    try:
        face_handler.load_face_from_path(dest_photo)
    except (FileNotFoundError, ValueError) as e:
        print(f"Enrollment failed: {e}")
        dest_photo.unlink(missing_ok=True)
        return False

    db.add_worker(worker_id, name, role, site, str(dest_photo))

    print(f"Worker enrolled: {worker_id} ({name})")
    print(f"  Reference photo: {dest_photo}")
    return True


def main():
    parser = argparse.ArgumentParser(description="Enroll a worker into the access control system.")
    parser.add_argument("--name", required=True)
    parser.add_argument("--role", default="")
    parser.add_argument("--site", default="")
    parser.add_argument("--photo", help="Path to an existing reference photo")
    parser.add_argument("--webcam", action="store_true", help="Capture the reference photo live")
    parser.add_argument("--id", help="Optional explicit worker ID (auto-generated if omitted)")
    args = parser.parse_args()

    enroll_worker(args.name, args.role, args.site,
                  photo_path=args.photo, use_webcam=args.webcam, worker_id=args.id)


if __name__ == "__main__":
    main()
