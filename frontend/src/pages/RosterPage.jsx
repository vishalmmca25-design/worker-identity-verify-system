import { useState, useEffect, useCallback } from "react";
import { listWorkers, setWorkerActive, setWorkerAssignment, deleteWorker } from "../lib/api";
import EnrollModal from "../components/EnrollModal";

export default function RosterPage() {
  const [workers, setWorkers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editValue, setEditValue] = useState("");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setWorkers(await listWorkers());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const toggleActive = async (w) => {
    await setWorkerActive(w.worker_id, !w.active);
    refresh();
  };

  const remove = async (w) => {
    if (!confirm(`Remove ${w.name} from the roster?`)) return;
    await deleteWorker(w.worker_id);
    refresh();
  };

  const startEditAssignment = (w) => {
    setEditingId(w.worker_id);
    setEditValue(w.assignment || "");
  };

  const saveAssignment = async (workerId) => {
    await setWorkerAssignment(workerId, editValue.trim());
    setEditingId(null);
    refresh();
  };

  return (
    <div className="flex h-full flex-col gap-6 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-bone-100">
            Worker Roster
          </h1>
          <p className="font-mono text-xs text-steel-400">
            {workers.length} enrolled · {workers.filter((w) => w.active).length} active
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="rounded bg-safety-500 px-5 py-2.5 font-display text-sm uppercase tracking-wider text-graphite-950 transition-colors hover:bg-safety-400"
        >
          + Enroll Worker
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-graphite-800">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-graphite-800 bg-graphite-900">
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Photo
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Worker
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Role
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Site
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Assignment
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Status
              </th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center font-mono text-xs text-steel-400">
                  Loading roster…
                </td>
              </tr>
            )}
            {!loading && workers.length === 0 && (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center font-mono text-xs text-steel-400">
                  No workers enrolled yet. Click "Enroll Worker" to add one.
                </td>
              </tr>
            )}
            {workers.map((w) => (
              <tr key={w.worker_id} className="border-b border-graphite-800 bg-graphite-900/40">
                <td className="px-4 py-3">
                  <img
                    src={`/photos/enrollment/${w.worker_id}.jpg`}
                    alt=""
                    className="h-12 w-12 rounded object-cover border border-graphite-700"
                  />
                </td>
                <td className="px-4 py-3">
                  <p className="text-sm text-bone-100">{w.name}</p>
                  <p className="font-mono text-[11px] text-steel-400">{w.worker_id}</p>
                </td>
                <td className="px-4 py-3 text-sm text-bone-200">{w.role || "—"}</td>
                <td className="px-4 py-3 text-sm text-bone-200">{w.site || "—"}</td>
                <td className="px-4 py-3 text-sm text-bone-200">
                  {editingId === w.worker_id ? (
                    <div className="flex items-center gap-2">
                      <input
                        autoFocus
                        value={editValue}
                        onChange={(e) => setEditValue(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && saveAssignment(w.worker_id)}
                        className="w-48 rounded border border-graphite-700 bg-graphite-850 px-2 py-1 text-xs text-bone-100 outline-none focus:border-safety-500"
                      />
                      <button
                        onClick={() => saveAssignment(w.worker_id)}
                        className="font-mono text-[11px] text-gate-green hover:underline"
                      >
                        Save
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => startEditAssignment(w)}
                      className="text-left hover:text-safety-400"
                      title="Click to edit"
                    >
                      {w.assignment || <span className="text-steel-400">— set assignment —</span>}
                    </button>
                  )}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={[
                      "rounded px-2 py-1 font-mono text-[11px] uppercase tracking-wide",
                      w.active
                        ? "bg-gate-green/10 text-gate-green"
                        : "bg-gate-red/10 text-gate-red",
                    ].join(" ")}
                  >
                    {w.active ? "Active" : "Revoked"}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <button
                    onClick={() => toggleActive(w)}
                    className="mr-3 font-mono text-[11px] text-steel-300 underline-offset-2 hover:text-safety-400 hover:underline"
                  >
                    {w.active ? "Revoke" : "Reinstate"}
                  </button>
                  <button
                    onClick={() => remove(w)}
                    className="font-mono text-[11px] text-steel-300 underline-offset-2 hover:text-gate-red hover:underline"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modalOpen && (
        <EnrollModal
          onClose={() => setModalOpen(false)}
          onEnrolled={() => {
            setModalOpen(false);
            refresh();
          }}
        />
      )}
    </div>
  );
}
