"""
face_handler.py
Face detection + face identification (1:N — no QR code needed).

Two identification backends
----------------------------
1. ArcFaceIdentifier (preferred) — a real deep-learning face embedding model
   run via ONNX Runtime. Each face is converted to a 512-d embedding vector;
   identity is decided by cosine distance between the probe's embedding and
   each enrolled worker's stored embedding. This is what production face-ID
   systems use.

2. FaceIdentifier (fallback) — OpenCV's classical LBPH texture-histogram
   recognizer. No embeddings, no deep model; used automatically only when no
   ArcFace ONNX weights file is present, so the system still works out of
   the box without a several-hundred-MB model download.

`select_identifier()` picks ArcFace automatically if `models/arcface.onnx`
exists next to this project, otherwise falls back to LBPH and prints a
one-time notice. Both identifiers expose the same `fit(...)` / `identify(...)`
interface and the same "lower distance = better match" semantics, so the
rest of the app (api.py, main.py) doesn't need to know which one is active.

Getting real ArcFace weights
-----------------------------
Pretrained ArcFace weights are large (~100-250MB) and distributed via Git
LFS or cloud storage, not something this project can silently pull in.
See backend/models/README.md for exactly where to get a compatible ONNX
file and where to place it.
"""

from pathlib import Path

import cv2
import numpy as np

# ------------------------------------------------------------- detection --

FACE_SIZE = (200, 200)              # LBPH input size
ARCFACE_INPUT_SIZE = (112, 112)     # standard ArcFace input size

_CASCADE_PATH = cv2.data.haarcascades + "haarcascade_frontalface_default.xml"
_face_cascade = cv2.CascadeClassifier(_CASCADE_PATH)

MODELS_DIR = Path(__file__).resolve().parent.parent / "models"
ARCFACE_MODEL_PATH = MODELS_DIR / "arcface.onnx"


def detect_largest_face(frame_bgr):
    """Return (x, y, w, h) of the largest detected face, or None."""
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    gray = cv2.equalizeHist(gray)
    faces = _face_cascade.detectMultiScale(
        gray, scaleFactor=1.1, minNeighbors=5, minSize=(60, 60)
    )
    if len(faces) == 0:
        return None
    # pick the largest face box (closest to camera)
    return max(faces, key=lambda f: f[2] * f[3])


# ------------------------------------------------------- LBPH preprocessing --

def _preprocess_face_lbph(frame_bgr, box):
    x, y, w, h = box
    gray = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2GRAY)
    face = gray[y:y + h, x:x + w]
    face = cv2.resize(face, FACE_SIZE)
    face = cv2.equalizeHist(face)
    return face


def extract_face_image(frame_bgr):
    """Detect + crop + normalize the primary face for LBPH. Returns grayscale ndarray or None."""
    box = detect_largest_face(frame_bgr)
    if box is None:
        return None
    return _preprocess_face_lbph(frame_bgr, box)


def _augment(face_img):
    """Generate a few synthetic variants so LBPH has more than one sample per worker to build histograms from."""
    variants = [face_img, cv2.flip(face_img, 1)]
    for angle in (-8, 8):
        h, w = face_img.shape
        m = cv2.getRotationMatrix2D((w / 2, h / 2), angle, 1.0)
        variants.append(cv2.warpAffine(face_img, m, (w, h)))
    bright = cv2.convertScaleAbs(face_img, alpha=1.15, beta=10)
    dark = cv2.convertScaleAbs(face_img, alpha=0.85, beta=-10)
    variants += [bright, dark]
    return variants


class FaceIdentifier:
    """Trains an LBPH model across all enrolled (active) workers and identifies
    a probe face against the whole roster — no claimed identity required."""

    DEFAULT_THRESHOLD = 70.0  # LBPH distance: lower = more similar

    def __init__(self, confidence_threshold: float = None):
        self.confidence_threshold = (
            confidence_threshold if confidence_threshold is not None else self.DEFAULT_THRESHOLD
        )
        self._recognizer = None
        self._label_to_worker_id = {}

    def fit(self, worker_faces: dict):
        """worker_faces : dict[str, ndarray] -- worker_id -> preprocessed grayscale enrollment face."""
        samples, labels = [], []
        self._label_to_worker_id = {}

        for label, (worker_id, face_img) in enumerate(worker_faces.items()):
            self._label_to_worker_id[label] = worker_id
            for variant in _augment(face_img):
                samples.append(variant)
                labels.append(label)

        if not samples:
            self._recognizer = None
            return

        self._recognizer = cv2.face.LBPHFaceRecognizer_create()
        self._recognizer.train(samples, np.array(labels))

    def identify(self, probe_face_img):
        """Returns (worker_id | None, distance | None). Lower distance = better match."""
        if self._recognizer is None or probe_face_img is None:
            return None, None

        label, distance = self._recognizer.predict(probe_face_img)
        worker_id = self._label_to_worker_id.get(label)

        if worker_id is None or distance > self.confidence_threshold:
            return None, float(distance)
        return worker_id, float(distance)


def load_face_from_path(image_path):
    """LBPH-oriented loader: detect + preprocess a face from a stored photo."""
    img = cv2.imread(str(image_path))
    if img is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    face = extract_face_image(img)
    if face is None:
        raise ValueError(f"No face detected in enrollment image: {image_path}")
    return face


