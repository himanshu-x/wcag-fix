/* ═══════════════════════════════════════════════════
   WCAG Agentic Pipeline — Orchestrates Tools + AI
   Regex engine is a "tool", AI adds semantic analysis
   ═══════════════════════════════════════════════════ */

import { detect } from "./detect.v3.js";
import { callAI } from "./ai.js";
import { RULES } from "./rules.v3.js";

/* ─── AI System Prompt ─── */
const WCAG_SYSTEM = `You are an expert WCAG 2.1 Level AA accessibility auditor.
You analyze source code and identify accessibility violations that static regex-based pattern matching would miss.

Focus on SEMANTIC and CONTEXTUAL issues only:
- Incorrect or redundant ARIA usage patterns
- Missing keyboard interaction handlers on custom widgets
- Semantic HTML misuse (divs used where landmarks/buttons should be)
- Framework-specific accessibility (React, Angular, Vue patterns)
- Complex widget accessibility (tabs, accordions, modals, date pickers)
- Dynamic content missing live region announcements
- Focus management issues in SPAs
- Meaningful reading order problems
- Error prevention in financial/banking forms
- Touch target size issues

Do NOT duplicate issues listed under "Already found".

Respond ONLY with valid JSON (no markdown fences, no extra text):
{
  "thinking": "<1-2 sentence analysis summary>",
  "issues": [
    {
      "line": <1-based line number>,
      "title": "<concise title>",
      "wcag": "<success criterion e.g. 1.1.1>",
      "severity": "critical|serious|moderate|minor",
      "snippet": "<relevant code max 70 chars>",
      "explanation": "<why this is an accessibility problem>",
      "fix": "<how to fix it>"
    }
  ]
}`;

/* ─── Prompt Builder ─── */
function buildPrompt(fname, code, existingIssues) {
  const existing = existingIssues.length
    ? `\n\nAlready found by static analysis (do NOT repeat these):\n${existingIssues.map((i) => `- L${i.line}: ${RULES[i.ruleId]?.title || i.ruleId}`).join("\n")}`
    : "";

  // Truncate very large files to stay within context window
  const maxLen = 12000;
  const trimmed = code.length > maxLen ? code.slice(0, maxLen) + "\n// ... (file truncated for analysis)" : code;

  return `Analyze this file for WCAG 2.1 AA accessibility violations:\n\nFile: ${fname}\n\`\`\`\n${trimmed}\n\`\`\`${existing}`;
}

/* ─── Response Parser ─── */
function parseResponse(raw, fname) {
  try {
    let json = raw.trim();
    // Strip markdown code fences if LLM wraps them
    const fenced = json.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenced) json = fenced[1].trim();

    const data = JSON.parse(json);
    const issues = Array.isArray(data.issues) ? data.issues : [];

    return {
      thinking: data.thinking || "",
      issues: issues
        .filter((i) => i && i.line && i.title)
        .map((i, idx) => ({
          id: `${fname}-ai-${idx + 1}`,
          ruleId: `ai-${(i.title || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 30)}`,
          line: Math.max(1, parseInt(i.line) || 1),
          file: fname,
          snippet: String(i.snippet || "").slice(0, 70),
          // AI issues carry their own metadata (not in RULES registry)
          title: i.title,
          wcag: i.wcag || "",
          sev: ["critical", "serious", "moderate", "minor"].includes(i.severity) ? i.severity : "moderate",
          cat: "AI Analysis",
          explanation: i.explanation || "",
          suggestedFix: i.fix || "",
          source: "ai",
        })),
    };
  } catch {
    return { thinking: "Could not parse AI response", issues: [] };
  }
}

/* ═══════════════════════════════════════════════════
   Agentic Pipeline Entry Point
   Phase 1: Plan → Phase 2: Tool (regex) → Phase 3: AI → Phase 4: Synthesize
   ═══════════════════════════════════════════════════ */

/**
 * @param {Object} files       - { filename: sourceCode }
 * @param {Object|null} aiConfig - { baseUrl, apiKey, model } or null for regex-only
 * @param {Object} enabledRules - { ruleId: boolean }
 * @param {Function} onStep     - callback({ phase, icon, msg, pct?, thinking?, error? })
 * @param {AbortSignal} signal  - for cancellation
 * @returns {Object} { filename: [issue, ...] }
 */
