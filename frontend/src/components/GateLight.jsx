const STATES = {
  idle: {
    label: "Standing By",
    ring: "border-graphite-700",
    glow: "shadow-none",
    dot: "bg-graphite-700",
    text: "text-steel-400",
  },
  scanning: {
    label: "Scanning",
    ring: "border-caution-400",
    glow: "shadow-[0_0_30px_8px_rgba(255,194,51,0.25)]",
    dot: "bg-caution-400 animate-pulse",
    text: "text-caution-400",
  },
  GRANTED: {
    label: "Access Granted",
    ring: "border-gate-green",
    glow: "shadow-[0_0_40px_10px_rgba(52,211,153,0.35)]",
    dot: "bg-gate-green",
    text: "text-gate-green",
  },
  DENIED: {
    label: "Access Denied",
    ring: "border-gate-red",
    glow: "shadow-[0_0_40px_10px_rgba(242,84,91,0.35)]",
    dot: "bg-gate-red",
    text: "text-gate-red",
  },
  UNRECOGNIZED: {
    label: "Unrecognized",
    ring: "border-gate-red",
    glow: "shadow-[0_0_40px_10px_rgba(242,84,91,0.35)]",
    dot: "bg-gate-red",
    text: "text-gate-red",
  },
  NO_FACE: {
    label: "No Face Detected",
    ring: "border-gate-amber",
    glow: "shadow-[0_0_30px_8px_rgba(255,194,51,0.25)]",
    dot: "bg-gate-amber",
    text: "text-gate-amber",
  },
};

export default function GateLight({ status = "idle" }) {
  const s = STATES[status] || STATES.idle;

  return (
    <div className="flex flex-col items-center gap-4">
      <div
        key={status}
        className={[
          "relative flex h-32 w-32 items-center justify-center rounded-full border-4 bg-graphite-900 transition-all duration-300",
          s.ring,
          s.glow,
        ].join(" ")}
      >
        {/* bezel ring, like a physical signal lamp housing */}
        <div className="absolute inset-1.5 rounded-full border border-graphite-700" />
        <div className={["h-14 w-14 rounded-full", s.dot].join(" ")} />
      </div>
      <div className="text-center">
        <p className={["font-display text-base uppercase tracking-wider", s.text].join(" ")}>
          {s.label}
        </p>
      </div>
    </div>
  );
}
