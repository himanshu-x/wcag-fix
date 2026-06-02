/* ═══════════════════════════════════════════════════
   WCAG Auto-fix Engine — Context-aware Fixes
   ═══════════════════════════════════════════════════ */

/**
 * Apply fixes for an array of issues. Returns { fixed, applied }.
 * Each issue is applied sequentially so line changes propagate.
 */
export function applyFix(code, issues) {
  let current = code;
  const applied = [];
  for (const issue of issues) {
    const fixer = FIXERS[issue.ruleId];
    if (!fixer) continue;
    const result = fixer(issue, current);
    if (result) {
      current = result.fixed;
      applied.push(result.diff);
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
    const fixed = line.replace(/#999\b/gi, "#595959");
    return patch(code, issue.line, fixed, "color: #999 → #595959 (7:1 ratio)");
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
    const label = nameAttr || typeAttr || "input";
    const fixed = line.replace(/<input\b/i, `<input aria-label="${label}"`);
    return patch(code, issue.line, fixed, `+ aria-label="${label}"`);
  },

  "heading-skip": (issue, code) => {
    const lines = code.split("\n");
    const ln = issue.line;
    const curLine = lines[ln - 1];
    // Find current heading level
    const curMatch = curLine.match(/<h([1-6])\b/i);
    if (!curMatch) return null;
    const curLevel = parseInt(curMatch[1]);
    // Find previous heading in the file
    let prevLevel = 0;
    for (let i = ln - 2; i >= 0; i--) {
      const m = lines[i].match(/<h([1-6])\b/i);
      if (m) { prevLevel = parseInt(m[1]); break; }
    }
    const correctLevel = prevLevel ? prevLevel + 1 : 1;
    if (correctLevel === curLevel) return null;
    const fixed = curLine
      .replace(new RegExp(`<h${curLevel}\\b`, "i"), `<h${correctLevel}`)
      .replace(new RegExp(`</h${curLevel}>`, "i"), `</h${correctLevel}>`);
    return patch(code, issue.line, fixed, `h${curLevel} → h${correctLevel} (context-aware)`);
  },

  "table-no-headers": (issue, code) => {
    const fixed = code.replace(/<td\b/gi, (match, offset) => {
      // Only convert the first row's <td> to <th>
      const before = code.substring(0, offset);
      const trCount = (before.match(/<tr\b/gi) || []).length;
      return trCount <= 1 ? "<th scope=\"col\"" : match;
    }).replace(/<\/td>/gi, (match, offset) => {
      const before = code.substring(0, offset);
      const trCount = (before.match(/<tr\b/gi) || []).length;
      return trCount <= 1 ? "</th>" : match;
    });
    return { fixed, diff: "First row <td> → <th scope='col'>" };
  },

  // ─── Operable ───

  "missing-tabindex": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<span\b/i, `<span tabIndex="0" role="button"`);
    return patch(code, issue.line, fixed, `+ tabIndex="0" role="button"`);
  },

  "modal-focus": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<div\b/i, `<div role="dialog" aria-modal="true" aria-labelledby="dialog-title"`);
    return patch(code, issue.line, fixed, `+ role="dialog" aria-modal aria-labelledby`);
  },

  "missing-skip-link": (issue, code) => {
    const fixed = code.replace(
      /(<(?:nav|header)\b)/i,
      `<a href="#main-content" className="sr-only">Skip to main content</a>\n$1`
    );
    return { fixed, diff: `+ skip navigation link before nav/header` };
  },

  "empty-link": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<a\b/i, `<a aria-label="Action link"`);
    return patch(code, issue.line, fixed, `+ aria-label on empty link`);
  },

  "focus-outline-none": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/outline\s*:\s*(none|0)\b/gi, "outline: 2px solid #4f46e5");
    return patch(code, issue.line, fixed, "outline: none → outline: 2px solid #4f46e5");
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
    const acMap = { email: "email", password: "current-password", tel: "tel" };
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
    const line = getLine(code, issue.line);
    const fixed = line
      .replace(/<div\b/i, "<button")
      .replace(/<\/div>/, "</button>");
    return patch(code, issue.line, fixed, "div[onClick] → button");
  },

  "icon-button": (issue, code) => {
    const line = getLine(code, issue.line);
    const label = line.match(/class\s*=\s*["']icon-([^"'\s]+)/)?.[1] || "icon";
    const fixed = line.replace(/<i\b/i, `<i aria-hidden="true"`) + `\n<span className="sr-only">${label}</span>`;
    return patch(code, issue.line, fixed, `+ aria-hidden + sr-only "${label}"`);
  },

  "empty-button": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/<button\b/i, `<button aria-label="Action"`);
    return patch(code, issue.line, fixed, `+ aria-label on empty button`);
  },

  "positive-tabindex": (issue, code) => {
    const line = getLine(code, issue.line);
    const fixed = line.replace(/tabindex\s*=\s*["']?\d+["']?/i, `tabIndex="0"`);
    return patch(code, issue.line, fixed, `tabindex=N → tabIndex="0"`);
  },

  "link-new-window": (issue, code) => {
    const line = getLine(code, issue.line);
    let fixed = line;
    if (!/rel\s*=/i.test(fixed)) {
      fixed = fixed.replace(/target\s*=\s*["']_blank["']/i, `target="_blank" rel="noopener noreferrer"`);
    }
    if (!/aria-label/i.test(fixed)) {
      fixed = fixed.replace(/<a\b/i, `<a aria-label="Opens in new window"`);
    }
    return patch(code, issue.line, fixed, `+ rel="noopener noreferrer" + aria-label`);
  },

  "duplicate-id": (_issue, _code) => {
    // Cannot auto-fix: requires developer knowledge of intended ID usage
    return null;
  },

  "missing-main": (_issue, _code) => {
    // Cannot safely auto-fix: requires wrapping the correct content
    return null;
  },
};

/* ─── helpers ─── */

function getLine(code, lineNum) {
  return code.split("\n")[lineNum - 1] || "";
}

function patch(code, lineNum, newLine, diff) {
  const lines = code.split("\n");
  lines[lineNum - 1] = newLine;
  return { fixed: lines.join("\n"), diff };
}