export async function agentScan(files, aiConfig, enabledRules, onStep, signal) {
  const fnames = Object.keys(files);
  const total = fnames.length;
  const allIssues = {};

  /* ─── Phase 1: Planning ─── */
  onStep({ phase: "plan", icon: "🧠", msg: "Planning analysis strategy…" });
  await pause(250);

  const exts = {};
  fnames.forEach((f) => { const e = f.split(".").pop(); exts[e] = (exts[e] || 0) + 1; });
  const summary = Object.entries(exts).map(([k, v]) => `${v} .${k}`).join(", ");
  onStep({ phase: "plan", icon: "📋", msg: `Project: ${summary} — ${total} file${total > 1 ? "s" : ""} total` });
  await pause(200);

  const useAI = !!(aiConfig?.baseUrl && aiConfig?.model && (aiConfig?.apiKey || !aiConfig.needsKey));
  onStep({
    phase: "plan", icon: "⚡",
    msg: useAI
      ? `Mode: AI Agent (${aiConfig.model}) + rule engine`
      : "Mode: Rule engine only (configure AI for deeper analysis)",
  });
  await pause(200);

  /* ─── Phase 2: Tool → Regex Engine ─── */
  onStep({ phase: "regex", icon: "🔧", msg: "Tool → regex_engine: running rule-based checks…", pct: 0 });

  for (let i = 0; i < total; i++) {
    throwIfAborted(signal);
    const fname = fnames[i];
    const found = detect(fname, files[fname]).filter((x) => enabledRules[x.ruleId] !== false);
    if (found.length) allIssues[fname] = found;
    const pct = Math.round(((i + 1) / total) * (useAI ? 35 : 95));
    onStep({ phase: "regex", icon: "🔧", msg: `  ${fname} → ${found.length} issues`, pct });
    await pause(60);
  }

  const regexTotal = Object.values(allIssues).flat().length;
  onStep({ phase: "regex", icon: "✓", msg: `Rule engine complete: ${regexTotal} issues in ${Object.keys(allIssues).length} files`, pct: useAI ? 35 : 95 });

  /* ─── Phase 3: AI Deep Analysis ─── */
  if (useAI) {
    onStep({ phase: "ai", icon: "🤖", msg: `AI agent starting deep analysis with ${aiConfig.model}…`, pct: 38 });
    await pause(300);

    let aiFound = 0;
    for (let i = 0; i < total; i++) {
      throwIfAborted(signal);
      const fname = fnames[i];
      const code = files[fname];
      const existing = allIssues[fname] || [];

      try {
        onStep({ phase: "ai", icon: "💭", msg: `Analyzing ${fname}…`, thinking: true, pct: 38 + Math.round(((i + 0.2) / total) * 55) });

        const prompt = buildPrompt(fname, code, existing);
        const raw = await callAI(aiConfig, [
          { role: "system", content: WCAG_SYSTEM },
          { role: "user", content: prompt },
        ], { signal });

        const { thinking, issues } = parseResponse(raw, fname);

        if (thinking) {
          onStep({ phase: "ai", icon: "💭", msg: `  → ${thinking}` });
        }

        if (issues.length) {
          allIssues[fname] = [...(allIssues[fname] || []), ...issues];
          aiFound += issues.length;
          onStep({ phase: "ai", icon: "🔍", msg: `  AI found ${issues.length} new issue${issues.length > 1 ? "s" : ""} in ${fname}` });
        } else {
          onStep({ phase: "ai", icon: "✓", msg: `  No additional issues in ${fname}` });
        }
      } catch (err) {
        if (err.name === "AbortError" || signal?.aborted) throw new Error("Cancelled");
        onStep({ phase: "ai", icon: "⚠", msg: `  AI error on ${fname}: ${err.message}`, error: true });
      }

      onStep({ phase: "ai", pct: 38 + Math.round(((i + 1) / total) * 55) });
    }

    onStep({ phase: "ai", icon: "✓", msg: `AI analysis complete — ${aiFound} additional issue${aiFound !== 1 ? "s" : ""} found`, pct: 93 });
  }

  /* ─── Phase 4: Synthesis ─── */
  onStep({ phase: "done", icon: "📊", msg: "Synthesizing and prioritizing results…", pct: 97 });
  await pause(200);

  const finalTotal = Object.values(allIssues).flat().length;
  onStep({ phase: "done", icon: "✓", msg: `Done — ${finalTotal} total issues across ${Object.keys(allIssues).length} files`, pct: 100 });

  return allIssues;
}

/* ─── helpers ─── */
function pause(ms) { return new Promise((r) => setTimeout(r, ms)); }
function throwIfAborted(signal) { if (signal?.aborted) throw new Error("Cancelled"); }
