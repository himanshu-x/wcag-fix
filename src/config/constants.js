/* ─── SEVERITY CONFIG ─── */
export const SEV = {
  critical: { color: "var(--danger)",  bg: "var(--danger-dim)",  label: "CRITICAL" },
  serious:  { color: "var(--accent-text)", bg: "var(--accent-dim)", label: "SERIOUS"  },
  moderate: { color: "var(--muted)",   bg: "var(--bg-2)",        label: "MODERATE" },
  minor:    { color: "var(--dim)",     bg: "var(--bg-2)",        label: "MINOR"    },
};

/* ─── AGENT STEPS ─── */
export const AGENT_STEPS = [
  { id: "parse",    label: "Parsing AST",            sub: "Building syntax tree"     },
  { id: "wcag",     label: "WCAG rule engine",        sub: "Checking 24 rules"        },
  { id: "axe",      label: "Accessibility tree scan", sub: "DOM structure analysis"    },
  { id: "contrast", label: "Contrast analysis",       sub: "Color ratio calculation"   },
  { id: "keyboard", label: "Keyboard audit",          sub: "Tab order & focus traps"   },
  { id: "roles",    label: "ARIA validation",         sub: "Landmark & widget roles"   },
  { id: "report",   label: "Generating report",       sub: "Scoring & prioritizing"    },
];

/* ─── FILE TYPE COLORS (subtle, monochrome-leaning) ─── */
const EXT_COLOR = {
  tsx: "#a5b4fc", jsx: "#a5b4fc", ts: "#818cf8", js: "#818cf8",
  html: "#94a3b8", css: "#94a3b8", vue: "#94a3b8", default: "#64748b",
};

export function extColor(name) {
  const e = name.split(".").pop();
  return EXT_COLOR[e] || EXT_COLOR.default;
}

/* ─── AGENT THOUGHTS ─── */
export const THOUGHTS = [
  "Analyzing component tree for ARIA role mismatches…",
  "Running contrast ratio checks against WCAG 1.4.3…",
  "Checking keyboard navigation paths…",
  "Auditing heading hierarchy for screen reader flow…",
  "Validating focus management in modal components…",
  "Cross-referencing axe-core rule set…",
  "Building accessibility tree representation…",
  "Scanning for interactive elements without focus…",
  "Checking form error associations…",
];

/* ─── THEME (CSS variable references for inline styles) ─── */
export const C = {
  bg0: "var(--bg-0)",
  bg1: "var(--bg-1)",
  bg2: "var(--bg-2)",
  bg3: "var(--bg-3)",
  border: "var(--border)",
  accent: "var(--accent)",
  accentDim: "var(--accent-dim)",
  accentText: "var(--accent-text)",
  text: "var(--text)",
  muted: "var(--muted)",
  dim: "var(--dim)",
  success: "var(--success)",
  danger: "var(--danger)",
  warn: "var(--warn)",
};
