/* ═══════════════════════════════════════════════════
   WCAG Auto-fix Engine v3 — Line-shift aware
   ═══════════════════════════════════════════════════ */

import { suggestCompliant, parseColor } from "./contrast.js";

/**
 * Apply fixes for an array of issues.
 * Sorts by line descending to avoid line-shift issues.
 * Returns { fixed, applied }.
 */
export function applyFix(code, issues) {
  // Sort by line descending so fixes at bottom don't shift lines above
  const sorted = [...issues].sort((a, b) => b.line - a.line);
  let current = code;
  const applied = [];

  for (const issue of sorted) {
    const fixer = FIXERS[issue.ruleId];
    if (!fixer) continue;
    try {
      const result = fixer(issue, current);
      if (result) {
        current = result.fixed;
        applied.unshift(result.diff); // unshift to maintain original order
      }
    } catch (e) {
      console.warn(`wcag-agent: fix failed for ${issue.ruleId} at line ${issue.line}:`, e);
    }
  }

  return { fixed: current, applied };
}

const FIXERS = {
  // ─── Perceivable ───

  "missing-alt": (issue, code) => {
    const line = getLine(code, issue.line);
    const fname = line.match(/src\s*=\s*["']([^"']+)["']/)?.[1] || "image";
    const alt = fname.replace(/.*\//, "").replace(/\.\w+$/, "").replace(/[-_]/g, " ");
    const fixed = line.replace(/<img\b/i, `<img alt="${alt}"`);
    return patch(code, issue.line, fixed, `+ alt="${alt}"`);
  },

  "color-contrast": (issue, code) => {
    const line = getLine(code, issue.line);
    const meta = issue.meta;
    if (meta?.suggestion) {
      const fixed = line.replace(
        new RegExp(escapeRegex(meta.fg), "gi"),
        meta.suggestion.hex
      );
      return patch(code, issue.line, fixed, `${meta.fg} → ${meta.suggestion.hex} (${meta.suggestion.ratio}:1 ratio)`);
    }
    // Fallback: replace common low-contrast colors
    const fixed = line.replace(/#999\b/gi, "#595959").replace(/#aaa\b/gi, "#595959").replace(/#ccc\b/gi, "#595959");
    if (fixed !== line) return patch(code, issue.line, fixed, "Adjusted low-contrast color");
    return null;
  },

  "autoplay-media": (issue, code) => {
    const line = getLine(code, issue.line);
    let fixed = line;
    if (!/\bmuted\b/i.test(fixed)) fixed = fixed.replace(/\bautoplay\b/i, "autoplay muted");
    if (!/\bcontrols\b/i.test(fixed)) fixed = fixed.replace(/>/, " controls>");
    return patch(code, issue.line, fixed, "+ muted controls");
  },

  "missing-label": (issue, code) => {
    const line = getLine(code, issue.line);
    const nameAttr = line.match(/name\s*=\s*["']([^"']+)["']/)?.[1];
    const typeAttr = line.match(/type\s*=\s*["']([^"']+)["']/)?.[1];
    const placeholder = line.match(/placeholder\s*=\s*["']([^"']+)["']/)?.[1];
    const label = nameAttr || placeholder || typeAttr || "input";
    const tag = line.match(/<(input|select|textarea)\b/i)?.[1] || "input";
    const fixed = line.replace(new RegExp(`<${tag}\\b`, "i"), `<${tag} aria-label="${label}"`);
    return patch(code, issue.line, fixed, `+ aria-label="${label}"`);
  },

  "heading-skip": (issue, code) => {
    const eol = code.includes("\r\n") ? "\r\n" : "\n";
    const lines = code.split(eol);
    const curLine = lines[issue.line - 1];
    const curMatch = curLine.match(/<h([1-6])\b/i);
    if (!curMatch) return null;
    const curLevel = parseInt(curMatch[1]);
    let prevLevel = 0;
    for (let i = issue.line - 2; i >= 0; i--) {
      const m = lines[i].match(/<h([1-6])\b/i);
      if (m) { prevLevel = parseInt(m[1]); break; }
    }
    const correctLevel = prevLevel ? prevLevel + 1 : 1;
    if (correctLevel === curLevel) return null;
    const fixed = curLine
      .replace(new RegExp(`<h${curLevel}\\b`, "i"), `<h${correctLevel}`)
      .replace(new RegExp(`</h${curLevel}>`, "i"), `</h${correctLevel}>`);
    return patch(code, issue.line, fixed, `h${curLevel} → h${correctLevel}`);
  },

  "table-no-headers": (issue, code) => {
    // Only convert first <tr>'s <td> to <th>
    const eol = code.includes("\r\n") ? "\r\n" : "\n";
    const lines = code.split(eol);
    let inFirstRow = false;
    let firstRowDone = false;
    let rowCount = 0;
    const result = [];

    for (let i = 0; i < lines.length; i++) {
      let line = lines[i];
      if (!firstRowDone) {
        if (/<tr\b/i.test(line)) {
          rowCount++;
          if (rowCount === 1) inFirstRow = true;
        }
        if (inFirstRow) {
          line = line.replace(/<td\b/gi, '<th scope="col"').replace(/<\/td>/gi, "</th>");
        }
        if (/<\/tr>/i.test(line) && inFirstRow) {
          inFirstRow = false;
          firstRowDone = true;
        }
      }
      result.push(line);
    }
    return { fixed: result.join(eol), diff: "First row <td> → <th scope='col'>" };
  },

  "img-link-alt": (issue, code) => {
    const line = getLine(code, issue.line);
    // Add aria-label to the <a> tag
    const fixed = line.replace(/<a\b/i, `<a aria-label="Link"`);
    return patch(code, issue.line, fixed, `+ aria-label on image link`);
  },

  // ─── Operable ───

  "missing-tabindex": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<span\b/i, `<span tabIndex="0"`);
    return patch(code, issue.line, fixed, `+ tabIndex="0"`);
  },

  "missing-role": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<span\b/i, `<span role="button"`);
    return patch(code, issue.line, fixed, `+ role="button"`);
  },

  "modal-focus": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<div\b/i, `<div role="dialog" aria-modal="true" aria-labelledby="dialog-title"`);
    return patch(code, issue.line, fixed, `+ role="dialog" aria-modal aria-labelledby`);
  },

  "missing-skip-link": (issue, code) => {
    const fixed = code.replace(
      /(<(?:nav|header)\b)/i,
      `<a href="#main-content" class="sr-only focus:not-sr-only">Skip to main content</a>\n$1`
    );
    return { fixed, diff: `+ skip navigation link` };
  },

  "empty-link": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<a\b/i, `<a aria-label="Action link"`);
    return patch(code, issue.line, fixed, `+ aria-label on empty link`);
  },

  "focus-outline-none": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/outline\s*:\s*(none|0)\b/gi, "outline: 2px solid #4f46e5; outline-offset: 2px");
    return patch(code, issue.line, fixed, "outline: none → visible focus ring");
  },

  "meta-viewport-scalable": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/,?\s*user-scalable\s*=\s*no/gi, "");
    return patch(code, issue.line, fixed, "Removed user-scalable=no");
  },

  // ─── Understandable ───

  "missing-lang": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<html\b/i, `<html lang="en"`);
    return patch(code, issue.line, fixed, `+ lang="en"`);
  },

  "form-error": (issue, code) => {
    const line = getLine(code, issue.line);
    const nameAttr = line.match(/name\s*=\s*["']([^"']+)["']/)?.[1] || "field";
    const errorId = `${nameAttr}-error`;
    const fixed = line.replace(/<input\b/i, `<input aria-describedby="${errorId}"`);
    return patch(code, issue.line, fixed, `+ aria-describedby="${errorId}"`);
  },

  "autocomplete-missing": (issue, code) => {
    const line = getLine(code, issue.line);
    const typeMatch = line.match(/type\s*=\s*["'](\w+)["']/i);
    const type = typeMatch ? typeMatch[1].toLowerCase() : "text";
    const acMap = { email: "email", password: "current-password", tel: "tel", url: "url", name: "name" };
    const acVal = acMap[type] || "on";
    const fixed = line.replace(/<input\b/i, `<input autoComplete="${acVal}"`);
    return patch(code, issue.line, fixed, `+ autoComplete="${acVal}"`);
  },

  "missing-title": (issue, code) => {
    const fixed = code.replace(/<head\b[^>]*>/i, (m) => `${m}\n  <title>Accessible Page</title>`);
    return { fixed, diff: `+ <title>Accessible Page</title>` };
  },

  // ─── Robust ───

  "clickable-div": (issue, code) => {
    const eol = code.includes("\r\n") ? "\r\n" : "\n";
    const lines = code.split(eol);
    const idx = issue.line - 1;
    // Replace opening tag
    lines[idx] = lines[idx].replace(/<div\b/i, "<button");
    // Find matching closing tag — track nesting depth
    const tagName = lines[idx].match(/<(button)\b/i)?.[1]?.toLowerCase() || "div";
    let depth = 1;
    for (let i = idx; i < lines.length; i++) {
      const opens = (i === idx)
        ? (lines[i].match(new RegExp(`<${tagName}\\b`, "gi")) || []).length - 1
        : (lines[i].match(new RegExp(`<${tagName}\\b`, "gi")) || []).length;
      const closes = (lines[i].match(new RegExp(`</${tagName}\\s*>`, "gi")) || []).length
                   + (lines[i].match(new RegExp(`</div\\s*>`, "gi")) || []).length;
      // On the opening line we already counted the first open, so only add extras
      if (i === idx) {
        // Count div opens/closes on opening line (the tag was already renamed to button)
        const divCloses = (lines[i].match(/<\/div\s*>/gi) || []).length;
        if (divCloses > 0) {
          // closing is on same line
          lines[i] = lines[i].replace(/<\/div\s*>/i, "</button>");
          break;
        }
      } else {
        const divOpens = (lines[i].match(/<div\b/gi) || []).length;
        depth += divOpens;
        const divCloses = (lines[i].match(/<\/div\s*>/gi) || []).length;
        for (let c = 0; c < divCloses; c++) {
          depth--;
          if (depth === 0) {
            // Replace only the specific closing </div> that matches
            lines[i] = lines[i].replace(/<\/div\s*>/i, "</button>");
            break;
          }
        }
        if (depth === 0) break;
      }
    }
    const fixed = lines.join(eol);
    if (fixed === code) return null;
    return { fixed, diff: `⚡ L${issue.line}: div[onClick] → <button>` };
  },

  "icon-button": (issue, code) => {
    const line = getLine(code, issue.line);
    const label = line.match(/class\s*=\s*["'][^"]*(?:icon-|fa-|ri-)([^"'\s]+)/)?.[1] || "icon";
    const fixed = line.replace(/<i\b/i, `<i aria-hidden="true"`) + `\n<span class="sr-only">${label}</span>`;
    return patch(code, issue.line, fixed, `+ aria-hidden + sr-only "${label}"`);
  },

  "empty-button": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<button\b/i, `<button aria-label="Action"`);
    return patch(code, issue.line, fixed, `+ aria-label on empty button`);
  },

  "positive-tabindex": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/tabindex\s*=\s*["']?\d+["']?/i, `tabindex="0"`);
    return patch(code, issue.line, fixed, `tabindex=N → tabindex="0"`);
  },

  "link-new-window": (issue, code) => {
    const line = getLine(code, issue.line);
    let fixed = line;
    if (/rel\s*=/i.test(fixed)) {
      // Append noopener noreferrer to existing rel value
      fixed = fixed.replace(/rel\s*=\s*["']([^"']*)["']/i, (m, v) => {
        const vals = new Set(v.split(/\s+/).filter(Boolean));
        vals.add("noopener"); vals.add("noreferrer");
        return `rel="${[...vals].join(" ")}"`;
      });
    } else {
      fixed = fixed.replace(/target\s*=\s*["']_blank["']/i, `target="_blank" rel="noopener noreferrer"`);
    }
    return patch(code, issue.line, fixed, `+ rel="noopener noreferrer"`);
  },

  "aria-hidden-focusable": (issue, code) => {
    const line = getLine(code, issue.line);
    // Remove aria-hidden from focusable elements
    const fixed = line.replace(/\s*aria-hidden\s*=\s*["']true["']/gi, "");
    return patch(code, issue.line, fixed, "Removed aria-hidden from focusable element");
  },

  "duplicate-id": () => null,
  "missing-main": () => null,
  "missing-landmark": () => null,
};

/* ─── helpers ─── */

function getLine(code, lineNum) {
  return code.split(/\r?\n/)[lineNum - 1] || "";
}

function patch(code, lineNum, newLine, diff) {
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  const lines = code.split(eol);
  lines[lineNum - 1] = newLine;
  return { fixed: lines.join(eol), diff };
}

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
