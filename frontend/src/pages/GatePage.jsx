import { useState, useRef, useCallback } from "react";
import { useWebcam } from "../lib/useWebcam";
import { recognize } from "../lib/api";
import GateLight from "../components/GateLight";

const DECISION_COPY = {
  GRANTED: "matched an enrolled worker",
  DENIED: "matched a revoked worker record",
  UNRECOGNIZED: "no match within the roster",
  NO_FACE: "no face was visible in frame",
};

function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function attendanceLine(attendance) {
  if (!attendance) return null;
  if (attendance.type === "check_in") {
    return `Checked in at ${formatTime(attendance.record.check_in)}`;
  }
  if (attendance.type === "check_out") {
    return `Checked out at ${formatTime(attendance.record.check_out)}`;
  }
  return `Already checked in at ${formatTime(attendance.record.check_in)} today`;
}

export default function GatePage() {
  const { videoRef, ready, error, capture } = useWebcam();
  const [status, setStatus] = useState("idle");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [autoScan, setAutoScan] = useState(false);
  const intervalRef = useRef(null);

  const runScan = useCallback(async () => {
    const frame = capture();
    if (!frame) return;
    setStatus("scanning");
    setBusy(true);
    try {
      const data = await recognize(frame);
      setResult(data);
      setStatus(data.decision);
    } catch (err) {
      setResult({ decision: "ERROR", note: err.message });
      setStatus("idle");
    } finally {
      setBusy(false);
    }
  }, [capture]);

  const toggleAutoScan = () => {
    if (autoScan) {
      clearInterval(intervalRef.current);
      setAutoScan(false);
    } else {
      intervalRef.current = setInterval(runScan, 4000);
      setAutoScan(true);
      runScan();
    }
  };

  return (
    <div className="grid h-full grid-cols-1 gap-6 p-8 lg:grid-cols-[1fr_320px]">
      {/* Camera viewport */}
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-bone-100">
            Site Gate
          </h1>
          <p className="font-mono text-xs text-steel-400">
            Camera Capture → Face Detection → Identification → Decision → Log
          </p>
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-lg border border-graphite-800 bg-black">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="h-full w-full -scale-x-100 object-cover"
          />
          {!ready && !error && (
            <div className="absolute inset-0 flex items-center justify-center bg-graphite-900/80 font-mono text-sm text-steel-400">
              Starting camera…
            </div>
          )}
          {error && (
            <div className="absolute inset-0 flex items-center justify-center bg-graphite-900/90 px-6 text-center font-mono text-sm text-gate-red">
              {error}. Allow camera access and reload.
            </div>
          )}
          {/* corner brackets, gate-camera framing motif */}
          <div className="pointer-events-none absolute inset-4 border border-bone-100/10" />
        </div>

        <div className="flex items-center gap-3">
          <button
            onClick={runScan}
            disabled={!ready || busy}
            className="rounded bg-safety-500 px-5 py-2.5 font-display text-sm uppercase tracking-wider text-graphite-950 transition-colors hover:bg-safety-400 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? "Scanning…" : "Scan Face"}
          </button>
          <button
            onClick={toggleAutoScan}
            disabled={!ready}
            className={[
              "rounded border px-5 py-2.5 font-display text-sm uppercase tracking-wider transition-colors disabled:cursor-not-allowed disabled:opacity-40",
              autoScan
                ? "border-caution-400 text-caution-400 hover:bg-caution-400/10"
                : "border-graphite-700 text-steel-300 hover:bg-graphite-800",
            ].join(" ")}
          >
            {autoScan ? "Stop Auto-Scan" : "Auto-Scan Every 4s"}
          </button>
        </div>
      </div>

      {/* Decision panel */}
      <div className="flex flex-col gap-6 rounded-lg border border-graphite-800 bg-graphite-900 p-6">
        <GateLight status={status} />

        <div className="border-t border-graphite-800 pt-4">
          {result ? (
            <div className="flex flex-col gap-3">
              {result.worker ? (
                <div className="flex items-center gap-3">
                  {result.photo_url && (
                    <img
                      src={result.photo_url}
                      alt=""
                      className="h-14 w-14 rounded object-cover border border-graphite-700"
                    />
                  )}
                  <div>
                    <p className="font-display text-lg uppercase text-bone-100">
                      {result.worker.name}
                    </p>
                    <p className="font-mono text-xs text-steel-400">
                      {result.worker.worker_id} · {result.worker.role || "—"}
                    </p>
                  </div>
                </div>
              ) : (
                <p className="font-mono text-xs text-steel-400">
                  {DECISION_COPY[result.decision] || result.note || "—"}
                </p>
              )}

              {result.worker?.assignment && (
                <div className="rounded border border-graphite-700 bg-graphite-850 px-3 py-2">
                  <p className="font-display text-[10px] uppercase tracking-wider text-steel-400">
                    Assigned To
                  </p>
                  <p className="text-sm text-bone-100">{result.worker.assignment}</p>
                </div>
              )}

              {result.attendance && (
                <div
                  className={[
                    "rounded px-3 py-2 font-mono text-xs",
                    result.attendance.type === "check_out"
                      ? "bg-caution-400/10 text-caution-400"
                      : "bg-gate-green/10 text-gate-green",
                  ].join(" ")}
                >
                  {attendanceLine(result.attendance)}
                </div>
              )}

              <dl className="grid grid-cols-2 gap-y-1 font-mono text-xs">
                <dt className="text-steel-400">Decision</dt>
                <dd className="text-right text-bone-200">{result.decision}</dd>
                <dt className="text-steel-400">Match Engine</dt>
                <dd className="text-right text-bone-200 uppercase">{result.backend || "—"}</dd>
                <dt className="text-steel-400">Distance</dt>
                <dd className="text-right text-bone-200">
                  {result.confidence != null ? result.confidence.toFixed(3) : "—"}
                </dd>
                <dt className="text-steel-400">Time</dt>
                <dd className="text-right text-bone-200">
                  {new Date().toLocaleTimeString()}
                </dd>
              </dl>
            </div>
          ) : (
            <p className="font-mono text-xs text-steel-400">
              No scan yet. Press Scan Face to identify the person in frame.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
