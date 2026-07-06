import { useState } from "react";
import { useWebcam } from "../lib/useWebcam";
import { createWorker } from "../lib/api";

export default function EnrollModal({ onClose, onEnrolled }) {
  const { videoRef, ready, error, capture } = useWebcam();
  const [snapshot, setSnapshot] = useState(null);
  const [name, setName] = useState("");
  const [role, setRole] = useState("");
  const [site, setSite] = useState("");
  const [assignment, setAssignment] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState(null);

  const takeSnapshot = () => {
    const frame = capture();
    if (frame) setSnapshot(frame);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!snapshot) {
      setFormError("Capture a photo first.");
      return;
    }
    if (!name.trim()) {
      setFormError("Enter the worker's name.");
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      await createWorker({
        name: name.trim(), role: role.trim(), site: site.trim(),
        assignment: assignment.trim(), image: snapshot,
      });
      onEnrolled();
    } catch (err) {
      setFormError(err.response?.data?.detail || err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-graphite-950/80 p-6">
      <div className="w-full max-w-2xl rounded-lg border border-graphite-800 bg-graphite-900 p-6">
        <div className="mb-5 flex items-center justify-between">
          <h2 className="font-display text-xl uppercase tracking-wide text-bone-100">
            Enroll Worker
          </h2>
          <button
            onClick={onClose}
            className="font-mono text-xs text-steel-400 hover:text-bone-100"
          >
            ✕ Close
          </button>
        </div>

        <form onSubmit={submit} className="grid grid-cols-1 gap-6 md:grid-cols-2">
          {/* Camera / snapshot */}
          <div className="flex flex-col gap-3">
            <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-graphite-700 bg-black">
              {snapshot ? (
                <img src={snapshot} alt="Captured" className="h-full w-full object-cover" />
              ) : (
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="h-full w-full -scale-x-100 object-cover"
                />
              )}
              {!ready && !snapshot && !error && (
                <div className="absolute inset-0 flex items-center justify-center font-mono text-xs text-steel-400">
                  Starting camera…
                </div>
              )}
              {error && (
                <div className="absolute inset-0 flex items-center justify-center px-4 text-center font-mono text-xs text-gate-red">
                  {error}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={snapshot ? () => setSnapshot(null) : takeSnapshot}
              disabled={!ready && !snapshot}
              className="rounded border border-graphite-700 px-4 py-2 font-display text-sm uppercase tracking-wider text-steel-300 hover:bg-graphite-800 disabled:opacity-40"
            >
              {snapshot ? "Retake Photo" : "Capture Photo"}
            </button>
          </div>

          {/* Worker details */}
          <div className="flex flex-col gap-4">
            <Field label="Name" value={name} onChange={setName} placeholder="Asha Kumar" required />
            <Field label="Role" value={role} onChange={setRole} placeholder="Electrician" />
            <Field label="Site" value={site} onChange={setSite} placeholder="Site-A" />
            <Field
              label="Assignment"
              value={assignment}
              onChange={setAssignment}
              placeholder="Panel wiring - Block C, Shift 1"
            />

            {formError && (
              <p className="font-mono text-xs text-gate-red">{formError}</p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="mt-auto rounded bg-safety-500 px-5 py-2.5 font-display text-sm uppercase tracking-wider text-graphite-950 transition-colors hover:bg-safety-400 disabled:opacity-40"
            >
              {submitting ? "Enrolling…" : "Enroll Worker"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, value, onChange, placeholder, required }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="font-display text-xs uppercase tracking-wider text-steel-400">
        {label}
        {required && <span className="text-safety-500"> *</span>}
      </span>
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="rounded border border-graphite-700 bg-graphite-850 px-3 py-2 text-sm text-bone-100 outline-none focus:border-safety-500"
      />
    </label>
  );
}
