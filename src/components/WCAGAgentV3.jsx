import { useState, useRef, useCallback, useEffect } from "react";
import JSZip from "jszip";
import { SAMPLE } from "../data/sample";
import { RULES, EXPLAIN } from "../engine/rules.v3";
import { detect } from "../engine/detect.v3";
import { applyFix } from "../engine/fix.v3";
import { saveSession, loadSession, clearSession, save, load } from "../engine/persist";
import { agentScan } from "../engine/agent";
import { PRESETS } from "../engine/ai";
import DiffView from "./DiffView";
import ScoreRing from "./ScoreRing";

/* severity config */
const SEV = {
  critical: { color: "text-err",   bg: "bg-err-dim",  border: "border-err",  label: "CRITICAL" },
  serious:  { color: "text-accent-text", bg: "bg-accent-dim", border: "border-accent", label: "SERIOUS" },
  moderate: { color: "text-muted", bg: "bg-bg-2",     border: "border-muted", label: "MODERATE" },
  minor:    { color: "text-dim",   bg: "bg-bg-2",     border: "border-dim",   label: "MINOR" },
};

const EXT_COLOR = { tsx: "#a5b4fc", jsx: "#a5b4fc", ts: "#818cf8", js: "#818cf8", html: "#94a3b8", css: "#94a3b8", vue: "#94a3b8" };
const extColor = (n) => EXT_COLOR[n.split(".").pop()] || "#64748b";

const AGENT_STEPS = [
  { id: "parse",    label: "Parsing AST",            sub: "Building syntax tree" },
  { id: "wcag",     label: "WCAG rule engine",        sub: "Checking 26 rules" },
  { id: "contrast", label: "Contrast analysis",       sub: "WCAG 2.1 ratio calculation" },
  { id: "labels",   label: "Label association",        sub: "for/id + wrapping + aria" },
  { id: "keyboard", label: "Keyboard audit",          sub: "Tab order & focus traps" },
  { id: "roles",    label: "ARIA validation",         sub: "Landmarks & widget roles" },
  { id: "report",   label: "Generating report",       sub: "Scoring & prioritizing" },
];

const THOUGHTS = [
  "Analyzing component tree for ARIA role mismatches…",
  "Computing contrast ratios against WCAG 1.4.3…",
  "Checking keyboard navigation paths…",
  "Auditing heading hierarchy for screen reader flow…",
  "Validating focus management in modal components…",
  "Scanning for interactive elements without focus…",
  "Verifying label associations for form inputs…",
  "Checking ARIA landmark coverage…",
];

const SKIP_DIRS = /^(node_modules|\.git|\.next|\.nuxt|dist|build|coverage|__pycache__|\.cache|\.turbo|\.vercel|vendor|bower_components|__tests__|__mocks__)$/;
const SCAN_EXT = /\.(tsx?|jsx?|html?)$/;
const TEST_FILE = /(\.test\.|_test\.|\btest_|\.spec\.|_spec\.|\bspec_)/i;

