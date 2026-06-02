import { useState } from "react";

export default function DiffView({ original, fixed }) {
  const [mode, setMode] = useState("split");
  const oLines = (original || "").split("\n");
  const fLines = (fixed || "").split("\n");
  const max = Math.max(oLines.length, fLines.length);
  const changedCount = fLines.filter((l, i) => l !== oLines[i]).length;

  const Line = ({ num, text, changed, side }) => (
    <div className={`flex gap-2 px-2 py-px border-l-2 font-mono ${
      changed
        ? side === "new"
          ? "bg-ok-dim border-ok"
          : "bg-err-dim border-err"
        : "border-transparent"
    }`}>
      <span className="text-dim min-w-[32px] text-right select-none text-[13px] leading-relaxed">{num}</span>
      <span className={`whitespace-pre-wrap break-all text-[13px] leading-relaxed ${
        changed
          ? side === "new" ? "text-ok" : "text-err"
          : "text-muted"
      }`}>
        {text || " "}
      </span>
    </div>
  );

  return (
    <div className="flex flex-col h-full gap-2">
      {/* Controls bar */}
      <div className="flex items-center gap-2">
        {["split", "unified"].map((m) => (
          <button key={m} onClick={() => setMode(m)}
            className={`px-3 py-1 rounded-md text-xs font-medium border transition ${
              mode === m
                ? "border-accent bg-accent-dim text-accent-text"
                : "border-border text-muted hover:text-white hover:border-accent/50"
            }`}>
            {m}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted">
          <span className="text-accent-text font-semibold">{changedCount}</span> lines changed
        </span>
      </div>

      {mode === "split" ? (
        <div className="grid grid-cols-2 gap-2 flex-1 overflow-hidden min-h-0">
          {[["BEFORE", oLines, fLines, "old"], ["AFTER", fLines, oLines, "new"]].map(([label, lines, comp, side]) => (
            <div key={label} className="bg-bg-0 rounded-lg border border-border overflow-auto">
              <div className={`sticky top-0 z-10 px-3 py-1.5 text-[11px] font-bold tracking-widest border-b border-border ${
                side === "old" ? "text-err bg-err-dim" : "text-ok bg-ok-dim"
              }`}>
                {label}
              </div>
              <div className="py-1">
                {Array.from({ length: max }, (_, i) => (
                  <Line key={i} num={i + 1} text={lines[i] || ""} changed={lines[i] !== comp[i]} side={side} />
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-bg-0 rounded-lg border border-border overflow-auto flex-1 py-1">
          {Array.from({ length: max }, (_, i) => {
            const same = oLines[i] === fLines[i];
            if (same) return <Line key={i} num={i + 1} text={oLines[i]} changed={false} side="same" />;
            return (
              <div key={i}>
                {oLines[i] !== undefined && <Line num={i + 1} text={"- " + oLines[i]} changed side="old" />}
                {fLines[i] !== undefined && <Line num={i + 1} text={"+ " + fLines[i]} changed side="new" />}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
