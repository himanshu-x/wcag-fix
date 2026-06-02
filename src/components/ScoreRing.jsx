export default function ScoreRing({ score, size = 56 }) {
  const s = Number.isFinite(score) ? Math.max(0, Math.min(100, score)) : 0;
  const r = size / 2 - 5;
  const circ = 2 * Math.PI * r;
  const dash = (s / 100) * circ;
  const color = s >= 80 ? "var(--color-ok)" : s >= 50 ? "var(--color-warn)" : "var(--color-err)";

  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }} role="img" aria-label={`Accessibility score: ${s} out of 100`}>
      <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--color-border)" strokeWidth={4} />
      <circle
        cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={4}
        strokeDasharray={`${dash} ${circ}`} strokeLinecap="round"
        style={{ transition: "stroke-dasharray 1s ease" }}
      />
      <text
        x={size / 2} y={size / 2 + 1} textAnchor="middle" dominantBaseline="middle"
        style={{
          transform: "rotate(90deg)", transformOrigin: `${size / 2}px ${size / 2}px`,
          fill: color, fontSize: size > 48 ? 14 : 11, fontWeight: 700, fontFamily: "var(--font-family-mono)",
        }}
      >
        {s}
      </text>
    </svg>
  );
}
