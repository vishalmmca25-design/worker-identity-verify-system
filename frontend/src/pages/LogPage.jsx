import { useState, useEffect, useCallback } from "react";
import { listEvents } from "../lib/api";

const DECISION_STYLE = {
  GRANTED: "bg-gate-green/10 text-gate-green",
  DENIED: "bg-gate-red/10 text-gate-red",
  UNRECOGNIZED: "bg-gate-red/10 text-gate-red",
  NO_FACE: "bg-gate-amber/10 text-gate-amber",
};

export default function LogPage() {
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setEvents(await listEvents(100));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 8000);
    return () => clearInterval(id);
  }, [refresh]);

  return (
    <div className="flex h-full flex-col gap-6 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-bone-100">
            Access Log
          </h1>
          <p className="font-mono text-xs text-steel-400">
            {events.length} events · refreshing every 8s
          </p>
        </div>
        <button
          onClick={refresh}
          className="rounded border border-graphite-700 px-4 py-2 font-display text-xs uppercase tracking-wider text-steel-300 hover:bg-graphite-800"
        >
          Refresh
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-graphite-800">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-graphite-800 bg-graphite-900">
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Snapshot
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Timestamp
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Worker
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Decision
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Distance
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Note
              </th>
            </tr>
          </thead>
          <tbody>
            {loading && events.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center font-mono text-xs text-steel-400">
                  Loading events…
                </td>
              </tr>
            )}
            {!loading && events.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center font-mono text-xs text-steel-400">
                  No access events logged yet.
                </td>
              </tr>
            )}
            {events.map((e) => {
              const photoFile = e.photo_path?.split("/").pop();
              return (
                <tr key={e.id} className="border-b border-graphite-800 bg-graphite-900/40">
                  <td className="px-4 py-2">
                    {photoFile && (
                      <img
                        src={`/photos/events/${photoFile}`}
                        alt=""
                        className="h-10 w-10 rounded object-cover border border-graphite-700"
                      />
                    )}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-bone-200">
                    {e.timestamp.replace("T", " ").split(".")[0]}
                  </td>
                  <td className="px-4 py-2 text-sm text-bone-100">
                    {e.worker_name || <span className="text-steel-400">Unknown</span>}
                  </td>
                  <td className="px-4 py-2">
                    <span
                      className={[
                        "rounded px-2 py-1 font-mono text-[11px] uppercase tracking-wide",
                        DECISION_STYLE[e.decision] || "bg-graphite-800 text-steel-300",
                      ].join(" ")}
                    >
                      {e.decision}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-bone-200">
                    {e.confidence != null ? e.confidence.toFixed(1) : "—"}
                  </td>
                  <td className="px-4 py-2 font-mono text-xs text-steel-400">
                    {e.note || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
