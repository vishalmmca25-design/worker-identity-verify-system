import { useState, useEffect } from "react";
import { NavLink } from "react-router-dom";
import { getHealth } from "../lib/api";

const navItems = [
  { to: "/", label: "Gate", end: true },
  { to: "/roster", label: "Roster" },
  { to: "/attendance", label: "Attendance" },
  { to: "/log", label: "Log" },
];

const BACKEND_LABEL = {
  arcface: "ArcFace (deep learning)",
  lbph: "LBPH (classical)",
};

export default function Sidebar() {
  const [backend, setBackend] = useState(null);

  useEffect(() => {
    getHealth()
      .then((h) => setBackend(h.face_backend))
      .catch(() => setBackend(null));
  }, []);

  return (
    <aside className="flex h-full w-56 flex-col border-r border-graphite-800 bg-graphite-900">
      <div className="border-b border-graphite-800 px-5 py-6">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-safety-500 shadow-[0_0_8px_2px_rgba(255,106,26,0.6)]" />
          <span className="font-display text-lg uppercase tracking-wide text-bone-100">
            Gate Control
          </span>
        </div>
        <p className="mt-1 font-mono text-[11px] text-steel-400">
          Face verification · v2
        </p>
        {backend && (
          <div className="mt-2 inline-block rounded bg-graphite-800 px-2 py-1 font-mono text-[10px] uppercase tracking-wide text-safety-400">
            {BACKEND_LABEL[backend] || backend}
          </div>
        )}
      </div>

      <nav className="flex flex-col gap-1 px-3 py-4">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.end}
            className={({ isActive }) =>
              [
                "rounded px-3 py-2 font-display text-sm uppercase tracking-wider transition-colors",
                isActive
                  ? "bg-safety-500/10 text-safety-400 border-l-2 border-safety-500"
                  : "text-steel-300 hover:bg-graphite-800 hover:text-bone-100 border-l-2 border-transparent",
              ].join(" ")
            }
          >
            {item.label}
          </NavLink>
        ))}
      </nav>

      <div className="mt-auto border-t border-graphite-800 px-5 py-4">
        <p className="font-mono text-[10px] leading-relaxed text-steel-400">
          Identification is face-only.
          <br />
          No badge or QR scan required.
        </p>
      </div>
    </aside>
  );
}
