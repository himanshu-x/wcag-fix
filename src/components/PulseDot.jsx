export default function PulseDot({ color = "#7c3aed" }) {
  return (
    <span style={{ position: "relative", display: "inline-flex", width: 8, height: 8 }}>
      <span
        style={{
          position: "absolute", inset: 0, borderRadius: "50%",
          background: color, opacity: 0.4,
          animation: "ping 1.2s cubic-bezier(0,0,0.2,1) infinite",
        }}
      />
      <span style={{ position: "relative", borderRadius: "50%", width: 8, height: 8, background: color }} />
    </span>
  );
}
