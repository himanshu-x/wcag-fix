import { useState, useRef, useCallback, useEffect } from "react";
import JSZip from "jszip";
import "./WCAGAgent.css";
import { SAMPLE } from "../data/sample";
import { RULES, EXPLAIN } from "../engine/rules";
import { detect } from "../engine/detect";
import { applyFix } from "../engine/fix";
import { SEV, AGENT_STEPS, THOUGHTS, extColor, C } from "../config/constants";
import DiffView from "./DiffView";
import ScoreRing from "./ScoreRing";
import PulseDot from "./PulseDot";

export default function WCAGAgent() {
  const [files, setFiles]                 = useState({});
  const [activeFile, setActiveFile]       = useState(null);
  const [phase, setPhase]                 = useState("landing"); // landing | idle | scanning | results | fixing | done
  const [issues, setIssues]               = useState({});
  const [fixes, setFixes]                 = useState({});
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [focusFile, setFocusFile]         = useState(null);
  const [logs, setLogs]                   = useState([]);
  const [scanStep, setScanStep]           = useState(-1);
  const [scanPct, setScanPct]             = useState(0);
  const [fixPct, setFixPct]               = useState(0);
  const [activeTab, setActiveTab]         = useState("files");
  const [chatInput, setChatInput]         = useState("");
  const [chatHistory, setChatHistory]     = useState([]);
  const [chatLoading, setChatLoading]     = useState(false);
  const [isDrag, setIsDrag]               = useState(false);
  const [selectedIds, setSelectedIds]     = useState(new Set());
  const [agentThought, setAgentThought]   = useState("");
  const [showUpload, setShowUpload]       = useState(false);
  const [uploadProgress, setUploadProgress] = useState(null); // { loaded, total } | null
  const [editingFile, setEditingFile]     = useState(null);
  const [editCode, setEditCode]           = useState("");
  const [theme, setTheme]                 = useState(() => localStorage.getItem("wcag-theme") || "dark");
  const fileInputRef   = useRef(null);
  const folderInputRef = useRef(null);
  const logRef         = useRef(null);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("wcag-theme", theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((t) => (t === "dark" ? "light" : "dark"));
  }, []);

  const addLog = useCallback((msg, type = "info") => {
    setLogs((p) => [
      ...p.slice(-80),
      { msg, type, t: new Date().toLocaleTimeString("en", { hour12: false, hour: "2-digit", minute: "2-digit", second: "2-digit" }) },
    ]);
    setTimeout(() => logRef.current?.scrollTo(0, 9999), 30);
  }, []);

  const loadFiles = useCallback((newFiles) => {
    setFiles((p) => ({ ...p, ...newFiles }));
    const keys = Object.keys(newFiles);
    const first = keys[0];
    setActiveFile(first);
    setFocusFile(first);
    setPhase("idle");
    if (keys.length <= 20) {
      keys.forEach((f) => addLog(`✦ Loaded  ${f}`, "success"));
    } else {
      addLog(`✦ Loaded ${keys.length} files`, "success");
      const exts = {};
      keys.forEach((f) => { const e = f.split(".").pop(); exts[e] = (exts[e] || 0) + 1; });
      addLog(`  Types: ${Object.entries(exts).map(([e, n]) => `.${e}(${n})`).join(" ")}`, "info");
    }
  }, [addLog]);

  /* skip junk directories */
  const SKIP_DIRS = /^(node_modules|\.git|\.next|\.nuxt|dist|build|coverage|__pycache__|\.cache|\.turbo|\.vercel|vendor|bower_components)$/;

  const readEntry = useCallback((entry, basePath = "") => {
    return new Promise((resolve) => {
      if (entry.isFile) {
        entry.file((f) => {
          if (/\.(tsx?|jsx?|html?|css|vue|scss)$/.test(f.name)) {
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

  /* read files in batches to avoid spawning thousands of FileReaders at once */
  const readFilesBatched = useCallback((items, getPath) => {
    return new Promise((resolve) => {
      const loaded = {};
      let idx = 0;
      const total = items.length;
      const BATCH = 50;
      let lastPct = -1;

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
            const pct = Math.round(((idx + batchDone) / total) * 100);
            if (pct !== lastPct) { lastPct = pct; setUploadProgress({ loaded: idx + batchDone, total }); }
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
    const items = Array.from(e.dataTransfer.files).filter((f) => /\.(tsx?|jsx?|html?|css|vue|scss)$/.test(f.name));
    if (!items.length) return;
    readFilesBatched(items, (f) => f.name).then((loaded) => { if (Object.keys(loaded).length) loadFiles(loaded); });
  }, [loadFiles, readEntry, readFilesBatched]);

  const handleFileInput = useCallback((e) => {
    const SKIP_PATH = /(^|\/)(node_modules|\.git|\.next|dist|build|coverage|\.cache|\.turbo|vendor|bower_components)(\/|$)/;
    const items = Array.from(e.target.files).filter((f) => {
      const path = f.webkitRelativePath || f.name;
      return /\.(tsx?|jsx?|html?|css|vue|scss)$/.test(f.name) && !SKIP_PATH.test(path);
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
    setChatInput(""); setChatHistory([]); setChatLoading(false);
    setSelectedIds(new Set()); setAgentThought(""); setShowUpload(false);
  }, []);

  const startManualEdit = useCallback((fname) => {
    const code = fixes[fname]?.fixed || files[fname] || "";
    setEditingFile(fname);
    setEditCode(code);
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
    setFiles((p) => ({ ...p, [editingFile]: p[editingFile] })); // keep original
    addLog(`✓ Manual edit saved for ${editingFile} · ${stillPresent.length} issues remaining`, stillPresent.length ? "warn" : "success");
    setEditingFile(null);
    setEditCode("");
  }, [editingFile, editCode, addLog]);

  const runScan = useCallback(async () => {
    setPhase("scanning"); setScanPct(0); setIssues({}); setFixes({}); setSelectedIssue(null); setScanStep(-1);
    addLog("━━━ Agent starting WCAG scan ━━━", "system");

    let thoughtIdx = 0;
    const thoughtTimer = setInterval(() => {
      setAgentThought(THOUGHTS[thoughtIdx % THOUGHTS.length]);
      thoughtIdx++;
    }, 900);

    for (let s = 0; s < AGENT_STEPS.length; s++) {
      setScanStep(s);
      addLog(`  ⟳ ${AGENT_STEPS[s].label} — ${AGENT_STEPS[s].sub}`, "info");
      await new Promise((r) => setTimeout(r, 500 + Math.random() * 300));
      setScanPct(Math.round(((s + 1) / AGENT_STEPS.length) * 100));
    }

    clearInterval(thoughtTimer);
    setAgentThought("");
    const allIssues = {};
    Object.keys(files).forEach((f) => {
      const found = detect(f, files[f]);
      if (found.length) allIssues[f] = found;
    });
    const total = Object.values(allIssues).flat().length;
    addLog(`━━━ Scan complete · ${total} issues across ${Object.keys(allIssues).length} files ━━━`, "success");
    Object.entries(allIssues).forEach(([f, is]) => addLog(`  ${f}: ${is.length} issue${is.length !== 1 ? "s" : ""}`, "warn"));

    setIssues(allIssues);
    setSelectedIds(new Set(Object.values(allIssues).flat().map((i) => i.id)));
    setPhase("results");
    if (Object.keys(allIssues).length) { setFocusFile(Object.keys(allIssues)[0]); setActiveTab("issues"); }
  }, [files, addLog]);

  const runFix = useCallback(async () => {
    setPhase("fixing"); setFixPct(0);
    addLog("━━━ AI auto-fix engine activated ━━━", "system");
    const fnames = Object.keys(issues);
    const allFixes = {};
    const remaining = {};
    for (let i = 0; i < fnames.length; i++) {
      const fname = fnames[i];
      const toFix = issues[fname].filter((x) => selectedIds.has(x.id));
      if (!toFix.length) continue;
      addLog(`  ⚡ Patching ${fname} · ${toFix.length} fixes`, "info");
      await new Promise((r) => setTimeout(r, 700));
      const { fixed, applied } = applyFix(files[fname], toFix);
      // Re-scan fixed code to find what remains
      const stillPresent = detect(fname, fixed);
      allFixes[fname] = { original: files[fname], fixed, applied, remaining: stillPresent };
      if (stillPresent.length) {
        remaining[fname] = stillPresent;
        addLog(`    ⚠ ${stillPresent.length} issue${stillPresent.length !== 1 ? "s" : ""} need manual fix in ${fname}`, "warn");
      }
      applied.forEach((a) => addLog(`    ✓ ${a}`, "success"));
      setFixPct(Math.round(((i + 1) / fnames.length) * 100));
    }
    const total = Object.values(allFixes).flatMap((f) => f.applied).length;
    const remainCount = Object.values(remaining).flat().length;
    addLog(`━━━ Done · ${total} auto-fixed · ${remainCount} need manual attention ━━━`, "success");
    setFixes(allFixes);
    setPhase("done");
    if (Object.keys(allFixes).length) { setFocusFile(Object.keys(allFixes)[0]); setActiveTab("diff"); }
  }, [issues, files, selectedIds, addLog]);

  const askAI = useCallback(async () => {
    if (!chatInput.trim()) return;
    const msg = chatInput;
    setChatInput("");
    setChatLoading(true);
    setChatHistory((h) => [...h, { role: "user", content: msg }]);
    const allIssues = Object.values(issues).flat();
    const ctx = `You are a senior WCAG accessibility expert embedded in an AI agent platform.
Project: ${Object.keys(files).join(", ")} (${Object.keys(files).length} files)
Issues found: ${allIssues.length} across ${Object.keys(issues).length} files
Breakdown: ${Object.entries(issues).map(([f, is]) => `${f}:${is.map((i) => RULES[i.ruleId]?.title).join(",")}`).join(" | ")}
Be concise, technical, and actionable.`;
    const apiKey = import.meta.env.VITE_GEMINI_API_KEY;
    if (!apiKey) {
      setChatHistory((h) => [...h, { role: "assistant", content: "Missing API key. Add VITE_GEMINI_API_KEY to your .env file and restart the dev server." }]);
      setChatLoading(false);
      return;
    }
    try {
      const geminiMessages = chatHistory.slice(-6).map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }],
      }));
      geminiMessages.push({ role: "user", parts: [{ text: msg }] });
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash-lite:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: ctx }] },
            contents: geminiMessages,
            generationConfig: { maxOutputTokens: 1000 },
          }),
        }
      );
      const data = await res.json();
      const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || data.error?.message || "Could not process.";
      setChatHistory((h) => [...h, { role: "assistant", content: reply }]);
    } catch (err) {
      setChatHistory((h) => [...h, { role: "assistant", content: `API error: ${err.message}` }]);
    }
    setChatLoading(false);
  }, [chatInput, chatHistory, issues, files]);

  const exportReport = useCallback(() => {
    const allIss = Object.values(issues).flat();
    const sevMap = {};
    allIss.forEach((i) => { const s = RULES[i.ruleId]?.sev || "minor"; sevMap[s] = (sevMap[s] || 0) + 1; });
    const sc = allIss.length === 0 ? 100 : Math.round((Object.values(fixes).flatMap((f) => f.applied).length / allIss.length) * 100);
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>WCAG Report</title>
<style>*{margin:0;padding:0;box-sizing:border-box}body{font-family:system-ui;background:#f8fafc;color:#0f172a;padding:2rem}
.hdr{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:2rem;margin-bottom:2rem}
.score{font-size:4rem;font-weight:900;color:${sc >= 80 ? "#16a34a" : sc >= 50 ? "#d97706" : "#dc2626"}}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem;margin:1rem 0}
.card{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:1rem;text-align:center}
.num{font-size:2rem;font-weight:700;color:#0f172a}.lbl{font-size:.75rem;color:#64748b;margin-top:4px}
.issue{border-left:3px solid;padding:.6rem 1rem;margin:.4rem 0;border-radius:0 6px 6px 0;background:#fff}
.crit{border-color:#dc2626}.ser{border-color:#4f46e5}.mod{border-color:#64748b}
h2{margin:1.5rem 0 .5rem;color:#4f46e5;font-size:.8rem;letter-spacing:2px;text-transform:uppercase}</style></head>
<body><div class="hdr"><div style="font-size:.75rem;letter-spacing:2px;color:#4f46e5;margin-bottom:.5rem">WCAG ACCESSIBILITY REPORT</div>
<div style="font-size:1.5rem;font-weight:700;margin-bottom:.25rem">Project Audit</div>
<div style="color:#64748b;font-size:.85rem">${new Date().toLocaleString()} · ${Object.keys(files).length} files</div>
<div class="score">${sc}</div><div style="color:#64748b">/ 100 accessibility score</div></div>
<div class="grid">${[["Issues", allIss.length], ["Fixed", Object.values(fixes).flatMap((f) => f.applied).length], ["Critical", sevMap.critical || 0], ["Files", Object.keys(issues).length]].map(([l, n]) => `<div class="card"><div class="num">${n}</div><div class="lbl">${l}</div></div>`).join("")}</div>
<h2>Issues Detected</h2>
${allIss.map((i) => { const r = RULES[i.ruleId] || {}; return `<div class="issue ${r.sev === "critical" ? "crit" : r.sev === "serious" ? "ser" : "mod"}">
<span style="font-weight:600">${r.title || i.ruleId}</span> <span style="color:#64748b;font-size:.8rem">${i.file || ""} L${i.line}</span>
<span style="float:right;font-size:.75rem;background:#f1f5f9;padding:2px 8px;border-radius:4px;color:#4f46e5">WCAG ${r.wcag}</span>
<div style="color:#64748b;font-size:.8rem;margin-top:4px;font-family:monospace">${(i.snippet || "").slice(0, 80)}</div></div>`; }).join("")}
</body></html>`;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    a.download = "wcag-report.html"; a.click();
    addLog("✓ Report exported", "success");
  }, [issues, fixes, files, addLog]);

  const exportFixed = useCallback(async () => {
    const zip = new JSZip();
    Object.entries(fixes).forEach(([filepath, v]) => {
      zip.file(filepath, v.fixed);
    });
    // Also include unfixed files so the export is a complete project
    Object.entries(files).forEach(([filepath, content]) => {
      if (!fixes[filepath]) {
        zip.file(filepath, content);
      }
    });
    const blob = await zip.generateAsync({ type: "blob" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "fixed-project.zip"; a.click();
    addLog(`✓ Exported ${Object.keys(fixes).length} fixed + ${Object.keys(files).length - Object.keys(fixes).length} unchanged files as ZIP`, "success");
  }, [fixes, files, addLog]);

  /* ─── COMPUTED ─── */
  const allIssues    = Object.values(issues).flat();
  const allFixes     = Object.values(fixes).flatMap((f) => f.applied);
  const allRemaining = Object.values(fixes).flatMap((f) => f.remaining || []);
  const sevCounts    = {};
  allIssues.forEach((i) => { const s = RULES[i.ruleId]?.sev || "minor"; sevCounts[s] = (sevCounts[s] || 0) + 1; });
  const score        = phase === "done" ? (allIssues.length === 0 ? 100 : Math.round((allFixes.length / allIssues.length) * 100)) : null;
  const currentFix   = focusFile && fixes[focusFile];
  const exp          = selectedIssue && EXPLAIN[selectedIssue.ruleId];
  const rule         = selectedIssue && RULES[selectedIssue.ruleId];

  /* ─── LANDING ─── */
  if (phase === "landing") return (
    <div className="landing">
      <div className="text-center animate-float" style={{ marginBottom: 52 }}>
        <div className="landing-icon">♿</div>
        <div className="landing-title">
          WCAG <span className="c-accent">BusinessNext</span>
        </div>
        <div className="landing-subtitle">
          AI-powered accessibility compliance engine for enterprise applications
        </div>
      </div>

      <div className="feature-grid">
        {[
          ["⚡", "Auto-Fix", "AI patches 23+ issue types automatically", "var(--warn)", "var(--warn-dim)"],
          ["🔍", "Deep Scan", "Contrast ratio, label & ARIA validation", "var(--accent-text)", "var(--accent-dim)"],
          ["📊", "Compliance", "WCAG 2.1 AA audit with export report", "var(--success)", "var(--success-dim)"]
        ].map(([ic, t, s, iconColor, iconBg]) => (
          <div key={t} className="feature-card">
            <div className="feature-icon" style={{ background: iconBg, color: iconColor }}>{ic}</div>
            <div className="text-md font-bold c-text" style={{ marginBottom: 6 }}>{t}</div>
            <div className="text-sm c-muted leading-relaxed">{s}</div>
          </div>
        ))}
      </div>

      <div className="flex-col items-center gap-12" style={{ marginBottom: 8 }}>
        <button onClick={() => loadFiles(SAMPLE)} className="landing-cta">
          <span style={{ marginRight: 8 }}>▶</span> Load Sample Project
        </button>
        <button onClick={() => { setPhase("idle"); setShowUpload(true); }} className="landing-upload-btn">
          Upload your own files
        </button>
      </div>

      <div className="landing-badges">
        {["WCAG 2.1 AA", "Contrast Calc", "Label Audit", "ARIA Check", "Keyboard Nav"].map((f) => (
          <span key={f} className="landing-badge"><span className="dot dot-sm" style={{ background: "var(--success)" }} />{f}</span>
        ))}
      </div>

      <button onClick={toggleTheme} className="theme-toggle" style={{ position: "absolute", top: 20, right: 20, width: "auto" }} aria-label="Toggle theme">
        {theme === "dark" ? "☀️ Light" : "🌙 Dark"}
      </button>
    </div>
  );

  /* ─── MAIN APP ─── */
  return (
    <div className="app-shell">

      {/* ═══ SIDEBAR ═══ */}
      <aside className="sidebar">
        {/* Brand */}
        <div className="sidebar-section flex items-center gap-12" style={{ padding: "16px 18px" }}>
          <div className="brand-icon">♿</div>
          <div>
            <div className="text-sm font-bold c-text" style={{ letterSpacing: .3 }}>WCAG BusinessNext</div>
            <div className="text-xs c-muted" style={{ letterSpacing: 1, marginTop: 2 }}>
              {phase === "done" ? <span className="c-success">FIXED</span>
               : phase === "scanning" ? <span className="c-accent animate-pulse">SCANNING…</span>
               : phase === "fixing" ? <span className="c-warn animate-pulse">FIXING…</span>
               : "READY"}
            </div>
          </div>
          {(phase === "scanning" || phase === "fixing") && <PulseDot color={C.accent} />}
        </div>

        {/* Score */}
        {score !== null && (
          <div className="sidebar-section flex items-center gap-12 animate-fade-up" style={{ padding: "12px 16px" }}>
            <ScoreRing score={score} />
            <div>
              <div className="text-sm c-muted" style={{ letterSpacing: 1.5, marginBottom: 2 }}>SCORE</div>
              <div className="text-md font-bold" style={{ color: score >= 80 ? C.success : score >= 50 ? C.warn : C.danger }}>
                {score >= 80 ? "PASS" : score >= 50 ? "NEEDS WORK" : "FAIL"}
              </div>
              <div className="text-sm c-muted">{allFixes.length} fixes applied</div>
              {allRemaining.length > 0 && <div className="text-sm c-warn">{allRemaining.length} need manual fix</div>}
            </div>
          </div>
        )}

        {/* Severity pills */}
        {allIssues.length > 0 && (
          <div className="sidebar-section flex flex-wrap gap-4" style={{ padding: "10px 14px" }}>
            {Object.entries(SEV).map(([k, v]) => sevCounts[k] ? (
              <span key={k} className="badge" style={{ background: v.bg, color: v.color }}>
                {sevCounts[k]} {k.slice(0, 3).toUpperCase()}
              </span>
            ) : null)}
          </div>
        )}

        {/* Nav tabs */}
        <div style={{ padding: "10px 10px 0" }}>
          {[
            { id: "files",  icon: "📂", label: "Files",  badge: Object.keys(files).length },
            { id: "issues", icon: "⚠", label: "Issues", badge: allIssues.length },
            { id: "diff",   icon: "⟺", label: "Diff",   badge: allFixes.length },
            ...(allRemaining.length > 0 ? [{ id: "manual", icon: "✎", label: "Manual Fix", badge: allRemaining.length }] : []),
            // { id: "chat",   icon: "✦",  label: "AI Chat" },
          ].map((t) => (
            <button key={t.id} onClick={() => setActiveTab(t.id)} className={`tab-btn${activeTab === t.id ? " active" : ""}`}>
              <span>{t.icon}</span>
              <span className="flex-1">{t.label}</span>
              {t.badge > 0 && <span className="badge-count" style={{ background: C.accentDim, color: C.accentText }}>{t.badge}</span>}
            </button>
          ))}
        </div>

        {/* Actions */}
        <div className="flex-col gap-6" style={{ marginTop: "auto", padding: 14, borderTop: `1px solid ${C.border}` }}>
          <button onClick={toggleTheme} className="theme-toggle flex items-center" aria-label="Toggle theme">
            <span>{theme === "dark" ? "☀️" : "🌙"}</span>
            <span className="flex-1 text-left">{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>
          </button>
          {phase === "done" && <button onClick={exportReport} className="btn btn-success w-full">⬇ Export Report</button>}
          {phase === "done" && <button onClick={exportFixed} className="btn btn-ghost w-full">⬇ Export Fixed</button>}
          <button onClick={() => setShowUpload(true)} className="btn btn-accent w-full">
            ＋ Upload Files
          </button>
          {Object.keys(files).length > 0 && (
            <button onClick={clearAll} className="btn btn-danger w-full">
              ✕ Clear All
            </button>
          )}
        </div>
      </aside>

      {/* ═══ MAIN ═══ */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>

        {/* Topbar */}
        <div className="topbar">
          <div className="flex gap-2 overflow-auto flex-1 items-center">
            {Object.keys(files).map((f) => (
              <button key={f} onClick={() => { setActiveFile(f); setFocusFile(f); }} className={`file-tab${activeFile === f ? " active" : ""}`}>
                <span className="dot dot-md" style={{ background: extColor(f) }} />
                {f}
                {issues[f] && <span className="badge-count badge-danger">{issues[f].length}</span>}
              </button>
            ))}
          </div>

          <div className="flex gap-6 flex-shrink-0">
            {(phase === "idle" || phase === "results" || phase === "done") && Object.keys(files).length > 0 && (
              <button onClick={runScan} className="btn btn-accent btn-pill">⟳ Scan</button>
            )}
            {phase === "results" && allIssues.length > 0 && (
              <button onClick={runFix} className="btn btn-success-fill btn-pill">
                ⚡ Auto-Fix {selectedIds.size} Issues
              </button>
            )}
          </div>
        </div>

        {/* Content */}
        <div className="flex flex-1 overflow-hidden">

          {/* Left panel */}
          <div className="panel-left">

              {/* FILES TAB */}
              {activeTab === "files" && (
                <div>
                  <div className="section-label">PROJECT FILES</div>
                  {Object.keys(files).length === 0 ? (
                    <div className="text-md c-dim text-center" style={{ padding: "30px 0" }}>No files loaded</div>
                  ) : Object.keys(files).map((f) => (
                    <div key={f} className={`file-row${focusFile === f ? " active" : ""}`}
                      onClick={() => { setActiveFile(f); setFocusFile(f); }}>
                      <span className="dot dot-md" style={{ background: extColor(f) }} />
                      <span className="flex-1 text-md" style={{ color: focusFile === f ? C.text : C.muted }}>{f}</span>
                      {issues[f] && <span className="badge-count badge-danger">{issues[f].length}</span>}
                      <button className="del-btn" onClick={(e) => { e.stopPropagation(); deleteFile(f); }} aria-label={`Delete ${f}`}>✕</button>
                    </div>
                  ))}
                  <button onClick={() => setShowUpload(true)} className="btn btn-accent w-full" style={{ marginTop: 8, border: `1px dashed ${C.accent}60` }}>
                    ＋ Add files
                  </button>
                </div>
              )}

              {/* ISSUES TAB */}
              {activeTab === "issues" && (
                <div>
                  <div className="flex items-center gap-6" style={{ marginBottom: 10 }}>
                    <div className="section-label flex-1" style={{ marginBottom: 0 }}>ISSUES ({allIssues.length})</div>
                    <button onClick={() => setSelectedIds(new Set(allIssues.map((i) => i.id)))} className="btn btn-ghost btn-xs">All</button>
                    <button onClick={() => setSelectedIds(new Set())} className="btn btn-ghost btn-xs">None</button>
                  </div>
                  {allIssues.length === 0 ? (
                    <div className="c-dim text-center text-md" style={{ padding: "30px 0" }}>
                      {Object.keys(files).length === 0 ? "Load files first" : "Run scan to detect issues"}
                    </div>
                  ) : Object.entries(issues).map(([fname, fileIssues]) => (
                    <div key={fname} style={{ marginBottom: 12 }}>
                      <div className="flex items-center gap-6 c-accent text-sm font-bold" style={{ letterSpacing: 1, marginBottom: 6, padding: "0 4px" }}>
                        <span className="dot dot-sm" style={{ background: extColor(fname) }} />
                        {fname}
                      </div>
                      {fileIssues.map((issue) => {
                        const r = RULES[issue.ruleId] || {};
                        const sv = SEV[r.sev] || SEV.minor;
                        const sel = selectedIds.has(issue.id);
                        const active = selectedIssue?.id === issue.id;
                        return (
                          <div key={issue.id} className={`issue-row${active ? " active" : ""}`} onClick={() => { setSelectedIssue(issue); setFocusFile(fname); setActiveFile(fname); }} style={{ animation: "slideIn .1s ease" }}>
                            <div className="flex items-center gap-6" style={{ marginBottom: 4 }}>
                              <input type="checkbox" checked={sel} onChange={(e) => { e.stopPropagation(); setSelectedIds((p) => { const n = new Set(p); sel ? n.delete(issue.id) : n.add(issue.id); return n; }); }} style={{ accentColor: C.accent, width: 12, height: 12, flexShrink: 0 }} />
                              <span className="badge" style={{ background: sv.bg, color: sv.color }}>{sv.label}</span>
                              <span className="text-base flex-1" style={{ color: active ? C.text : C.muted }}>{r.title}</span>
                            </div>
                            <div className="text-sm c-dim mono" style={{ paddingLeft: 18 }}>L{issue.line} · {(issue.snippet || "").slice(0, 48)}</div>
                            <div className="text-sm c-dim" style={{ paddingLeft: 18, marginTop: 2 }}>WCAG {r.wcag}</div>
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
                  <div className="section-label">FIXED FILES</div>
                  {Object.keys(fixes).length === 0 ? (
                    <div className="c-dim text-center text-md" style={{ padding: "30px 0" }}>Run auto-fix first</div>
                  ) : Object.entries(fixes).map(([fname, fix]) => (
                    <div key={fname} onClick={() => setFocusFile(fname)} className={`issue-row${focusFile === fname ? " active" : ""}`}>
                      <div className="flex items-center gap-6" style={{ marginBottom: 3 }}>
                        <span className="dot dot-sm" style={{ background: extColor(fname) }} />
                        <span className="text-md break-all" style={{ color: focusFile === fname ? C.text : C.muted }}>{fname}</span>
                        <span className="badge-count badge-success" style={{ marginLeft: "auto" }}>{fix.applied.length} fixes</span>
                      </div>
                      {fix.applied.map((a, i) => <div key={i} className="c-success text-sm" style={{ paddingLeft: 11, marginBottom: 1 }}>✓ {a}</div>)}
                    </div>
                  ))}
                </div>
              )}

              {/* CHAT TAB */}
              {activeTab === "chat" && (
                <div className="flex-col" style={{ height: "calc(100vh - 200px)" }}>
                  <div className="section-label">AI ASSISTANT</div>
                  <div className="flex-col flex-1 overflow-auto gap-8">
                    {chatHistory.length === 0 && (
                      <div className="c-dim text-center text-base" style={{ padding: "20px 0" }}>
                        <div className="text-xl" style={{ marginBottom: 6 }}>✦</div>
                        Ask me about accessibility
                      </div>
                    )}
                    {chatHistory.map((m, i) => (
                      <div key={i} className="flex" style={{ justifyContent: m.role === "user" ? "flex-end" : "flex-start" }}>
                        <div className={`chat-bubble ${m.role === "user" ? "chat-bubble-user" : "chat-bubble-ai"}`}>
                          {m.content}
                        </div>
                      </div>
                    ))}
                    {chatLoading && <div className="c-accent text-base animate-pulse">✦ Thinking…</div>}
                  </div>
                  <div className="flex gap-6" style={{ paddingTop: 8, borderTop: `1px solid ${C.border}` }}>
                    <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && askAI()} placeholder="Ask about accessibility…" className="chat-input" />
                    <button onClick={askAI} className="btn btn-accent btn-xs" style={{ padding: "7px 12px" }}>↑</button>
                  </div>
                </div>
              )}

              {/* MANUAL FIX TAB */}
              {activeTab === "manual" && (
                <div>
                  <div className="c-warn text-sm tracking-wider" style={{ marginBottom: 10, padding: "0 4px" }}>
                    MANUAL FIX ({allRemaining.length})
                  </div>
                  <div className="info-card" style={{ border: "1px solid var(--border)", marginBottom: 12 }}>
                    <div className="text-xs c-muted leading-relaxed">
                      These issues need manual attention. Click a file to edit, fix the code, then save.
                    </div>
                  </div>
                  {Object.entries(fixes).filter(([, v]) => v.remaining?.length).map(([fname, v]) => (
                    <div key={fname} style={{ marginBottom: 12 }}>
                      <div className="flex items-center gap-6" style={{ marginBottom: 6 }}>
                        <span className="dot dot-md" style={{ background: extColor(fname) }} />
                        <span className="c-accent text-sm font-bold flex-1">{fname}</span>
                        <span className="badge-count badge-warn">{v.remaining.length}</span>
                      </div>
                      {v.remaining.map((issue, i) => {
                        const r = RULES[issue.ruleId] || {};
                        const sv = SEV[r.sev] || SEV.minor;
                        return (
                          <div key={i} className="issue-row" onClick={() => { setFocusFile(fname); setActiveFile(fname); setSelectedIssue(issue); }}
                            style={{ borderRadius: 7, background: selectedIssue?.id === issue.id && focusFile === fname ? C.bg3 : "transparent", border: `1px solid ${selectedIssue?.id === issue.id && focusFile === fname ? C.border : "transparent"}`, borderLeft: `2px solid ${sv.color}` }}>
                            <div className="flex items-center gap-6" style={{ marginBottom: 3 }}>
                              <span className="badge" style={{ fontSize: 12, background: sv.bg, color: sv.color }}>{sv.label}</span>
                              <span className="text-sm c-text">{r.title}</span>
                            </div>
                            <div className="text-xs c-dim mono" style={{ marginBottom: 3 }}>L{issue.line} · {(issue.snippet || "").slice(0, 50)}</div>
                            <div className="text-xs c-dim">WCAG {r.wcag}</div>
                          </div>
                        );
                      })}
                      <button onClick={() => startManualEdit(fname)} className="btn btn-warn w-full font-semibold break-word" style={{ marginTop: 4, fontSize: 12 }}>
                        Edit {fname}
                      </button>
                    </div>
                  ))}
                </div>
              )}
          </div>
          <div className="panel-center">

            {/* SCANNING STATE */}
            {phase === "scanning" && (
              <div className="flex-col flex-1 items-center justify-center gap-24">
                <div className="text-center">
                  <div className="text-4xl animate-spin" style={{ marginBottom: 12 }}>⟳</div>
                  <div className="text-xl font-bold c-text" style={{ marginBottom: 6 }}>Agent scanning…</div>
                  <div className="text-md c-accent animate-pulse-slow" style={{ minHeight: 20 }}>{agentThought}</div>
                </div>

                <div className="panel" style={{ width: 360, padding: 20 }}>
                  {AGENT_STEPS.map((step, i) => {
                    const done = i < scanStep;
                    const active = i === scanStep;
                    return (
                      <div key={step.id} className="flex items-center gap-10" style={{ padding: "6px 0", opacity: i > scanStep ? .3 : 1 }}>
                        <div className="scan-step-icon" style={{ border: `1.5px solid ${done ? "#2ed573" : active ? C.accent : C.border}`, background: done ? "rgba(46,213,115,0.1)" : active ? C.accentDim : "transparent" }}>
                          {done ? <span className="c-success text-base">✓</span>
                           : active ? <PulseDot color={C.accent} />
                           : <span className="c-dim text-sm">○</span>}
                        </div>
                        <div className="flex-1">
                          <div className="text-md" style={{ color: done ? C.success : active ? C.text : C.muted, fontWeight: active ? 600 : 400 }}>{step.label}</div>
                          <div className="text-sm c-dim">{step.sub}</div>
                        </div>
                        {active && <span className="text-sm c-accent animate-pulse">running</span>}
                        {done && <span className="text-sm c-success">done</span>}
                      </div>
                    );
                  })}
                </div>

                <div style={{ width: 360 }}>
                  <div className="progress-bar">
                    <div className="progress-fill" style={{ width: `${scanPct}%`, transition: "width .3s" }} />
                  </div>
                  <div className="text-base c-muted text-right" style={{ marginTop: 4 }}>{scanPct}%</div>
                </div>
              </div>
            )}

            {/* FIXING STATE */}
            {phase === "fixing" && (
              <div className="flex-col flex-1 items-center justify-center gap-16">
                <div className="text-4xl animate-pulse">⚡</div>
                <div className="text-xl font-bold c-text">AI fixing issues…</div>
                <div className="progress-bar progress-bar-success" style={{ width: 360 }}>
                  <div className="progress-fill" style={{ width: `${fixPct}%`, transition: "width .3s" }} />
                </div>
                <div className="text-base c-muted">{fixPct}%</div>
              </div>
            )}

            {/* IDLE / RESULTS — code view */}
            {(phase === "idle" || phase === "results") && activeFile && files[activeFile] && (
              <div className="panel flex-1">
                <div className="panel-header">
                  <span className="dot dot-lg" style={{ background: extColor(activeFile) }} />
                  <span className="text-base c-muted">{activeFile}</span>
                  {issues[activeFile] && <span className="c-danger text-base" style={{ marginLeft: "auto" }}>⚠ {issues[activeFile].length} issues</span>}
                </div>
                <div className="overflow-auto flex-1" style={{ padding: "8px 0" }}>
                  {files[activeFile].split("\n").map((line, i) => {
                    const hasIssue = issues[activeFile]?.some((x) => x.line === i + 1);
                    return (
                      <div key={i} className={`code-line${hasIssue ? " code-line-issue" : ""}`}>
                        <span className="line-num">{i + 1}</span>
                        <span className={`line-text${hasIssue ? " line-text-issue" : ""}`}>{line}</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* DONE — diff view */}
            {phase === "done" && activeTab === "diff" && currentFix && !editingFile && (
              <div className="flex-col flex-1 overflow-hidden">
                <DiffView original={currentFix.original} fixed={currentFix.fixed} />
              </div>
            )}

            {/* DONE — Manual Edit Mode */}
            {phase === "done" && editingFile && (
              <div className="edit-panel">
                <div className="edit-header">
                  <span className="dot dot-lg" style={{ background: extColor(editingFile) }} />
                  <span className="c-warn text-base font-semibold break-all">Editing: {editingFile}</span>
                  <span className="text-xs c-muted" style={{ marginLeft: 4 }}>— fix issues & save</span>
                  <div className="flex gap-6" style={{ marginLeft: "auto" }}>
                    <button onClick={() => { setEditingFile(null); setEditCode(""); }} className="btn btn-ghost btn-sm">Cancel</button>
                    <button onClick={saveManualEdit} className="btn btn-success-fill btn-sm font-bold">✓ Save & Re-scan</button>
                  </div>
                </div>
                <textarea
                  value={editCode}
                  onChange={(e) => setEditCode(e.target.value)}
                  spellCheck={false}
                  className="edit-textarea"
                />
              </div>
            )}

            {/* DONE — code view on other tabs */}
            {phase === "done" && activeTab !== "diff" && activeFile && !editingFile && (
              <div className="panel flex-1 overflow-auto" style={{ padding: "8px 0" }}>
                {(fixes[activeFile]?.fixed || files[activeFile] || "").split("\n").map((line, i) => (
                  <div key={i} className="code-line">
                    <span className="line-num">{i + 1}</span>
                    <span className="line-text">{line}</span>
                  </div>
                ))}
              </div>
            )}

            {/* EMPTY STATE */}
            {phase === "idle" && !activeFile && (
              <div className="flex-col flex-1 items-center justify-center gap-16">
                <div className="c-muted text-md text-center">
                  <div style={{ fontSize: 40, marginBottom: 12, opacity: .3 }}>📂</div>
                  Select a file to view or run a scan
                </div>
                {Object.keys(files).length > 0 && (
                  <button onClick={runScan} className="btn btn-accent font-bold" style={{ padding: "10px 28px" }}>
                    ▶ Run WCAG Scan
                  </button>
                )}
              </div>
            )}
          </div>

          {/* ─── RIGHT EXPLANATION PANEL ─── */}
          <div className="panel-right">
            {exp ? (
              <div className="animate-slide-in">
                <div className="section-label" style={{ marginBottom: 12 }}>ISSUE DETAIL</div>
                <div style={{ marginBottom: 12 }}>
                  <div className="text-sm font-bold c-text" style={{ marginBottom: 6 }}>{rule?.title}</div>
                  <div className="flex flex-wrap gap-6">
                    <span className="badge" style={{ background: SEV[rule?.sev]?.bg, color: SEV[rule?.sev]?.color }}>{SEV[rule?.sev]?.label}</span>
                    <span className="badge badge-accent">WCAG {rule?.wcag}</span>
                    <span className="badge" style={{ background: C.bg2, color: C.muted }}>{rule?.cat}</span>
                  </div>
                </div>

                {[
                  { label: "WHY IT FAILS", content: exp.why, color: C.danger },
                  { label: "THE FIX",      content: exp.fix, color: C.success },
                  { label: "SCREEN READER", content: exp.sr,  color: C.accentText },
                  { label: "KEYBOARD",     content: exp.kb,  color: C.muted },
                ].map(({ label, content, color }) => (
                  <div key={label} className="info-card-bordered" style={{ borderLeft: `2px solid ${color}` }}>
                    <div className="text-sm font-semibold" style={{ color, letterSpacing: 1, marginBottom: 4 }}>{label}</div>
                    <div className="text-base c-muted leading-relaxed">{content}</div>
                  </div>
                ))}

                {selectedIssue?.snippet && (
                  <div className="info-card" style={{ marginTop: 8, border: `1px solid ${C.border}` }}>
                    <div className="text-sm c-dim" style={{ marginBottom: 4, letterSpacing: 1 }}>SOURCE</div>
                    <code className="text-sm leading-relaxed c-danger break-all" style={{ display: "block" }}>{selectedIssue.snippet}</code>
                    <div className="text-sm c-dim" style={{ marginTop: 4 }}>Line {selectedIssue.line}</div>
                  </div>
                )}
              </div>
            ) : (
              <div className="flex-col items-center justify-center" style={{ padding: "60px 16px", opacity: .6 }}>
                <div style={{ fontSize: 28, marginBottom: 12 }}>←</div>
                <div className="c-muted text-sm text-center leading-relaxed">Click an issue to see explanation</div>
              </div>
            )}

            {/* Applied fixes list */}
            {phase === "done" && allFixes.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div className="section-label" style={{ marginBottom: 8 }}>FIXES APPLIED ({allFixes.length})</div>
                {allFixes.map((fix, i) => (
                  <div key={i} className="text-sm c-success leading-relaxed" style={{ padding: "6px 8px", background: "var(--success-dim)", borderRadius: 6, marginBottom: 4, borderLeft: "2px solid var(--success)" }}>
                    ✓ {fix}
                  </div>
                ))}
              </div>
            )}

            {/* Remaining unfixed issues */}
            {phase === "done" && allRemaining.length > 0 && (
              <div style={{ marginTop: 16 }}>
                <div className="c-warn text-sm tracking-wider" style={{ marginBottom: 8 }}>NEEDS MANUAL FIX ({allRemaining.length})</div>
                <div className="info-card" style={{ border: "1px solid var(--border)", marginBottom: 8 }}>
                  <div className="text-xs c-muted leading-relaxed">
                    Click an issue to view details, or click Edit to fix the code manually.
                  </div>
                </div>
                {Object.entries(fixes).filter(([, v]) => v.remaining?.length).map(([fname, v]) => (
                  <div key={fname} style={{ marginBottom: 10 }}>
                    <div className="flex items-center gap-4" style={{ marginBottom: 4 }}>
                      <span className="dot dot-sm" style={{ background: extColor(fname) }} />
                      <span className="c-accent text-sm font-bold flex-1">{fname}</span>
                      <button onClick={() => { startManualEdit(fname); setActiveTab("manual"); }} className="btn btn-warn btn-xs font-semibold">Edit</button>
                    </div>
                    {v.remaining.map((issue, i) => {
                      const r = RULES[issue.ruleId] || {};
                      const sv = SEV[r.sev] || SEV.minor;
                      return (
                        <div key={i} className="cursor-pointer" onClick={() => { setSelectedIssue(issue); setFocusFile(fname); setActiveFile(fname); }}
                          style={{ padding: "5px 8px", background: selectedIssue?.id === issue.id ? C.accentDim : "transparent", borderRadius: 5, marginBottom: 3, borderLeft: `2px solid ${sv.color}` }}>
                          <div className="text-sm font-semibold" style={{ color: sv.color }}>{r.title}</div>
                          <div className="text-xs c-dim mono" style={{ marginTop: 2 }}>L{issue.line} · {(issue.snippet || "").slice(0, 50)}</div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* ─── AGENT LOG TERMINAL ─── */}
        <div ref={logRef} role="log" aria-live="polite" aria-label="Agent activity log" className="agent-log">
          <div className="section-label" style={{ marginBottom: 6 }}>AGENT LOG</div>
          {logs.length === 0 && <span className="text-base c-dim">— Waiting for agent activity…</span>}
          {logs.map((e, i) => (
            <div key={i} className="log-entry" style={{ color: e.type === "success" ? C.success : e.type === "warn" ? C.warn : e.type === "error" ? C.danger : e.type === "system" ? C.accentText : C.muted }}>
              <span className="log-time">{e.t}</span>{e.msg}
            </div>
          ))}
        </div>
      </div>

      {/* ═══ UPLOAD MODAL ═══ */}
      {showUpload && (
        <div className="modal-overlay">
          <div className="modal-box">
            <div className="flex items-center justify-between" style={{ marginBottom: 20 }}>
              <div className="text-md font-bold c-text">Upload Files</div>
              <button onClick={() => setShowUpload(false)} className="btn" style={{ fontSize: 20, padding: 0, color: C.muted }}>✕</button>
            </div>

            {uploadProgress ? (
              <div className="upload-progress">
                <div className="text-3xl animate-spin" style={{ marginBottom: 12 }}>⟳</div>
                <div className="text-base font-semibold c-text" style={{ marginBottom: 8 }}>Reading files…</div>
                <div className="progress-bar" style={{ marginBottom: 8 }}>
                  <div className="progress-fill" style={{ width: `${uploadProgress.total ? Math.round((uploadProgress.loaded / uploadProgress.total) * 100) : 0}%` }} />
                </div>
                <div className="text-sm c-muted">{uploadProgress.loaded} / {uploadProgress.total} files loaded</div>
              </div>
            ) : (
              <div
                onDrop={(e) => { e.preventDefault(); setIsDrag(false); handleDrop(e); setShowUpload(false); }}
                onDragOver={(e) => { e.preventDefault(); setIsDrag(true); }}
                onDragLeave={() => setIsDrag(false)}
                className={`drop-zone${isDrag ? " drag-over" : ""}`}
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="text-4xl" style={{ marginBottom: 8 }}>📂</div>
                <div className="text-sm c-text" style={{ marginBottom: 4 }}>Drop files or folders here, or click to browse</div>
                <div className="text-base c-muted">Supports .tsx .jsx .ts .js .html .css .vue .scss — folders scanned recursively</div>
              </div>
            )}

            <input ref={fileInputRef} type="file" multiple accept=".tsx,.jsx,.ts,.js,.html,.htm,.css,.vue,.scss" onChange={handleFileInput} style={{ display: "none" }} />
            <input ref={folderInputRef} type="file" webkitdirectory="" onChange={handleFileInput} style={{ display: "none" }} />

            <div className="flex gap-8 justify-between items-center">
              <button onClick={() => { loadFiles(SAMPLE); setShowUpload(false); }} className="btn btn-accent">
                Load sample project
              </button>
              <div className="flex gap-8">
                <button onClick={() => setShowUpload(false)} className="btn btn-ghost">Cancel</button>
                <button onClick={() => folderInputRef.current?.click()} className="btn btn-ghost font-semibold" style={{ background: C.bg2 }}>Folder</button>
                <button onClick={() => fileInputRef.current?.click()} className="btn btn-primary">Browse Files</button>
              </div>
            </div>

            {Object.keys(files).length > 0 && (
              <div style={{ marginTop: 20, borderTop: `1px solid ${C.border}`, paddingTop: 16 }}>
                <div className="section-label" style={{ marginBottom: 8 }}>LOADED FILES ({Object.keys(files).length})</div>
                {Object.keys(files).map((f) => (
                  <div key={f} className="flex items-center gap-8" style={{ padding: "6px 8px", background: C.bg2, borderRadius: 7, marginBottom: 4 }}>
                    <span className="dot dot-md" style={{ background: extColor(f) }} />
                    <span className="flex-1 text-md c-text">{f}</span>
                    <span className="text-sm c-dim">{Math.round(files[f].length / 1024 * 10) / 10}kb</span>
                    <button onClick={() => deleteFile(f)} aria-label={`Delete ${f}`} className="btn btn-danger btn-xs">✕</button>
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