export default function WCAGAgent() {
  /* ─── state ─── */
  const [files, setFiles]               = useState(() => load("files", {}));
  const [activeFile, setActiveFile]     = useState(null);
  const [phase, setPhase]               = useState(() => Object.keys(load("files", {})).length ? "idle" : "landing");
  const _hasFiles                       = Object.keys(load("files", {})).length > 0;
  const [issues, setIssues]             = useState(() => _hasFiles ? load("issues", {}) : {});
  const [fixes, setFixes]               = useState(() => _hasFiles ? load("fixes", {}) : {});
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [focusFile, setFocusFile]       = useState(null);
  const [logs, setLogs]                 = useState([]);
  const [scanStep, setScanStep]         = useState(-1);
  const [scanPct, setScanPct]           = useState(0);
  const [fixPct, setFixPct]             = useState(0);
  const [activeTab, setActiveTab]       = useState("files");
  const [isDrag, setIsDrag]             = useState(false);
  const [selectedIds, setSelectedIds]   = useState(new Set());
  const [agentThought, setAgentThought] = useState("");
  const [showUpload, setShowUpload]     = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null);
  const [editingFile, setEditingFile]   = useState(null);
  const [editCode, setEditCode]         = useState("");
  const [theme, setTheme]               = useState(() => load("theme", "dark"));
  const [scanError, setScanError]       = useState(null);
  const [enabledRules, setEnabledRules] = useState(() => load("enabledRules", Object.fromEntries(Object.keys(RULES).map((k) => [k, true]))));
  const [aiConfig, setAiConfig]         = useState(() => {
    const saved = load("aiConfig", { provider: "openai", baseUrl: PRESETS.openai.baseUrl, model: PRESETS.openai.models[0] });
    return { ...saved, apiKey: "" };
  });
  const [scanMode, setScanMode]         = useState(() => load("scanMode", "fast"));

  const scanAbortRef   = useRef(null);
  const fileInputRef   = useRef(null);
  const folderInputRef = useRef(null);
  const logRef         = useRef(null);

  /* ─── persist ─── */
  useEffect(() => {
    if (Object.keys(files).length) { save("files", files); }
    else { save("files", {}); setIssues({}); setFixes({}); setSelectedIds(new Set()); }
  }, [files]);
  useEffect(() => { save("issues", issues); }, [issues]);
  useEffect(() => { save("fixes", fixes); }, [fixes]);
  useEffect(() => { save("enabledRules", enabledRules); }, [enabledRules]);
  useEffect(() => { const { apiKey, ...rest } = aiConfig; save("aiConfig", rest); }, [aiConfig]);
  useEffect(() => { save("scanMode", scanMode); }, [scanMode]);
  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    save("theme", theme);
  }, [theme]);

  /* ─── helpers ─── */
  const toggleTheme = useCallback(() => setTheme((t) => (t === "dark" ? "light" : "dark")), []);

  const addLog = useCallback((msg, type = "info") => {
    setLogs((p) => [
      ...p.slice(-120),
      { msg, type, t: new Date().toLocaleTimeString("en", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }) },
    ]);
    setTimeout(() => logRef.current?.scrollTo(0, 9999), 30);
  }, []);

  const loadFiles = useCallback((newFiles) => {
    setFiles((p) => ({ ...p, ...newFiles }));
    const keys = Object.keys(newFiles);
    setActiveFile(keys[0]);
    setFocusFile(keys[0]);
    setPhase("idle");
    setScanError(null);
    if (keys.length <= 20) {
      keys.forEach((f) => addLog(`✦ Loaded  ${f}`, "success"));
    } else {
      addLog(`✦ Loaded ${keys.length} files`, "success");
    }
  }, [addLog]);

  /* ─── file reading ─── */
  const readEntry = useCallback((entry, basePath = "") => {
    return new Promise((resolve) => {
      if (entry.isFile) {
        entry.file((f) => {
          if (SCAN_EXT.test(f.name) && !TEST_FILE.test(f.name)) {
            const r = new FileReader();
            r.onload = (ev) => resolve({ [(basePath ? basePath + "/" : "") + f.name]: ev.target.result });
            r.readAsText(f);
          } else resolve({});
        });
      } else if (entry.isDirectory) {
        if (SKIP_DIRS.test(entry.name)) return resolve({});
        const dirReader = entry.createReader();
        const allEntries = [];
        const readBatch = () => {
          dirReader.readEntries((entries) => {
            if (!entries.length) {
              Promise.all(allEntries.map((e) => readEntry(e, (basePath ? basePath + "/" : "") + entry.name)))
                .then((results) => resolve(Object.assign({}, ...results)));
            } else {
              allEntries.push(...entries);
              readBatch();
            }
          });
        };
        readBatch();
      } else resolve({});
    });
  }, []);

  const readFilesBatched = useCallback((items, getPath) => {
    return new Promise((resolve) => {
      const loaded = {};
      let idx = 0;
      const total = items.length;
      const BATCH = 50;
      const nextBatch = () => {
        if (idx >= total) { setUploadProgress(null); resolve(loaded); return; }
        const end = Math.min(idx + BATCH, total);
        let batchDone = 0;
        const batchSize = end - idx;
        for (let i = idx; i < end; i++) {
          const f = items[i];
          const r = new FileReader();
          r.onload = (ev) => {
            loaded[getPath(f)] = ev.target.result;
            batchDone++;
            setUploadProgress({ loaded: idx + batchDone, total });
            if (batchDone === batchSize) { idx = end; setTimeout(nextBatch, 0); }
          };
          r.onerror = () => { batchDone++; if (batchDone === batchSize) { idx = end; setTimeout(nextBatch, 0); } };
          r.readAsText(f);
        }
      };
      setUploadProgress({ loaded: 0, total });
      nextBatch();
    });
  }, []);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setIsDrag(false);
    const dtItems = Array.from(e.dataTransfer.items || []);
    const entries = dtItems.map((i) => i.webkitGetAsEntry?.()).filter(Boolean);
    if (entries.length) {
      setUploadProgress({ loaded: 0, total: entries.length });
      Promise.all(entries.map((entry) => readEntry(entry)))
        .then((results) => {
          const loaded = Object.assign({}, ...results);
          setUploadProgress(null);
          if (Object.keys(loaded).length) loadFiles(loaded);
        });
      return;
    }
    const items = Array.from(e.dataTransfer.files).filter((f) => SCAN_EXT.test(f.name) && !TEST_FILE.test(f.name));
    if (!items.length) return;
    readFilesBatched(items, (f) => f.name).then((loaded) => { if (Object.keys(loaded).length) loadFiles(loaded); });
  }, [loadFiles, readEntry, readFilesBatched]);

  const handleFileInput = useCallback((e) => {
    const SKIP_PATH = /(^|\/)(node_modules|\.git|\.next|dist|build|coverage|\.cache|vendor|bower_components)(\/|$)/;
    const items = Array.from(e.target.files).filter((f) => {
      const path = f.webkitRelativePath || f.name;
      return SCAN_EXT.test(f.name) && !TEST_FILE.test(f.name) && !SKIP_PATH.test(path);
    });
    if (!items.length) return;
    readFilesBatched(items, (f) => f.webkitRelativePath || f.name).then((loaded) => {
      if (Object.keys(loaded).length) loadFiles(loaded);
      setShowUpload(false);
    });
    e.target.value = "";
  }, [loadFiles, readFilesBatched]);

  const deleteFile = useCallback((fname) => {
    setFiles((p) => { const n = { ...p }; delete n[fname]; return n; });
    setIssues((p) => { const n = { ...p }; delete n[fname]; return n; });
    setFixes((p) => { const n = { ...p }; delete n[fname]; return n; });
    if (activeFile === fname) setActiveFile(null);
    if (focusFile === fname) setFocusFile(null);
    addLog(`✕ Removed  ${fname}`, "warn");
  }, [activeFile, focusFile, addLog]);

  const clearAll = useCallback(() => {
    setFiles({}); setActiveFile(null); setFocusFile(null);
    setPhase("landing"); setIssues({}); setFixes({});
    setSelectedIssue(null); setLogs([]); setScanStep(-1);
    setScanPct(0); setFixPct(0); setActiveTab("files");
    setSelectedIds(new Set()); setAgentThought(""); setShowUpload(false);
    setScanError(null);
    clearSession();
  }, []);

  const startManualEdit = useCallback((fname) => {
    setEditingFile(fname);
    setEditCode(fixes[fname]?.fixed || files[fname] || "");
    setFocusFile(fname);
    setActiveFile(fname);
  }, [fixes, files]);

  const saveManualEdit = useCallback(() => {
    if (!editingFile) return;
    const stillPresent = detect(editingFile, editCode);
    setFixes((p) => ({
      ...p,
      [editingFile]: {
        ...p[editingFile],
        fixed: editCode,
        remaining: stillPresent,
        applied: [...(p[editingFile]?.applied || []), "Manual edit applied"],
      },
    }));
    addLog(`✓ Manual edit saved for ${editingFile} · ${stillPresent.length} remaining`, stillPresent.length ? "warn" : "success");
    setEditingFile(null);
    setEditCode("");
  }, [editingFile, editCode, addLog]);

  /* ─── SCAN ─── */
  const runScan = useCallback(async () => {
    setPhase("scanning"); setScanPct(0); setIssues({}); setFixes({});
    setSelectedIssue(null); setScanStep(-1); setScanError(null);
    addLog("━━━ Agent starting WCAG scan ━━━", "system");

    const abort = new AbortController();
    scanAbortRef.current = abort;

    if (scanMode === "ai") {
      /* ─── Agentic pipeline ─── */
      try {
        const results = await agentScan(
          files, aiConfig, enabledRules,
          (step) => {
            if (step.msg) addLog(`${step.icon || "·"} ${step.msg}`, step.error ? "error" : "info");
            if (step.thinking) setAgentThought(step.msg);
            else if (step.phase === "done") setAgentThought("");
            if (step.pct != null) setScanPct(step.pct);
          },
          abort.signal,
        );

        const total = Object.values(results).flat().length;
        addLog(`━━━ Scan complete · ${total} issues across ${Object.keys(results).length} files ━━━`, "success");
        setIssues(results);
        setSelectedIds(new Set(Object.values(results).flat().map((i) => i.id)));
        setPhase("results");
        if (Object.keys(results).length) { setFocusFile(Object.keys(results)[0]); setActiveTab("issues"); }
      } catch (err) {
        setScanError(err.message);
        setPhase("idle");
        addLog(`✕ Scan failed: ${err.message}`, "error");
      } finally {
        setAgentThought("");
        scanAbortRef.current = null;
      }
    } else {
      /* ─── Fast regex scan ─── */
      let thoughtIdx = 0;
      const thoughtTimer = setInterval(() => {
        setAgentThought(THOUGHTS[thoughtIdx % THOUGHTS.length]);
        thoughtIdx++;
      }, 900);

      try {
        for (let s = 0; s < AGENT_STEPS.length; s++) {
          setScanStep(s);
          addLog(`  ⟳ ${AGENT_STEPS[s].label} — ${AGENT_STEPS[s].sub}`, "info");
          await new Promise((r) => setTimeout(r, 400 + Math.random() * 200));
          setScanPct(Math.round(((s + 1) / AGENT_STEPS.length) * 100));
        }

        const allIssues = {};
        Object.keys(files).forEach((f) => {
          const found = detect(f, files[f]).filter((i) => enabledRules[i.ruleId] !== false);
          if (found.length) allIssues[f] = found;
        });
        const total = Object.values(allIssues).flat().length;
        addLog(`━━━ Scan complete · ${total} issues across ${Object.keys(allIssues).length} files ━━━`, "success");
        Object.entries(allIssues).forEach(([f, is]) => addLog(`  ${f}: ${is.length} issues`, "warn"));

        setIssues(allIssues);
        setSelectedIds(new Set(Object.values(allIssues).flat().map((i) => i.id)));
        setPhase("results");
        if (Object.keys(allIssues).length) { setFocusFile(Object.keys(allIssues)[0]); setActiveTab("issues"); }
      } catch (err) {
        setScanError(err.message);
        setPhase("idle");
        addLog(`✕ Scan failed: ${err.message}`, "error");
      } finally {
        clearInterval(thoughtTimer);
        setAgentThought("");
        scanAbortRef.current = null;
      }
    }
  }, [files, addLog, enabledRules, scanMode, aiConfig]);

  /* ─── FIX ─── */
  const runFix = useCallback(async () => {
    setPhase("fixing"); setFixPct(0);
    addLog("━━━ AI auto-fix engine activated ━━━", "system");

    try {
      const fnames = Object.keys(issues);
      const allFixes = {};
      for (let i = 0; i < fnames.length; i++) {
        const fname = fnames[i];
        const toFix = issues[fname].filter((x) => selectedIds.has(x.id));
        if (!toFix.length) continue;
        addLog(`  ⚡ Patching ${fname} · ${toFix.length} fixes`, "info");
        await new Promise((r) => setTimeout(r, 500));
        const { fixed, applied } = applyFix(files[fname], toFix);
        const norm = (s) => s.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trimEnd();
        if (!applied.length || norm(fixed) === norm(files[fname])) { setFixPct(Math.round(((i + 1) / fnames.length) * 100)); continue; }
        const stillPresent = detect(fname, fixed);
        allFixes[fname] = { original: files[fname], fixed, applied, remaining: stillPresent };
        if (stillPresent.length) {
          addLog(`    ⚠ ${stillPresent.length} need manual fix in ${fname}`, "warn");
        }
        applied.forEach((a) => addLog(`    ✓ ${a}`, "success"));
        setFixPct(Math.round(((i + 1) / fnames.length) * 100));
      }
      const total = Object.values(allFixes).flatMap((f) => f.applied).length;
      const remainCount = Object.values(allFixes).flatMap((f) => f.remaining || []).length;
      addLog(`━━━ Done · ${total} auto-fixed · ${remainCount} need manual attention ━━━`, "success");
      setFixes(allFixes);
      setPhase("done");
      if (Object.keys(allFixes).length) { setFocusFile(Object.keys(allFixes)[0]); setActiveTab("diff"); }
    } catch (err) {
      addLog(`✕ Fix failed: ${err.message}`, "error");
      setPhase("results");
    }
  }, [issues, files, selectedIds, addLog]);

  /* ─── EXPORT ─── */
  /* HTML entity escaper to prevent XSS in exported reports */
  const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const exportReport = useCallback(() => {
    const allIss = Object.values(issues).flat();
    const sevMap = {};
    allIss.forEach((i) => { const s = RULES[i.ruleId]?.sev || "minor"; sevMap[s] = (sevMap[s] || 0) + 1; });
    const sc = allIss.length === 0 ? 100 : Math.round((Object.values(fixes).flatMap((f) => f.applied).length / allIss.length) * 100);
    const fileCount = Object.keys(files).length;
    const fixedCount = Object.values(fixes).flatMap((f) => f.applied).length;
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>WCAG Compliance Report</title>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:system-ui;background:#f8fafc;color:#0f172a;padding:2rem}
.hdr{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:2rem;margin-bottom:2rem}
.score{font-size:4rem;font-weight:900;color:${sc >= 80 ? "#16a34a" : sc >= 50 ? "#d97706" : "#dc2626"}}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin:1rem 0}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:1rem;text-align:center}
.num{font-size:2rem;font-weight:700}.lbl{font-size:.75rem;color:#64748b;margin-top:4px}
.issue{border-left:3px solid;padding:.6rem 1rem;margin:.4rem 0;border-radius:0 6px 6px 0;background:#fff}
.crit{border-color:#dc2626}.ser{border-color:#4f46e5}.mod{border-color:#64748b}
h2{margin:1.5rem 0 .5rem;color:#4f46e5;font-size:.8rem;letter-spacing:2px;text-transform:uppercase}</style></head>
<body><div class="hdr"><div style="font-size:.75rem;letter-spacing:2px;color:#4f46e5;margin-bottom:.5rem">WCAG ACCESSIBILITY COMPLIANCE REPORT</div>
<div style="font-size:1.5rem;font-weight:700;margin-bottom:.25rem">BFSI Project Audit</div>
<div style="color:#64748b;font-size:.85rem">${esc(new Date().toLocaleString())} · ${fileCount} files · WCAG 2.1 AA</div>
<div class="score">${sc}</div><div style="color:#64748b">/ 100 accessibility score</div></div>
<div class="grid">${[["Issues", allIss.length], ["Fixed", fixedCount], ["Critical", sevMap.critical || 0], ["Files", Object.keys(issues).length]].map(([l, n]) => `<div class="card"><div class="num">${n}</div><div class="lbl">${esc(l)}</div></div>`).join("")}</div>
<h2>Issues Detected</h2>
${allIss.map((i) => { const r = RULES[i.ruleId] || {}; return `<div class="issue ${r.sev === "critical" ? "crit" : r.sev === "serious" ? "ser" : "mod"}">
<span style="font-weight:600">${esc(r.title || i.ruleId)}</span> <span style="color:#64748b;font-size:.8rem">${esc(i.file || "")} L${i.line}</span>
<span style="float:right;font-size:.75rem;background:#f1f5f9;padding:2px 8px;border-radius:4px;color:#4f46e5">WCAG ${esc(r.wcag)}</span>
<div style="color:#64748b;font-size:.8rem;margin-top:4px;font-family:monospace">${esc((i.snippet || "").slice(0, 80))}</div></div>`; }).join("")}
</body></html>`;
    const a = document.createElement("a");
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.href = url;
    a.download = "wcag-compliance-report.html"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    addLog("✓ Report exported", "success");
  }, [issues, fixes, files, addLog]);

  const exportFixed = useCallback(async () => {
    const zip = new JSZip();
    const norm = (s) => s.replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trimEnd();
    Object.entries(fixes).forEach(([fp, v]) => {
      if (norm(v.fixed) !== norm(v.original)) zip.file(fp, v.fixed);
    });
    if (!Object.keys(zip.files).length) { addLog("⚠ No changed files to export", "warn"); return; }
    const blob = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a");
    const url = URL.createObjectURL(blob);
    a.href = url;
    a.download = "fixed-project.zip"; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    addLog(`✓ Exported ZIP`, "success");
  }, [fixes, files, addLog]);

  /* ─── computed ─── */
  const allIssues    = Object.values(issues).flat();
  const allFixes     = Object.values(fixes).flatMap((f) => f.applied);
  const allRemaining = Object.values(fixes).flatMap((f) => f.remaining || []);
  const sevCounts    = {};
  allIssues.forEach((i) => { const s = (RULES[i.ruleId]?.sev || i.sev || "minor"); sevCounts[s] = (sevCounts[s] || 0) + 1; });
  const score        = phase === "done" ? (allIssues.length === 0 ? 100 : Math.round((allFixes.length / allIssues.length) * 100)) : null;
  const currentFix   = focusFile && fixes[focusFile];
  const exp          = selectedIssue && (EXPLAIN[selectedIssue.ruleId] || (selectedIssue.source === "ai" ? {
    why: selectedIssue.explanation || "AI-detected accessibility issue.",
    fix: selectedIssue.suggestedFix || "See AI suggestion.",
    sr: "Depends on the specific issue.",
    kb: "Depends on the specific issue.",
  } : null));
  const rule         = selectedIssue && (RULES[selectedIssue.ruleId] || { title: selectedIssue.title, sev: selectedIssue.sev, wcag: selectedIssue.wcag, cat: selectedIssue.cat || "AI" });

  /* ═══ LANDING ═══ */
  if (phase === "landing") return (
    <div className="relative flex flex-col items-center justify-center h-screen bg-bg-0 text-white overflow-hidden"
      onDrop={handleDrop} onDragOver={(e) => { e.preventDefault(); setIsDrag(true); }} onDragLeave={() => setIsDrag(false)}>

      {/* Background decorative orbs */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute -top-32 -left-32 w-[500px] h-[500px] rounded-full bg-accent/8 blur-[120px]" />
        <div className="absolute -bottom-40 -right-40 w-[600px] h-[600px] rounded-full bg-indigo-500/6 blur-[150px]" />
        <div className="absolute top-1/3 left-1/2 -translate-x-1/2 w-[300px] h-[300px] rounded-full bg-purple-500/5 blur-[100px]" />
      </div>

      {/* Theme toggle */}
      <button onClick={toggleTheme} className="absolute top-6 right-6 px-3.5 py-2 rounded-xl bg-white/5 backdrop-blur-sm border border-white/10 text-muted text-xs hover:text-white hover:bg-white/10 transition-all z-10" aria-label="Toggle theme">
        {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
      </button>

      {/* Hero */}
      <div className="relative text-center z-10 mb-10">
        {/* Icon */}
        <div className="mx-auto mb-6 w-20 h-20 rounded-2xl bg-gradient-to-br from-accent via-indigo-500 to-purple-600 flex items-center justify-center shadow-2xl shadow-accent/30 ring-1 ring-white/10">
          <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="4.5" r="2.5" />
            <path d="M12 7v5" />
            <path d="M9 12l-3 7h2l2-4" />
            <path d="M15 12l3 7h-2l-2-4" />
            <path d="M8 17h8" />
          </svg>
        </div>
        <h1 className="text-4xl font-bold tracking-tight" style={{ fontFamily: "'Inter', 'SF Pro Display', system-ui, sans-serif" }}>
          WCAG <span className="bg-gradient-to-r from-accent-text via-indigo-400 to-purple-400 bg-clip-text text-transparent">BusinessNext</span>
        </h1>
        <p className="text-muted text-sm mt-3 max-w-sm mx-auto leading-relaxed" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
          AI-powered accessibility compliance engine for enterprise applications
        </p>
      </div>

      {/* Feature cards */}
      <div className="relative z-10 flex gap-4 mb-10">
        {[
          { icon: "⚡", title: "Auto-Fix", desc: "AI patches 23+ issue types automatically", gradient: "from-amber-500/20 to-orange-500/20", ring: "ring-amber-500/20", iconBg: "bg-amber-500/15 text-amber-400" },
          { icon: "🔬", title: "Deep Scan", desc: "Contrast ratio, label & ARIA validation", gradient: "from-cyan-500/20 to-blue-500/20", ring: "ring-cyan-500/20", iconBg: "bg-cyan-500/15 text-cyan-400" },
          { icon: "📋", title: "Compliance", desc: "WCAG 2.1 AA audit with export report", gradient: "from-emerald-500/20 to-green-500/20", ring: "ring-emerald-500/20", iconBg: "bg-emerald-500/15 text-emerald-400" },
        ].map((f) => (
          <div key={f.title} className={`group relative bg-white/[0.03] backdrop-blur-sm border border-white/[0.06] rounded-2xl p-6 w-52 text-center hover:bg-white/[0.06] hover:border-white/[0.12] transition-all duration-300 cursor-default`}>
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-b opacity-0 group-hover:opacity-100 transition-opacity duration-300" style={{ background: 'linear-gradient(to bottom, rgba(99,102,241,0.04), transparent)' }} />
            <div className={`relative mx-auto w-12 h-12 rounded-xl ${f.iconBg} flex items-center justify-center text-xl mb-4 ring-1 ${f.ring} group-hover:scale-110 transition-transform duration-300`}>
              {f.icon}
            </div>
            <div className="relative text-sm font-semibold text-white mb-1.5" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>{f.title}</div>
            <div className="relative text-xs text-muted leading-relaxed" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>{f.desc}</div>
          </div>
        ))}
      </div>

      {/* CTA */}
      <div className="relative z-10 flex flex-col items-center gap-3">
        <button onClick={() => loadFiles(SAMPLE)}
          className="group relative px-10 py-3.5 rounded-xl font-semibold text-sm text-white overflow-hidden transition-all duration-300 hover:-translate-y-0.5 active:translate-y-0"
          style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
          <div className="absolute inset-0 bg-gradient-to-r from-accent via-indigo-500 to-purple-600" />
          <div className="absolute inset-0 bg-gradient-to-r from-accent via-indigo-400 to-purple-500 opacity-0 group-hover:opacity-100 transition-opacity" />
          <div className="absolute inset-0 shadow-xl shadow-accent/25 group-hover:shadow-accent/40 transition-shadow" />
          <span className="relative flex items-center gap-2">▶ Load Sample Project</span>
        </button>
        <button onClick={() => { setPhase("idle"); setShowUpload(true); }}
          className="px-8 py-2.5 rounded-xl text-sm text-muted hover:text-white border border-white/10 hover:border-white/20 hover:bg-white/5 transition-all"
          style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
          Upload your own files
        </button>
      </div>

      {/* Bottom features */}
      <div className="relative z-10 flex gap-8 text-xs text-dim mt-12" style={{ fontFamily: "'Inter', system-ui, sans-serif" }}>
        {["WCAG 2.1 AA", "Contrast Calc", "Label Audit", "ARIA Check", "Keyboard Nav"].map((f) => (
          <span key={f} className="flex items-center gap-1.5">
            <span className="w-1 h-1 rounded-full bg-ok" />
            <span className="text-muted/70">{f}</span>
          </span>
        ))}
      </div>

      {/* Drag overlay */}
      {isDrag && (
        <div className="absolute inset-0 bg-accent/10 backdrop-blur-sm border-2 border-dashed border-accent rounded-2xl flex items-center justify-center z-50">
          <div className="text-accent-text text-lg font-bold">Drop files or folders here</div>
        </div>
      )}
    </div>
  );

  /* ═══ MAIN APP ═══ */
  return (
    <div className="flex h-screen bg-bg-0 font-mono text-sm text-white overflow-hidden">

      {/* ═══ SIDEBAR ═══ */}
      <aside className="w-64 bg-bg-1 border-r border-border flex flex-col shrink-0">
        {/* Brand */}
        <div className="flex items-center gap-3 px-4 py-4 border-b border-border">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-accent to-purple-600 flex items-center justify-center shadow-md shadow-accent/20 ring-1 ring-white/10">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="4.5" r="2.5" />
              <path d="M12 7v5" />
              <path d="M9 12l-3 7h2l2-4" />
              <path d="M15 12l3 7h-2l-2-4" />
            </svg>
          </div>
          <div>
            <div className="text-[13px] font-bold text-white tracking-wide">WCAG BusinessNext</div>
            <div className="text-[10px] tracking-widest text-muted">
              {phase === "done" ? <span className="text-ok font-semibold">FIXED</span>
               : phase === "scanning" ? <span className="text-accent-text animate-pulse">SCANNING…</span>
               : phase === "fixing" ? <span className="text-warn animate-pulse">FIXING…</span>
               : "READY"}
            </div>
          </div>
        </div>

        {/* Score */}
        {score !== null && (
          <div className="flex items-center gap-3 px-4 py-4 border-b border-border animate-fade-up">
            <ScoreRing score={score} size={60} />
            <div>
              <div className="text-[10px] text-muted tracking-widest mb-1">SCORE</div>
              <div className={`text-base font-bold ${score >= 80 ? "text-ok" : score >= 50 ? "text-warn" : "text-err"}`}>
                {score >= 80 ? "PASS" : score >= 50 ? "NEEDS WORK" : "FAIL"}
              </div>
              <div className="text-[11px] text-muted mt-0.5">{allFixes.length} fixes applied</div>
              {allRemaining.length > 0 && <div className="text-[11px] text-warn">{allRemaining.length} need manual</div>}
            </div>
          </div>
        )}

        {/* Severity pills */}
        {allIssues.length > 0 && (
          <div className="flex flex-wrap gap-1.5 px-4 py-3 border-b border-border">
            {Object.entries(sevCounts).map(([k, v]) => {
              const s = SEV[k];
              return s ? <span key={k} className={`${s.bg} ${s.color} text-[10px] font-semibold px-2.5 py-1 rounded-md uppercase tracking-wide`}>{v} {k.slice(0, 3)}</span> : null;
            })}
          </div>
        )}

        {/* Nav tabs */}
        <div className="px-3 pt-3 flex-1 overflow-auto">
          {[
            { id: "files",  icon: "📂", label: "Files",  badge: Object.keys(files).length },
            { id: "rules",  icon: "⚙",  label: "Rules",  badge: Object.values(enabledRules).filter(Boolean).length },
            { id: "ai",     icon: "🤖", label: "AI",     badge: scanMode === "ai" ? "ON" : null },
            { id: "issues", icon: "⚠",  label: "Issues", badge: allIssues.length },
            { id: "diff",   icon: "⟺",  label: "Diff",   badge: allFixes.length },
            ...(allRemaining.length > 0 ? [{ id: "manual", icon: "✎", label: "Manual Fix", badge: allRemaining.length }] : []),
          ].map((t) => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`flex items-center gap-2.5 w-full px-3 py-2.5 rounded-lg mb-1 text-left text-xs transition border-l-2 ${
                activeTab === t.id
                  ? "bg-accent-dim border-accent text-accent-text font-semibold"
                  : "border-transparent text-muted hover:text-white hover:bg-bg-2"
              }`}>
              <span className="text-sm">{t.icon}</span>
              <span className="flex-1">{t.label}</span>
              {t.badge > 0 && <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${activeTab === t.id ? "bg-accent/20 text-accent-text" : "bg-bg-2 text-muted"}`}>{t.badge}</span>}
            </button>
          ))}
        </div>

        {/* Bottom actions */}
        <div className="flex flex-col gap-1.5 p-3 border-t border-border mt-auto">
          <button onClick={toggleTheme} className="flex items-center gap-2 px-3 py-2 rounded-lg text-xs text-muted hover:text-white hover:bg-bg-2 transition" aria-label="Toggle theme">
            <span>{theme === "dark" ? "☀️" : "🌙"}</span>
            <span className="flex-1 text-left">{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>
          {phase === "done" && (
            <>
              <button onClick={exportReport} className="px-3 py-2.5 rounded-lg text-xs font-semibold bg-ok-dim text-ok hover:bg-ok/20 transition border border-ok/20">⬇ Export Report</button>
              <button onClick={exportFixed} className="px-3 py-2.5 rounded-lg text-xs font-semibold border border-border text-muted hover:text-white hover:border-accent transition">⬇ Export Fixed ZIP</button>
            </>
          )}
          <button onClick={() => setShowUpload(true)} className="px-3 py-2.5 rounded-lg text-xs font-semibold bg-accent-dim text-accent-text hover:bg-accent/20 transition border border-accent/30">＋ Upload Files</button>
          {Object.keys(files).length > 0 && (
            <button onClick={clearAll} className="px-3 py-2 rounded-lg text-xs text-dim hover:text-err hover:bg-err-dim transition">✕ Clear All</button>
          )}
        </div>
      </aside>

      {/* ═══ MAIN ═══ */}
      <div className="flex-1 flex flex-col overflow-hidden">

        {/* Topbar */}
        <div className="flex items-center h-11 px-3 border-b border-border bg-bg-1 shrink-0 gap-3">
          <div className="flex gap-px overflow-x-auto flex-1 items-center scrollbar-none">
            {Object.keys(files).map((f) => {
              const name = f.includes("/") ? f.split("/").pop() : f;
              return (
                <button key={f} onClick={() => { setActiveFile(f); setFocusFile(f); }}
                  title={f}
                  className={`flex items-center gap-1.5 px-3 py-1.5 text-xs whitespace-nowrap shrink-0 rounded-t-md transition ${
                    activeFile === f ? "bg-bg-0 text-white border-t-2 border-accent" : "text-muted hover:text-white hover:bg-bg-2/50"
                  }`}>
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ background: extColor(f) }} />
                  {name}
                  {issues[f] && <span className="bg-err/15 text-err text-[10px] font-bold px-1.5 py-px rounded-full ml-1">{issues[f].length}</span>}
                </button>
              );
            })}
          </div>

          <div className="flex gap-2 shrink-0 items-center">
            {(phase === "idle" || phase === "results" || phase === "done") && Object.keys(files).length > 0 && (
              <>
                <div className="flex bg-bg-2 rounded-md p-px text-[10px]">
                  <button onClick={() => setScanMode("fast")} className={`px-2 py-1 rounded-sm transition ${scanMode === "fast" ? "bg-bg-0 text-white" : "text-dim hover:text-muted"}`}>⚡ Fast</button>
                  <button onClick={() => setScanMode("ai")} className={`px-2 py-1 rounded-sm transition ${scanMode === "ai" ? "bg-bg-0 text-accent-text" : "text-dim hover:text-muted"}`}>🤖 AI</button>
                </div>
                <button onClick={runScan} className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-bg-2 text-white hover:bg-bg-3 transition flex items-center gap-1.5">
                  <span className="text-accent-text">{scanMode === "ai" ? "🤖" : "⟳"}</span> {scanMode === "ai" ? "AI Scan" : "Scan"}
                </button>
              </>
            )}
            {phase === "results" && allIssues.length > 0 && (
              <button onClick={runFix} className="px-5 py-2 rounded-lg text-xs font-bold text-white bg-gradient-to-r from-green-500 to-emerald-600 shadow-lg shadow-green-500/25 hover:shadow-green-500/40 hover:-translate-y-px active:translate-y-0 transition-all">
                ⚡ Auto-Fix {selectedIds.size} Issues
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex flex-1 overflow-hidden">

          {/* Left panel */}
          <div className="w-72 border-r border-border overflow-y-auto bg-bg-0 shrink-0 p-3.5">

            {/* FILES TAB */}
            {activeTab === "files" && (
              <div>
                <div className="text-[10px] font-semibold text-muted tracking-widest mb-2.5 px-1 uppercase">Project Files</div>
                {Object.keys(files).length === 0 ? (
                  <div className="text-xs text-dim text-center py-8">No files loaded</div>
                ) : Object.keys(files).map((f) => (
                  <div key={f} onClick={() => { setActiveFile(f); setFocusFile(f); }}
                    className={`group flex items-center gap-2 px-2.5 py-2 rounded-md mb-0.5 cursor-pointer transition ${
                      focusFile === f ? "bg-bg-2 border border-border" : "border border-transparent hover:bg-accent-dim"
                    }`}>
                    <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: extColor(f) }} />
                    <span className={`flex-1 text-xs truncate ${focusFile === f ? "text-white" : "text-muted"}`}>{f}</span>
                    {issues[f] && <span className="bg-err-dim text-err text-[10px] font-semibold px-1 rounded">{issues[f].length}</span>}
                    <button onClick={(e) => { e.stopPropagation(); deleteFile(f); }} className="opacity-0 group-hover:opacity-100 px-1 py-0.5 bg-err-dim text-err rounded text-[10px] transition" aria-label={`Delete ${f}`}>✕</button>
                  </div>
                ))}
                <button onClick={() => setShowUpload(true)} className="w-full mt-2 py-2 border border-dashed border-accent/40 rounded-md text-xs text-accent-text hover:bg-accent-dim transition">＋ Add files</button>
              </div>
            )}

            {/* RULES TAB */}
            {activeTab === "rules" && (
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <div className="text-[10px] font-semibold text-muted tracking-widest flex-1 uppercase px-1">Rules ({Object.values(enabledRules).filter(Boolean).length}/{Object.keys(RULES).length})</div>
                  <button onClick={() => setEnabledRules(Object.fromEntries(Object.keys(RULES).map((k) => [k, true])))} className="text-[10px] text-muted hover:text-white px-1.5 py-0.5 rounded border border-border transition">All</button>
                  <button onClick={() => setEnabledRules(Object.fromEntries(Object.keys(RULES).map((k) => [k, false])))} className="text-[10px] text-muted hover:text-white px-1.5 py-0.5 rounded border border-border transition">None</button>
                </div>
                <div className="bg-bg-0 border border-border rounded-md p-2.5 mb-3 text-[11px] text-muted leading-relaxed">
                  Toggle WCAG rules on/off. Disabled rules are skipped during scan and auto-fix.
                </div>
                {["Perceivable", "Operable", "Understandable", "Robust"].map((cat) => {
                  const catRules = Object.entries(RULES).filter(([, r]) => r.cat === cat);
                  if (!catRules.length) return null;
                  const allOn = catRules.every(([k]) => enabledRules[k] !== false);
                  return (
                    <div key={cat} className="mb-3">
                      <div className="flex items-center gap-2 mb-1.5 px-1">
                        <button
                          onClick={() => setEnabledRules((prev) => {
                            const next = { ...prev };
                            catRules.forEach(([k]) => { next[k] = !allOn; });
                            return next;
                          })}
                          className="text-[10px] text-accent-text hover:underline"
                        >{allOn ? "deselect" : "select"}</button>
                        <span className="text-[10px] font-bold text-accent-text tracking-widest uppercase flex-1">{cat}</span>
                      </div>
                      {catRules.map(([ruleId, rule]) => {
                        const enabled = enabledRules[ruleId] !== false;
                        const sv = SEV[rule.sev] || SEV.minor;
                        return (
                          <label key={ruleId}
                            className={`flex items-start gap-2 px-2.5 py-2 rounded-md mb-0.5 cursor-pointer transition border ${
                              enabled ? "border-transparent hover:bg-accent-dim" : "border-transparent opacity-50 hover:opacity-70"
                            }`}>
                            <input type="checkbox" checked={enabled}
                              onChange={() => setEnabledRules((prev) => ({ ...prev, [ruleId]: !enabled }))}
                              className="w-3.5 h-3.5 accent-accent shrink-0 rounded mt-0.5" />
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-1.5 mb-0.5">
                                <span className={`${sv.bg} ${sv.color} text-[9px] font-semibold px-1.5 py-px rounded uppercase`}>{sv.label}</span>
                                <span title={rule.title} className="text-xs text-white truncate">{rule.title}</span>
                              </div>
                              <div className="text-[10px] text-dim">WCAG {rule.wcag} · {ruleId}</div>
                            </div>
                          </label>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* AI TAB */}
            {activeTab === "ai" && (
              <div>
                <div className="text-[10px] font-semibold text-muted tracking-widest mb-3 px-1 uppercase">AI Configuration</div>

                {/* Scan Mode Toggle */}
                <div className="mb-4">
                  <div className="text-[10px] text-muted mb-1.5 px-1">Scan Mode</div>
                  <div className="flex bg-bg-2 rounded-lg p-0.5">
                    <button onClick={() => setScanMode("fast")}
                      className={`flex-1 py-2 rounded-md text-xs font-semibold transition ${scanMode === "fast" ? "bg-bg-0 text-white shadow" : "text-muted hover:text-white"}`}>
                      ⚡ Fast (Rules)
                    </button>
                    <button onClick={() => setScanMode("ai")}
                      className={`flex-1 py-2 rounded-md text-xs font-semibold transition ${scanMode === "ai" ? "bg-bg-0 text-accent-text shadow" : "text-muted hover:text-white"}`}>
                      🤖 AI Agent
                    </button>
                  </div>
                </div>

                {/* AI Settings */}
                <div className={scanMode !== "ai" ? "opacity-40 pointer-events-none" : ""}>
                  {/* Provider preset */}
                  <div className="mb-3">
                    <div className="text-[10px] text-muted mb-1.5 px-1">Provider</div>
                    <div className="flex flex-wrap gap-1">
                      {Object.entries(PRESETS).map(([key, preset]) => (
                        <button key={key}
                          onClick={() => setAiConfig((prev) => ({ ...prev, provider: key, baseUrl: preset.baseUrl, model: preset.models[0] || prev.model, needsKey: preset.needsKey }))}
                          className={`px-2 py-1 rounded text-[10px] font-semibold border transition ${
                            aiConfig.provider === key ? "bg-accent-dim text-accent-text border-accent" : "border-border text-muted hover:text-white"
                          }`}>
                          {preset.name}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* API Key */}
                  {PRESETS[aiConfig.provider]?.needsKey !== false && (
                    <div className="mb-3">
                      <div className="text-[10px] text-muted mb-1.5 px-1">API Key <span className="text-dim">(memory only)</span></div>
                      <input type="password" value={aiConfig.apiKey || ""}
                        onChange={(e) => setAiConfig((prev) => ({ ...prev, apiKey: e.target.value }))}
                        placeholder="sk-…"
                        className="w-full px-2.5 py-2 bg-bg-0 border border-border rounded-md text-xs text-white placeholder:text-dim outline-none focus:border-accent transition" />
                    </div>
                  )}

                  {/* Base URL */}
                  <div className="mb-3">
                    <div className="text-[10px] text-muted mb-1.5 px-1">Base URL</div>
                    <input type="text" value={aiConfig.baseUrl || ""}
                      onChange={(e) => setAiConfig((prev) => ({ ...prev, baseUrl: e.target.value }))}
                      placeholder="https://api.openai.com/v1"
                      className="w-full px-2.5 py-2 bg-bg-0 border border-border rounded-md text-xs text-white placeholder:text-dim outline-none focus:border-accent transition font-mono" />
                  </div>

                  {/* Model */}
                  <div className="mb-3">
                    <div className="text-[10px] text-muted mb-1.5 px-1">Model</div>
                    {PRESETS[aiConfig.provider]?.models.length > 0 && (
                      <div className="flex flex-wrap gap-1 mb-1.5">
                        {PRESETS[aiConfig.provider].models.map((m) => (
                          <button key={m} onClick={() => setAiConfig((prev) => ({ ...prev, model: m }))}
                            className={`px-2 py-1 rounded text-[10px] border transition ${
                              aiConfig.model === m ? "bg-accent-dim text-accent-text border-accent" : "border-border text-muted hover:text-white"
                            }`}>
                            {m}
                          </button>
                        ))}
                      </div>
                    )}
                    <input type="text" value={aiConfig.model || ""}
                      onChange={(e) => setAiConfig((prev) => ({ ...prev, model: e.target.value }))}
                      placeholder="model name"
                      className="w-full px-2.5 py-2 bg-bg-0 border border-border rounded-md text-xs text-white placeholder:text-dim outline-none focus:border-accent transition font-mono" />
                  </div>

                  {/* How it works */}
                  <div className="bg-bg-0 border border-border rounded-md p-2.5 text-[11px] text-muted leading-relaxed">
                    <div className="text-accent-text font-semibold mb-1">How it works</div>
                    <div className="mb-1.5">The AI Agent runs a <strong className="text-white">two-phase pipeline</strong>:</div>
                    <div className="flex items-start gap-2 mb-1">
                      <span className="text-[10px] text-ok shrink-0 mt-px">1.</span>
                      <span><strong className="text-white">Rule engine</strong> — fast regex-based WCAG checks (26 rules)</span>
                    </div>
                    <div className="flex items-start gap-2 mb-1.5">
                      <span className="text-[10px] text-ok shrink-0 mt-px">2.</span>
                      <span><strong className="text-white">AI analysis</strong> — sends code to LLM for semantic analysis the regex can't catch (ARIA misuse, keyboard traps, framework patterns)</span>
                    </div>
                    <div className="text-dim text-[10px] mt-1.5 border-t border-border pt-1.5">API key is kept in memory only — never saved to disk. Supports any OpenAI-compatible API.</div>
                  </div>
                </div>
              </div>
            )}

            {/* ISSUES TAB */}
            {activeTab === "issues" && (
              <div>
                <div className="flex items-center gap-2 mb-2.5">
                  <div className="text-[10px] font-semibold text-muted tracking-widest flex-1 uppercase px-1">Issues ({allIssues.length})</div>
                  <button onClick={() => setSelectedIds(new Set(allIssues.map((i) => i.id)))} className="text-[10px] text-muted hover:text-white px-1.5 py-0.5 rounded border border-border transition">All</button>
                  <button onClick={() => setSelectedIds(new Set())} className="text-[10px] text-muted hover:text-white px-1.5 py-0.5 rounded border border-border transition">None</button>
                </div>
                {allIssues.length === 0 ? (
                  <div className="text-xs text-dim text-center py-8">
                    {Object.keys(files).length === 0 ? "Load files first" : "Run scan to detect issues"}
                  </div>
                ) : Object.entries(issues).map(([fname, fileIssues]) => (
                  <div key={fname} className="mb-3">
                    <div className="flex items-center gap-1.5 text-accent-text text-[11px] font-bold tracking-wide mb-1.5 px-1">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: extColor(fname) }} />
                      {fname}
                    </div>
                    {fileIssues.map((issue) => {
                      const r = RULES[issue.ruleId] || { title: issue.title, sev: issue.sev, wcag: issue.wcag, cat: issue.cat };
                      const sv = SEV[r.sev] || SEV.minor;
                      const sel = selectedIds.has(issue.id);
                      const active = selectedIssue?.id === issue.id;
                      return (
                        <div key={issue.id} onClick={() => { setSelectedIssue(issue); setFocusFile(fname); setActiveFile(fname); }}
                          className={`px-2.5 py-2 rounded-md mb-1 cursor-pointer transition border ${
                            active ? "bg-bg-2 border-border" : "border-transparent hover:bg-accent-dim"
                          }`}>
                          <div className="flex items-center gap-1.5 mb-1">
                            <input type="checkbox" checked={sel}
                              onChange={(e) => { e.stopPropagation(); setSelectedIds((p) => { const n = new Set(p); sel ? n.delete(issue.id) : n.add(issue.id); return n; }); }}
                              className="w-3 h-3 accent-accent shrink-0 rounded" />
                            <span className={`${sv.bg} ${sv.color} text-[9px] font-semibold px-1.5 py-px rounded uppercase`}>{sv.label}</span>
                            {issue.source === "ai" && <span className="bg-purple-500/15 text-purple-400 text-[9px] font-semibold px-1.5 py-px rounded">AI</span>}
                            <span className={`text-xs flex-1 ${active ? "text-white" : "text-muted"}`}>{r.title}</span>
                          </div>
                          <div className="text-[10px] text-dim font-mono pl-[18px]">L{issue.line} · {(issue.snippet || "").slice(0, 48)}</div>
                          <div className="text-[10px] text-dim pl-[18px]">WCAG {r.wcag}</div>
                          {issue.meta?.ratio && <div className="text-[10px] text-warn pl-[18px]">Ratio: {issue.meta.ratio}:1 (need 4.5:1)</div>}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}

            {/* DIFF TAB */}
            {activeTab === "diff" && (
              <div>
                <div className="text-[10px] font-semibold text-muted tracking-widest mb-2.5 px-1 uppercase">Fixed Files</div>
                {Object.keys(fixes).length === 0 ? (
                  <div className="text-xs text-dim text-center py-8">Run auto-fix first</div>
                ) : Object.entries(fixes).map(([fname, fix]) => (
                  <div key={fname} onClick={() => setFocusFile(fname)}
                    className={`px-2.5 py-2 rounded-md mb-1 cursor-pointer transition border ${
                      focusFile === fname ? "bg-bg-2 border-border" : "border-transparent hover:bg-accent-dim"
                    }`}>
                    <div className="flex items-center gap-1.5 mb-1">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: extColor(fname) }} />
                      <span className={`text-xs flex-1 break-all ${focusFile === fname ? "text-white" : "text-muted"}`}>{fname}</span>
                      <span className="bg-ok-dim text-ok text-[10px] font-semibold px-1.5 rounded">{fix.applied.length}</span>
                    </div>
                    {fix.applied.map((a, i) => <div key={i} className="text-[11px] text-ok pl-2.5 mb-px">✓ {a}</div>)}
                  </div>
                ))}
              </div>
            )}

            {/* MANUAL TAB */}
            {activeTab === "manual" && (
              <div>
                <div className="text-[10px] font-semibold text-warn tracking-widest mb-2.5 px-1">MANUAL FIX ({allRemaining.length})</div>
                <div className="bg-bg-0 border border-border rounded-md p-2.5 mb-3 text-[11px] text-muted leading-relaxed">
                  These issues need manual attention. Click Edit to fix the code.
                </div>
                {Object.entries(fixes).filter(([, v]) => v.remaining?.length).map(([fname, v]) => (
                  <div key={fname} className="mb-3">
                    <div className="flex items-center gap-1.5 mb-1.5">
                      <span className="w-1.5 h-1.5 rounded-full" style={{ background: extColor(fname) }} />
                      <span className="text-accent-text text-[11px] font-bold flex-1">{fname}</span>
                      <span className="bg-warn-dim text-warn text-[10px] font-semibold px-1 rounded">{v.remaining.length}</span>
                    </div>
                    {v.remaining.map((issue, i) => {
                      const r = RULES[issue.ruleId] || { title: issue.title, sev: issue.sev, wcag: issue.wcag };
                      const sv = SEV[r.sev] || SEV.minor;
                      return (
                        <div key={i} onClick={() => { setSelectedIssue(issue); setFocusFile(fname); setActiveFile(fname); }}
                          className={`px-2.5 py-2 rounded-md mb-1 cursor-pointer border-l-2 ${sv.border} ${
                            selectedIssue?.id === issue.id ? "bg-bg-3" : "hover:bg-accent-dim"
                          }`}>
                          <div className={`text-xs font-semibold ${sv.color}`}>{r.title}</div>
                          <div className="text-[10px] text-dim font-mono mt-0.5">L{issue.line} · {(issue.snippet || "").slice(0, 50)}</div>
                        </div>
                      );
                    })}
                    <button onClick={() => startManualEdit(fname)} className="w-full mt-1 py-1.5 rounded-md text-[11px] font-semibold bg-warn-dim text-warn border border-warn/20 hover:bg-warn/20 transition">
                      Edit {fname}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Center panel */}
          <div className="flex-1 flex flex-col p-3 gap-2 overflow-hidden">

            {/* SCANNING */}
            {phase === "scanning" && (
              <div className="flex flex-col flex-1 items-center justify-center gap-5">
                <div className="text-center">
                  <div className="text-4xl animate-spin mb-2">{scanMode === "ai" ? "🤖" : "⟳"}</div>
                  <div className="text-lg font-bold text-white mb-1">{scanMode === "ai" ? "AI Agent analyzing…" : "Agent scanning…"}</div>
                  <div className="text-xs text-accent-text animate-pulse min-h-[16px]">{agentThought}</div>
                </div>

                {/* Fast mode: step checklist */}
                {scanMode !== "ai" && (
                  <div className="bg-bg-1 border border-border rounded-xl p-5 w-[380px]">
                    {AGENT_STEPS.map((step, i) => {
                      const done = i < scanStep;
                      const active = i === scanStep;
                      return (
                        <div key={step.id} className={`flex items-center gap-3 py-1.5 ${i > scanStep ? "opacity-30" : ""}`}>
                          <div className={`w-6 h-6 rounded-full flex items-center justify-center border ${
                            done ? "border-ok bg-ok/10" : active ? "border-accent bg-accent-dim" : "border-border"
                          }`}>
                            {done ? <span className="text-ok text-xs">✓</span>
                             : active ? <span className="w-2 h-2 rounded-full bg-accent animate-pulse" />
                             : <span className="text-dim text-[10px]">○</span>}
                          </div>
                          <div className="flex-1">
                            <div className={`text-xs ${done ? "text-ok" : active ? "text-white font-semibold" : "text-muted"}`}>{step.label}</div>
                            <div className="text-[10px] text-dim">{step.sub}</div>
                          </div>
                          {active && <span className="text-[10px] text-accent-text animate-pulse">running</span>}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* AI mode: live agent log */}
                {scanMode === "ai" && (
                  <div className="bg-bg-1 border border-border rounded-xl p-4 w-[420px] max-h-[320px] overflow-auto">
                    <div className="text-[10px] font-bold text-muted tracking-widest mb-2 uppercase">Agent Pipeline</div>
                    {logs.slice(-12).map((e, i) => (
                      <div key={i} className={`text-[11px] font-mono leading-[1.7] ${
                        e.type === "success" ? "text-ok" : e.type === "error" ? "text-err" : e.type === "system" ? "text-accent-text font-semibold" : "text-muted"
                      }`}>
                        {e.msg}
                      </div>
                    ))}
                  </div>
                )}

                <div className="w-[380px]">
                  <div className="h-1.5 bg-bg-2 rounded-full overflow-hidden">
                    <div className="h-full bg-accent rounded-full transition-all duration-300" style={{ width: `${scanPct}%` }} />
                  </div>
                  <div className="text-xs text-muted text-right mt-1">{scanPct}%</div>
                </div>
              </div>
            )}

            {/* FIXING */}
            {phase === "fixing" && (
              <div className="flex flex-col flex-1 items-center justify-center gap-4">
                <div className="text-4xl animate-pulse">⚡</div>
                <div className="text-lg font-bold text-white">AI fixing issues…</div>
                <div className="w-[380px]">
                  <div className="h-2 bg-bg-2 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-green-500 to-emerald-500 rounded-full transition-all duration-300" style={{ width: `${fixPct}%` }} />
                  </div>
                  <div className="text-xs text-muted text-center mt-2">{fixPct}%</div>
                </div>
              </div>
            )}

            {/* CODE VIEW (idle / results) */}
            {(phase === "idle" || phase === "results") && activeFile && files[activeFile] && (
              <div className="bg-bg-1 border border-border rounded-lg flex-1 flex flex-col overflow-hidden">
                <div className="flex items-center gap-2.5 px-4 py-2.5 border-b border-border bg-bg-1">
                  <span className="w-2 h-2 rounded-full" style={{ background: extColor(activeFile) }} />
                  <span className="text-xs text-white font-medium">{activeFile}</span>
                  {issues[activeFile] && <span className="text-err text-[11px] ml-auto font-semibold">⚠ {issues[activeFile].length} issues</span>}
                </div>
                <div className="overflow-auto flex-1 py-1.5 bg-bg-0">
                  {files[activeFile].split("\n").map((line, i) => {
                    const hasIssue = issues[activeFile]?.some((x) => x.line === i + 1);
                    return (
                      <div key={i} className={`flex gap-2 px-2.5 py-px border-l-2 ${hasIssue ? "bg-err-dim border-err" : "border-transparent"}`}>
                        <span className="text-dim min-w-[32px] text-right select-none text-[13px] leading-relaxed">{i + 1}</span>
                        <span className={`whitespace-pre font-mono text-[13px] leading-relaxed ${hasIssue ? "text-err" : "text-muted"}`}>{line}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* DIFF VIEW */}
            {phase === "done" && activeTab === "diff" && currentFix && !editingFile && (
              <div className="flex flex-col flex-1 overflow-hidden">
                <DiffView original={currentFix.original} fixed={currentFix.fixed} />
              </div>
            )}

            {/* MANUAL EDIT */}
            {phase === "done" && editingFile && (
              <div className="flex flex-col flex-1 overflow-hidden bg-bg-1 border border-border rounded-lg">
                <div className="flex items-center gap-2 px-3.5 py-2 border-b border-border">
                  <span className="w-2 h-2 rounded-full" style={{ background: extColor(editingFile) }} />
                  <span className="text-warn text-xs font-semibold flex-1 break-all">Editing: {editingFile}</span>
                  <button onClick={() => { setEditingFile(null); setEditCode(""); }} className="px-2.5 py-1 rounded text-[11px] border border-border text-muted hover:text-white transition">Cancel</button>
                  <button onClick={saveManualEdit} className="px-3 py-1 rounded text-[11px] font-bold bg-gradient-to-r from-green-500 to-emerald-600 text-white shadow-md hover:shadow-lg transition">✓ Save & Re-scan</button>
                </div>
                <textarea value={editCode} onChange={(e) => setEditCode(e.target.value)} spellCheck={false}
                  className="flex-1 bg-bg-0 text-muted p-4 resize-none outline-none font-mono text-[13px] leading-relaxed" />
              </div>
            )}

            {/* CODE VIEW (done, non-diff tabs) */}
            {phase === "done" && activeTab !== "diff" && activeFile && !editingFile && (
              <div className="bg-bg-1 border border-border rounded-lg flex-1 overflow-auto py-2">
                {(fixes[activeFile]?.fixed || files[activeFile] || "").split("\n").map((line, i) => (
                  <div key={i} className="flex gap-2 px-2">
                    <span className="text-dim min-w-[30px] text-right select-none text-[13px]">{i + 1}</span>
                    <span className="whitespace-pre font-mono text-[13px] text-muted leading-relaxed">{line}</span>
                  </div>
                ))}
              </div>
            )}

            {/* EMPTY STATE */}
            {phase === "idle" && !activeFile && (
              <div className="flex flex-col flex-1 items-center justify-center gap-3">
                <div className="text-4xl text-dim mb-2">📂</div>
                <div className="text-xs text-dim">Select a file to view or run a scan</div>
                {Object.keys(files).length > 0 && (
                  <button onClick={runScan} className="px-6 py-2.5 bg-accent-dim text-accent-text rounded-lg text-xs font-bold border border-accent/25 hover:bg-accent/20 transition mt-2">▶ Run WCAG Scan</button>
                )}
              </div>
            )}

            {/* SCAN ERROR */}
            {scanError && (
              <div className="bg-err-dim border border-err/30 rounded-lg p-4 text-sm text-err">
                <div className="font-bold mb-1">Scan Error</div>
                <div className="text-xs text-muted">{scanError}</div>
                <button onClick={() => setScanError(null)} className="mt-2 px-3 py-1 rounded text-[11px] bg-err/20 text-err hover:bg-err/30 transition">Dismiss</button>
              </div>
            )}
          </div>

          {/* Right explanation panel */}
          <div className="w-72 border-l border-border overflow-y-auto bg-bg-1 p-4 shrink-0">
            {exp ? (
              <div className="animate-fade-up">
                <div className="text-[10px] font-semibold text-muted tracking-widest mb-4 uppercase">Issue Detail</div>
                <div className="mb-4">
                  <div className="text-[13px] font-bold text-white mb-2.5 leading-snug">{rule?.title}</div>
                  <div className="flex flex-wrap gap-1.5">
                    {rule?.sev && <span className={`${SEV[rule.sev]?.bg} ${SEV[rule.sev]?.color} text-[10px] font-semibold px-2 py-0.5 rounded-md uppercase`}>{SEV[rule.sev]?.label}</span>}
                    <span className="bg-accent-dim text-accent-text text-[10px] font-semibold px-2 py-0.5 rounded-md">WCAG {rule?.wcag}</span>
                    <span className="bg-bg-2 text-muted text-[10px] px-2 py-0.5 rounded-md">{rule?.cat}</span>
                  </div>
                </div>

                {[
                  { label: "WHY", content: exp.why, color: "text-err", border: "border-err" },
                  { label: "FIX", content: exp.fix, color: "text-ok", border: "border-ok" },
                  { label: "SCREEN READER", content: exp.sr, color: "text-accent-text", border: "border-accent" },
                  { label: "KEYBOARD", content: exp.kb, color: "text-muted", border: "border-muted" },
                ].map(({ label, content, color, border }) => (
                  <div key={label} className={`bg-bg-0 rounded-lg p-3 mb-2.5 border-l-2 ${border}`}>
                    <div className={`text-[10px] font-bold ${color} tracking-wider mb-1.5`}>{label}</div>
                    <div className="text-[11px] text-muted leading-relaxed">{content}</div>
                  </div>
                ))}

                {selectedIssue?.snippet && (
                  <div className="bg-bg-0 border border-border rounded-lg p-3 mt-3">
                    <div className="text-[10px] text-dim tracking-wide mb-1.5 font-semibold">SOURCE</div>
                    <code className="text-[11px] text-err break-all block leading-relaxed">{selectedIssue.snippet}</code>
                    <div className="text-[10px] text-dim mt-1.5">Line {selectedIssue.line}</div>
                  </div>
                )}

                {selectedIssue?.meta?.ratio && (
                  <div className="bg-bg-0 border border-warn/30 rounded-lg p-3 mt-3">
                    <div className="text-[10px] text-warn tracking-wide mb-1.5 font-semibold">CONTRAST</div>
                    <div className="text-[11px] text-muted">Current: <span className="text-err font-semibold">{selectedIssue.meta.ratio}:1</span></div>
                    <div className="text-[11px] text-muted mt-1">Required: <span className="text-ok font-semibold">4.5:1</span></div>
                    {selectedIssue.meta.suggestion && (
                      <div className="text-[11px] text-muted mt-1">
                        Suggest: <span className="text-ok font-mono">{selectedIssue.meta.suggestion.hex}</span> ({selectedIssue.meta.suggestion.ratio}:1)
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center text-center text-xs text-dim py-16 gap-2">
                <div className="text-2xl opacity-30">💡</div>
                <div>Click an issue to see explanation</div>
              </div>
            )}

            {/* Applied fixes */}
            {phase === "done" && allFixes.length > 0 && (
              <div className="mt-5 pt-4 border-t border-border">
                <div className="text-[10px] font-bold text-ok tracking-widest mb-3 uppercase">Fixes Applied ({allFixes.length})</div>
                <div className="flex flex-col gap-1.5">
                  {allFixes.map((fix, i) => (
                    <div key={i} className="text-[11px] text-ok bg-ok-dim rounded-lg px-3 py-2 border-l-2 border-ok leading-relaxed">
                      ✓ {fix}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Agent log */}
        <div ref={logRef} role="log" aria-live="polite" aria-label="Agent activity log"
          className="h-28 bg-bg-1 border-t border-border px-4 py-2.5 overflow-auto shrink-0">
          <div className="flex items-center gap-2 mb-2">
            <div className="text-[10px] font-bold text-muted tracking-widest">AGENT LOG</div>
            <div className="flex-1 h-px bg-border" />
            {logs.length > 0 && <span className="text-[10px] text-dim">{logs.length} entries</span>}
          </div>
          {logs.length === 0 && <span className="text-xs text-dim">— Waiting for agent activity…</span>}
          {logs.map((e, i) => (
            <div key={i} className={`text-[11px] font-mono leading-[1.6] ${
              e.type === "success" ? "text-ok" : e.type === "warn" ? "text-warn" : e.type === "error" ? "text-err" : e.type === "system" ? "text-accent-text font-semibold" : "text-muted"
            }`}>
              <span className="text-dim/60 mr-2.5 select-none text-[10px]">{e.t}</span>{e.msg}
            </div>
          ))}
        </div>
      </div>

      {/* ═══ UPLOAD MODAL ═══ */}
      {showUpload && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm flex items-center justify-center z-50" onClick={() => setShowUpload(false)}>
          <div className="bg-bg-1 border border-border rounded-2xl p-6 w-[520px] max-h-[80vh] overflow-auto shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <div className="text-sm font-bold text-white">Upload Files</div>
              <button onClick={() => setShowUpload(false)} className="text-muted hover:text-white text-lg transition">✕</button>
            </div>

            {uploadProgress ? (
              <div className="text-center py-8">
                <div className="text-3xl animate-spin mb-3">⟳</div>
                <div className="text-xs font-semibold text-white mb-2">Reading files…</div>
                <div className="h-1.5 bg-bg-2 rounded-full overflow-hidden mx-auto w-48 mb-2">
                  <div className="h-full bg-accent rounded-full transition-all" style={{ width: `${uploadProgress.total ? Math.round((uploadProgress.loaded / uploadProgress.total) * 100) : 0}%` }} />
                </div>
                <div className="text-[11px] text-muted">{uploadProgress.loaded} / {uploadProgress.total}</div>
              </div>
            ) : (
              <div
                onDrop={(e) => { e.preventDefault(); setIsDrag(false); handleDrop(e); setShowUpload(false); }}
                onDragOver={(e) => { e.preventDefault(); setIsDrag(true); }}
                onDragLeave={() => setIsDrag(false)}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-10 text-center cursor-pointer transition ${
                  isDrag ? "border-accent bg-accent/5" : "border-border hover:border-accent/50"
                }`}>
                <div className="text-4xl mb-2">📂</div>
                <div className="text-xs text-white mb-1">Drop files or folders here, or click to browse</div>
                <div className="text-[10px] text-muted">Supports .tsx .jsx .ts .js .html .css .vue .scss</div>
              </div>
            )}

            <input ref={fileInputRef} type="file" multiple accept=".tsx,.jsx,.ts,.js,.html,.htm,.css,.vue,.scss" onChange={handleFileInput} className="hidden" />
            <input ref={folderInputRef} type="file" webkitdirectory="" onChange={handleFileInput} className="hidden" />

            <div className="flex gap-2 mt-4 items-center justify-between">
              <button onClick={() => { loadFiles(SAMPLE); setShowUpload(false); }} className="px-3 py-2 rounded-md text-xs bg-accent-dim text-accent-text font-semibold hover:bg-accent/20 transition">
                Load sample
              </button>
              <div className="flex gap-2">
                <button onClick={() => setShowUpload(false)} className="px-3 py-2 rounded-md text-xs border border-border text-muted hover:text-white transition">Cancel</button>
                <button onClick={() => folderInputRef.current?.click()} className="px-3 py-2 rounded-md text-xs bg-bg-2 text-white font-semibold hover:bg-bg-3 transition">Folder</button>
                <button onClick={() => fileInputRef.current?.click()} className="px-3 py-2 rounded-md text-xs bg-accent text-white font-semibold hover:bg-accent-hover transition">Browse</button>
              </div>
            </div>

            {Object.keys(files).length > 0 && (
              <div className="mt-5 pt-4 border-t border-border">
                <div className="text-[10px] font-semibold text-muted tracking-widest mb-2">LOADED ({Object.keys(files).length})</div>
                {Object.keys(files).map((f) => (
                  <div key={f} className="flex items-center gap-2 px-2.5 py-1.5 bg-bg-2 rounded-md mb-1">
                    <span className="w-1.5 h-1.5 rounded-full" style={{ background: extColor(f) }} />
                    <span title={f} className="flex-1 text-xs text-white truncate">{f}</span>
                    <span className="text-[10px] text-dim">{Math.round(files[f].length / 1024 * 10) / 10}kb</span>
                    <button onClick={() => deleteFile(f)} className="px-1 py-0.5 bg-err-dim text-err rounded text-[10px]" aria-label={`Delete ${f}`}>✕</button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
