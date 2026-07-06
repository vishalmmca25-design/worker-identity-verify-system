import { useState, useEffect, useCallback } from "react";
import { getAttendance } from "../lib/api";

function todayStr() {
  return new Date().toISOString().split("T")[0];
}

function formatTime(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function hoursBetween(checkIn, checkOut) {
  if (!checkIn || !checkOut) return "—";
  const ms = new Date(checkOut) - new Date(checkIn);
  const hrs = ms / (1000 * 60 * 60);
  return `${hrs.toFixed(1)}h`;
}

export default function AttendancePage() {
  const [date, setDate] = useState(todayStr());
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async (d) => {
    setLoading(true);
    try {
      const data = await getAttendance(d);
      setRecords(data.records);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh(date);
  }, [date, refresh]);

  const present = records.length;
  const stillOnSite = records.filter((r) => !r.check_out).length;

  return (
    <div className="flex h-full flex-col gap-6 p-8">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl uppercase tracking-wide text-bone-100">
            Attendance
          </h1>
          <p className="font-mono text-xs text-steel-400">
            {present} present · {stillOnSite} currently on site
          </p>
        </div>
        <div className="flex items-center gap-3">
          <input
            type="date"
            value={date}
            max={todayStr()}
            onChange={(e) => setDate(e.target.value)}
            className="rounded border border-graphite-700 bg-graphite-850 px-3 py-2 font-mono text-xs text-bone-100 outline-none focus:border-safety-500"
          />
          <button
            onClick={() => setDate(todayStr())}
            className="rounded border border-graphite-700 px-4 py-2 font-display text-xs uppercase tracking-wider text-steel-300 hover:bg-graphite-800"
          >
            Today
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-lg border border-graphite-800">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-graphite-800 bg-graphite-900">
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Worker
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Assignment
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Check In
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Check Out
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Duration
              </th>
              <th className="px-4 py-3 font-display text-xs uppercase tracking-wider text-steel-400">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {loading && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center font-mono text-xs text-steel-400">
                  Loading attendance…
                </td>
              </tr>
            )}
            {!loading && records.length === 0 && (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center font-mono text-xs text-steel-400">
                  No attendance recorded for {date}.
                </td>
              </tr>
            )}
            {records.map((r) => (
              <tr key={r.id} className="border-b border-graphite-800 bg-graphite-900/40">
                <td className="px-4 py-3">
                  <p className="text-sm text-bone-100">{r.worker_name}</p>
                  <p className="font-mono text-[11px] text-steel-400">
                    {r.worker_id} · {r.role || "—"} · {r.site || "—"}
                  </p>
                </td>
                <td className="px-4 py-3 text-sm text-bone-200">{r.assignment || "—"}</td>
                <td className="px-4 py-3 font-mono text-xs text-bone-200">{formatTime(r.check_in)}</td>
                <td className="px-4 py-3 font-mono text-xs text-bone-200">{formatTime(r.check_out)}</td>
                <td className="px-4 py-3 font-mono text-xs text-bone-200">
                  {hoursBetween(r.check_in, r.check_out)}
                </td>
                <td className="px-4 py-3">
                  <span
                    className={[
                      "rounded px-2 py-1 font-mono text-[11px] uppercase tracking-wide",
                      r.check_out
                        ? "bg-graphite-800 text-steel-300"
                        : "bg-gate-green/10 text-gate-green",
                    ].join(" ")}
                  >
                    {r.check_out ? "Departed" : "On Site"}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