# ----------------------------------------------------- ArcFace preprocessing --

def extract_face_crop_arcface(frame_bgr):
    """Detect + crop + resize the primary face for ArcFace input. Returns a
    112x112 BGR ndarray, or None if no face was detected."""
    box = detect_largest_face(frame_bgr)
    if box is None:
        return None
    x, y, w, h = box
    crop = frame_bgr[y:y + h, x:x + w]
    return cv2.resize(crop, ARCFACE_INPUT_SIZE)


def load_face_crop_arcface_from_path(image_path):
    img = cv2.imread(str(image_path))
    if img is None:
        raise FileNotFoundError(f"Could not read image: {image_path}")
    crop = extract_face_crop_arcface(img)
    if crop is None:
        raise ValueError(f"No face detected in enrollment image: {image_path}")
    return crop


class ArcFaceEmbedder:
    """Loads an ONNX ArcFace model and converts a 112x112 BGR face crop into
    an L2-normalized 512-d embedding vector."""

    def __init__(self, model_path: Path = ARCFACE_MODEL_PATH):
        import onnxruntime as ort  # imported lazily so LBPH-only setups don't need onnxruntime

        model_path = Path(model_path)
        if not model_path.exists():
            raise FileNotFoundError(f"ArcFace ONNX model not found at {model_path}")

        self.session = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
        self.input_name = self.session.get_inputs()[0].name

    def embed(self, face_bgr_112):
        """face_bgr_112: 112x112x3 BGR uint8 crop. Returns an L2-normalized float32 embedding."""
        rgb = cv2.cvtColor(face_bgr_112, cv2.COLOR_BGR2RGB).astype(np.float32)
        rgb = (rgb - 127.5) / 128.0
        chw = np.transpose(rgb, (2, 0, 1))[None, ...]  # NCHW, batch of 1
        output = self.session.run(None, {self.input_name: chw})[0]
        embedding = output[0].astype(np.float32)
        norm = np.linalg.norm(embedding)
        if norm > 0:
            embedding = embedding / norm
        return embedding


class ArcFaceIdentifier:
    """1:N face identification using ArcFace embeddings + cosine distance.

    Same public interface as FaceIdentifier (fit/identify), same "lower
    distance = better match" semantics — distance here is (1 - cosine
    similarity) between L2-normalized embeddings, so it ranges roughly
    0 (identical) to 2 (opposite), typically 0.0-0.7 for real faces.
    """

    DEFAULT_THRESHOLD = 0.45  # cosine distance: lower = more similar; tune per deployment

    def __init__(self, confidence_threshold: float = None, model_path: Path = ARCFACE_MODEL_PATH):
        self.confidence_threshold = (
            confidence_threshold if confidence_threshold is not None else self.DEFAULT_THRESHOLD
        )
        self._embedder = ArcFaceEmbedder(model_path=model_path)
        self._worker_embeddings = {}  # worker_id -> normalized embedding

    def fit(self, worker_crops: dict):
        """worker_crops : dict[str, ndarray] -- worker_id -> 112x112 BGR face crop."""
        self._worker_embeddings = {
            worker_id: self._embedder.embed(crop) for worker_id, crop in worker_crops.items()
        }

    def identify(self, probe_crop):
        """Returns (worker_id | None, distance | None). Lower distance = better match."""
        if not self._worker_embeddings or probe_crop is None:
            return None, None

        probe_embedding = self._embedder.embed(probe_crop)

        best_id, best_distance = None, None
        for worker_id, embedding in self._worker_embeddings.items():
            similarity = float(np.dot(probe_embedding, embedding))
            distance = 1.0 - similarity
            if best_distance is None or distance < best_distance:
                best_id, best_distance = worker_id, distance

        if best_id is None or best_distance > self.confidence_threshold:
            return None, best_distance
        return best_id, best_distance


# ------------------------------------------------------- backend selection --

_backend_notice_shown = False


def select_identifier(confidence_threshold: float = None):
    """
    Chooses ArcFace if a compatible ONNX model is present, otherwise falls
    back to LBPH. Returns (identifier, preprocess_fn, load_from_path_fn, backend_name).

    preprocess_fn(frame_bgr) -> face crop suitable for that identifier's fit()/identify()
    load_from_path_fn(path)  -> same, but reading a stored enrollment photo from disk
    """
    global _backend_notice_shown

    if ARCFACE_MODEL_PATH.exists():
        try:
            identifier = ArcFaceIdentifier(confidence_threshold=confidence_threshold)
            return identifier, extract_face_crop_arcface, load_face_crop_arcface_from_path, "arcface"
        except Exception as e:
            if not _backend_notice_shown:
                print(f"[face_handler] Found {ARCFACE_MODEL_PATH} but failed to load it ({e}); "
                      f"falling back to LBPH.")

    if not _backend_notice_shown:
        print(f"[face_handler] No ArcFace model at {ARCFACE_MODEL_PATH} — using LBPH "
              f"(classical, non-deep-learning) face matching. See backend/models/README.md "
              f"to enable ArcFace.")
        _backend_notice_shown = True

    identifier = FaceIdentifier(confidence_threshold=confidence_threshold)
    return identifier, extract_face_image, load_face_from_path, "lbph"

