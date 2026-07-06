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
    <div className="mx-auto max-w-7xl p-6 md:p-8 space-y-6">
      {/* Top Header Section */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            Worker Details
          </h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            {workers.length} enrolled ·{" "}
            <span className="font-semibold text-emerald-600 dark:text-emerald-400">
              {workers.filter((w) => w.active).length} active
            </span>
          </p>
        </div>
        <button
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center justify-center rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 transition-all duration-200"
        >
          + Enroll Worker
        </button>
      </div>

      {/* Roster Table Container */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/50">
                <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Photo
                </th>
                <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Worker
                </th>
                <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Role
                </th>
                <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Site
                </th>
                <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Assignment
                </th>
                <th className="px-6 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Status
                </th>
                <th className="px-6 py-3.5"></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    <span className="inline-flex items-center gap-2 animate-pulse">
                      Loading roster…
                    </span>
                  </td>
                </tr>
              )}
              {!loading && workers.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-6 py-12 text-center text-sm text-slate-500 dark:text-slate-400">
                    No workers enrolled yet. Click "Enroll Worker" to add one.
                  </td>
                </tr>
              )}
              {!loading &&
                workers.map((w) => (
                  <tr
                    key={w.worker_id}
                    className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30 transition-colors duration-150"
                  >
                    <td className="px-6 py-4 whitespace-nowrap">
                      <img
                        src={`/photos/enrollment/${w.worker_id}.jpg`}
                        alt=""
                        className="h-10 w-10 rounded-full object-cover ring-2 ring-slate-100 dark:ring-slate-800"
                      />
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <p className="text-sm font-medium text-slate-900 dark:text-white">
                        {w.name}
                      </p>
                      <p className="text-xs font-mono text-slate-400 dark:text-slate-500">
                        {w.worker_id}
                      </p>
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {w.role || <span className="text-slate-300 dark:text-slate-600">—</span>}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {w.site || <span className="text-slate-300 dark:text-slate-600">—</span>}
                    </td>
                    <td className="px-6 py-4 text-sm text-slate-600 dark:text-slate-300 whitespace-nowrap">
                      {editingId === w.worker_id ? (
                        <div className="flex items-center gap-2">
                          <input
                            autoFocus
                            value={editValue}
                            onChange={(e) => setEditValue(e.target.value)}
                            onKeyDown={(e) => e.key === "Enter" && saveAssignment(w.worker_id)}
                            className="w-48 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-sm shadow-sm outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-white dark:focus:border-indigo-400"
                          />
                          <button
                            onClick={() => saveAssignment(w.worker_id)}
                            className="text-xs font-semibold text-indigo-600 hover:text-indigo-500 dark:text-indigo-400"
                          >
                            Save
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => startEditAssignment(w)}
                          className="text-left font-medium text-slate-700 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                          title="Click to edit"
                        >
                          {w.assignment || (
                            <span className="text-xs text-slate-400 dark:text-slate-500 italic">
                              + Set assignment
                            </span>
                          )}
                        </button>
                      )}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-md px-2.5 py-0.5 text-xs font-medium ${
                          w.active
                            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400"
                            : "bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-400"
                        }`}
                      >
                        {w.active ? "Active" : "Revoked"}
                      </span>
                    </td>
                    <td className="px-6 py-4 text-right whitespace-nowrap text-sm font-medium">
                      <button
                        onClick={() => toggleActive(w)}
                        className="mr-4 text-xs font-semibold text-slate-500 hover:text-indigo-600 dark:text-slate-400 dark:hover:text-indigo-400 transition-colors"
                      >
                        {w.active ? "Revoke" : "Reinstate"}
                      </button>
                      <button
                        onClick={() => remove(w)}
                        className="text-xs font-semibold text-rose-600 hover:text-rose-700 dark:text-rose-400 dark:hover:text-rose-300 transition-colors"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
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