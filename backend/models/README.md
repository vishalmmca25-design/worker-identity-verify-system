# ArcFace model

The system uses **ArcFace** (a deep-learning face embedding model) for
identity matching when a compatible ONNX weights file is present here as:

```
backend/models/arcface.onnx
```

**If this file is absent, the system automatically falls back to LBPH**
(a classical, non-deep-learning texture-matching method) — everything
still works, just with lower accuracy and more sensitivity to lighting
and pose. Check which backend is active via `GET /api/health` (`face_backend`
field) or the badge shown in the frontend.

## Why the model isn't bundled

Pretrained ArcFace weights are large (roughly 100–260MB) and are normally
distributed through Git LFS or cloud storage, not committed directly into
source repos — so they can't be fetched automatically as part of this
project. You'll need to download one yourself.

## Where to get a compatible model

Any ONNX face-embedding model that takes a **112×112 RGB face crop** and
outputs a **512-d embedding vector** will work. Known-good sources:

1. **ONNX Model Zoo — ArcFace ResNet100**
   `https://github.com/onnx/models/tree/main/validated/vision/body_analysis/arcface`
   (~261MB, Git LFS — clone with `git lfs pull`, or download via the
   "Download" button on GitHub, since raw Git LFS pointer URLs won't give
   you the actual file)

2. **InsightFace buffalo_l (`w600k_r50.onnx`)**
   `https://github.com/deepinsight/insightface`
   Widely used, good accuracy/speed tradeoff. Distributed via InsightFace's
   own model zoo — see their README for the current download link.

3. **Any other ArcFace/CosFace/MobileFaceNet ONNX export** with the same
   112×112 input / 512-d output shape.

If your model uses a different input size or output dimension, update
`ARCFACE_INPUT_SIZE` and the embedding logic in
`backend/src/face_handler.py::ArcFaceEmbedder` to match.

## Installing it

```bash
# after downloading:
mv ~/Downloads/arcfaceresnet100-8.onnx backend/models/arcface.onnx
```

Then restart the backend (`uvicorn api:app ...`). It'll detect the file on
the next roster load and switch to ArcFace automatically — no code changes
needed. Existing enrolled workers don't need to be re-enrolled; their stored
photos are re-processed through whichever backend is currently active.

## Threshold tuning

ArcFace match strength is a **cosine distance** (lower = more similar),
typically in the 0.0–0.7 range for real faces — this is a completely
different scale from LBPH's distance (typically 50–90). The default
threshold (`ArcFaceIdentifier.DEFAULT_THRESHOLD = 0.45`) is a reasonable
starting point; tune it against your own camera and lighting conditions
by testing known-match and known-mismatch pairs and checking the returned
`confidence` value in `/api/recognize` responses.
