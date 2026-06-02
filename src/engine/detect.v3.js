/* ═══════════════════════════════════════════════════
   WCAG Detection Engine v3 — Production BFSI
   Multi-line, comment-aware, label/contrast/ARIA-aware
   ═══════════════════════════════════════════════════ */

import { contrastRatio, parseColor, suggestCompliant } from "./contrast.js";

/**
 * Strip comments to avoid false positives.
 * Preserves newlines so line numbers stay correct.
 */
function stripComments(code) {
  return code
    .replace(/(?<![:"'])\/\/.*$/gm, (m) => " ".repeat(m.length))
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "))
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "));
}

/**
 * Extract all HTML/JSX tags from code, handling multi-line tags.
 */
function extractTags(code) {
  const tags = [];
  // Match tags allowing JSX {} blocks (with one nesting level) and => arrows
  const regex = /<(\/?)([\w.-]+)((?:=>|[^>'"{}]|"[^"]*"|'[^']*'|\{(?:[^{}]|\{[^}]*\})*\})*)(\/?)\s*>/gs;
  let match;
  while ((match = regex.exec(code))) {
    const startIdx = match.index;
    const line = code.substring(0, startIdx).split("\n").length;
    tags.push({
      closing: !!match[1],
      name: match[2].toLowerCase(),
      attrs: match[3],
      selfClosing: !!match[4],
      line,
      raw: match[0],
      index: startIdx,
    });
  }
  return tags;
}

function getHeadingLevels(tags) {
  return tags
    .filter((t) => /^h[1-6]$/.test(t.name) && !t.closing)
    .map((t) => ({ level: parseInt(t.name[1]), line: t.line }));
}

/**
 * Check if an input has an associated <label> via for/id or wrapping.
 */
function hasAssociatedLabel(tag, tags, code) {
  // Check aria-label or aria-labelledby
  if (/aria-label(ledby)?\s*=/i.test(tag.attrs)) return true;

  // Check id and matching <label for="id">
  const idMatch = tag.attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
  if (idMatch) {
    const id = idMatch[1];
    const hasLabelFor = tags.some(
      (t) => t.name === "label" && !t.closing &&
        new RegExp(`(?:for|htmlFor)\\s*=\\s*["']${id}["']`, "i").test(t.attrs)
    );
    if (hasLabelFor) return true;
  }

  // Check if wrapped inside a <label>
  let labelDepth = 0;
  for (const t of tags) {
    if (t.index >= tag.index) break;
    if (t.name === "label" && !t.closing) labelDepth++;
    if (t.name === "label" && t.closing) labelDepth = Math.max(0, labelDepth - 1);
  }
  if (labelDepth > 0) return true;

  // Check placeholder (not ideal but accepted in some BFSI contexts)
  if (/placeholder\s*=/i.test(tag.attrs)) return false; // placeholder alone is NOT sufficient

  return false;
}

/**
 * Extract inline style color pairs from a tag
 */
function extractInlineColors(attrs) {
  const colors = {};
  const fgMatch = attrs.match(/(?:^|[;{,\s])color\s*:\s*['"]?([^;}"',]+)/i);
  const bgMatch = attrs.match(/background(?:-color)?\s*:\s*['"]?([^;}"',]+)/i);
  if (fgMatch) colors.fg = fgMatch[1].trim().replace(/['"]/g, "");
  if (bgMatch) colors.bg = bgMatch[1].trim().replace(/['"]/g, "");
  return colors;
}

export function detect(fname, code) {
  const issues = [];
  const cleaned = stripComments(code);
  const tags = extractTags(cleaned);
  const lines = code.split("\n");
  const snippet = (ln) => (lines[ln - 1] || "").trim().slice(0, 70);
  let idCounter = 0;
  const uid = () => `${fname}-${++idCounter}`;
  const issue = (ruleId, line, extra) => ({ id: uid(), ruleId, line, file: fname, snippet: snippet(line), ...extra });

  // ═══ FILE-LEVEL CHECKS ═══

  // missing-lang
  const htmlTag = tags.find((t) => t.name === "html" && !t.closing);
  if (htmlTag && !/\blang\s*=/i.test(htmlTag.attrs)) {
    issues.push({ id: uid(), file: fname, ruleId: "missing-lang", line: htmlTag.line, snippet: snippet(htmlTag.line) });
  }

  // missing-skip-link
  const hasNav = tags.some((t) => (t.name === "nav" || t.name === "header") && !t.closing);
  if (hasNav && !/#main|skip/i.test(cleaned)) {
    issues.push({ id: uid(), file: fname, ruleId: "missing-skip-link", line: 1, snippet: "No skip navigation link found" });
  }

  // heading-skip
  const headings = getHeadingLevels(tags);
  for (let i = 1; i < headings.length; i++) {
    if (headings[i].level > headings[i - 1].level + 1) {
      issues.push({ id: uid(), file: fname, ruleId: "heading-skip", line: headings[i].line, snippet: snippet(headings[i].line) });
    }
  }

  // missing-title
  if (htmlTag && !tags.some((t) => t.name === "title" && !t.closing)) {
    issues.push({ id: uid(), file: fname, ruleId: "missing-title", line: 1, snippet: "HTML document missing <title>" });
  }

  // missing-main
  if (tags.some((t) => t.name === "body" && !t.closing) && !tags.some((t) => t.name === "main" && !t.closing)) {
    issues.push({ id: uid(), file: fname, ruleId: "missing-main", line: 1, snippet: "Page missing <main> landmark" });
  }

  // duplicate-id
  const idMap = {};
  tags.forEach((t) => {
    if (t.closing) return;
    const m = t.attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    if (m) {
      if (!idMap[m[1]]) idMap[m[1]] = [];
      idMap[m[1]].push(t.line);
    }
  });
  Object.entries(idMap).forEach(([id, lns]) => {
    if (lns.length > 1) {
      lns.forEach((ln) => {
        issues.push({ id: uid(), file: fname, ruleId: "duplicate-id", line: ln, snippet: `Duplicate id="${id}"` });
      });
    }
  });

  // table-no-headers
  const tableTag = tags.find((t) => t.name === "table" && !t.closing);
  if (tableTag && !tags.some((t) => t.name === "th" && !t.closing)) {
    issues.push({ id: uid(), file: fname, ruleId: "table-no-headers", line: tableTag.line, snippet: snippet(tableTag.line) });
  }

  // missing-landmark: no nav, header, or main in HTML files
  if (htmlTag || /\.html?$/i.test(fname)) {
    const hasLandmark = tags.some((t) =>
      !t.closing && (
        ["nav", "main", "header", "footer", "aside"].includes(t.name) ||
        /role\s*=\s*["'](navigation|main|banner|contentinfo|complementary)["']/i.test(t.attrs)
      )
    );
    if (!hasLandmark && tags.length > 5) {
      issues.push({ id: uid(), file: fname, ruleId: "missing-landmark", line: 1, snippet: "No ARIA landmarks found" });
    }
  }

  // ═══ TAG-LEVEL CHECKS ═══
  tags.forEach((tag) => {
    if (tag.closing) return;
    const ln = tag.line;

    // missing-alt: <img> without alt
    if (tag.name === "img" && !/\balt\s*=/i.test(tag.attrs)) {
      // Check for role="presentation" or aria-hidden
      if (!/role\s*=\s*["']presentation["']/i.test(tag.attrs) && !/aria-hidden\s*=\s*["']true["']/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "missing-alt", line: ln, snippet: snippet(ln) });
      }
    }

    // clickable-div: <div> with onClick (React) or (click) (Angular)
    if (tag.name === "div" && (/\bonClick\b/i.test(tag.attrs) || /\(click\)\s*=/i.test(tag.attrs))) {
      // Ignore if it has role="button" or role="link"
      if (!/role\s*=\s*["'](button|link|tab|menuitem)["']/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "clickable-div", line: ln, snippet: snippet(ln) });
      }
    }

    // missing-label: <input>/<select>/<textarea> without accessible label
    if (["input", "select", "textarea"].includes(tag.name)) {
      const typeMatch = tag.attrs.match(/type\s*=\s*["'](\w+)["']/i);
      const type = typeMatch ? typeMatch[1].toLowerCase() : "text";
      if (!["hidden", "submit", "button", "reset", "image"].includes(type)) {
        if (!hasAssociatedLabel(tag, tags, code)) {
          issues.push({ id: uid(), file: fname, ruleId: "missing-label", line: ln, snippet: snippet(ln) });
        }
      }
    }

    // icon-button: <i> with icon class (Font Awesome, Material Icons, etc.)
    if (tag.name === "i" && /class\s*=\s*["'][^"']*(icon-|fa-|material-|bi-|ri-)/i.test(tag.attrs)) {
      if (!/aria-hidden\s*=\s*["']true["']/i.test(tag.attrs) && !/aria-label/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "icon-button", line: ln, snippet: snippet(ln) });
      }
    }

    // modal-focus: position:fixed that looks like a modal
    if (tag.name === "div" && /position\s*:\s*['"]?fixed/i.test(tag.attrs)) {
      if (/width\s*:\s*['"]?100/i.test(tag.attrs) || /height\s*:\s*['"]?100/i.test(tag.attrs) || /inset/i.test(tag.attrs)) {
        if (!/role\s*=\s*["']dialog["']/i.test(tag.attrs)) {
          issues.push({ id: uid(), file: fname, ruleId: "modal-focus", line: ln, snippet: snippet(ln) });
        }
      }
    }

    // empty-link: <a href="#" onClick>
    if (tag.name === "a" && /href\s*=\s*["']#["']/i.test(tag.attrs) && (/\bonClick\b/i.test(tag.attrs) || /\(click\)/i.test(tag.attrs))) {
      if (!/aria-label\s*=/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "empty-link", line: ln, snippet: snippet(ln) });
      }
    }

    // autoplay-media
    if ((tag.name === "video" || tag.name === "audio") && /\bautoplay\b/i.test(tag.attrs)) {
      if (!/\bmuted\b/i.test(tag.attrs) || !/\bcontrols\b/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "autoplay-media", line: ln, snippet: snippet(ln) });
      }
    }

    // missing-tabindex: <span onClick> without tabindex
    if (tag.name === "span" && (/\bonClick\b/i.test(tag.attrs) || /\(click\)/i.test(tag.attrs))) {
      if (!/tabindex/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "missing-tabindex", line: ln, snippet: snippet(ln) });
      }
      if (!/role\s*=/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "missing-role", line: ln, snippet: snippet(ln) });
      }
    }

    // form-error: <input required> without aria-describedby
    if (tag.name === "input" && /\brequired\b/i.test(tag.attrs) && !/aria-describedby/i.test(tag.attrs)) {
      issues.push({ id: uid(), file: fname, ruleId: "form-error", line: ln, snippet: snippet(ln) });
    }

    // empty-button: <button> that's self-closing or has no aria-label
    if (tag.name === "button" && !/aria-label\s*=/i.test(tag.attrs) && tag.selfClosing) {
      issues.push({ id: uid(), file: fname, ruleId: "empty-button", line: ln, snippet: snippet(ln) });
    }

    // positive-tabindex
    if (/tabindex\s*=\s*["']?([1-9]\d*)/i.test(tag.attrs)) {
      issues.push({ id: uid(), file: fname, ruleId: "positive-tabindex", line: ln, snippet: snippet(ln) });
    }

    // link-new-window
    if (tag.name === "a" && /target\s*=\s*["']_blank["']/i.test(tag.attrs)) {
      if (!/rel\s*=\s*["'][^"']*noopener/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "link-new-window", line: ln, snippet: snippet(ln) });
      }
    }

    // autocomplete-missing
    if (tag.name === "input") {
      const typeMatch = tag.attrs.match(/type\s*=\s*["'](\w+)["']/i);
      const type = typeMatch ? typeMatch[1].toLowerCase() : "text";
      if (["email", "password", "tel", "url", "name"].includes(type) && !/autocomplete\s*=/i.test(tag.attrs) && !/autoComplete\s*=/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "autocomplete-missing", line: ln, snippet: snippet(ln) });
      }
    }

    // meta-viewport-scalable
    if (tag.name === "meta" && /user-scalable\s*=\s*["']?no/i.test(tag.attrs)) {
      issues.push({ id: uid(), file: fname, ruleId: "meta-viewport-scalable", line: ln, snippet: snippet(ln) });
    }

    // focus-outline-none (inline)
    if (/outline\s*:\s*['"]?(none|0)\b/i.test(tag.attrs)) {
      issues.push({ id: uid(), file: fname, ruleId: "focus-outline-none", line: ln, snippet: snippet(ln) });
    }

    // aria-hidden on focusable: aria-hidden="true" on focusable elements
    if (/aria-hidden\s*=\s*["']true["']/i.test(tag.attrs)) {
      if (["a", "button", "input", "select", "textarea"].includes(tag.name) || /tabindex/i.test(tag.attrs)) {
        issues.push({ id: uid(), file: fname, ruleId: "aria-hidden-focusable", line: ln, snippet: snippet(ln) });
      }
    }

    // img-link-alt: <a> containing only an <img> — checked via context
    if (tag.name === "a" && !tag.selfClosing && !/aria-label/i.test(tag.attrs)) {
      // find content between this <a> and its </a>
      const aStart = tag.index + tag.raw.length;
      const closeIdx = cleaned.indexOf("</a>", aStart);
      if (closeIdx > -1) {
        const inner = cleaned.substring(aStart, closeIdx).trim();
        if (/^<img\b/i.test(inner) && !/\balt\s*=\s*["'][^"']+["']/i.test(inner)) {
          issues.push({ id: uid(), file: fname, ruleId: "img-link-alt", line: ln, snippet: snippet(ln) });
        }
      }
    }
  });

  // ═══ LINE-LEVEL CHECKS ═══
  const cleanedLines = cleaned.split("\n");
  cleanedLines.forEach((line, i) => {
    const ln = i + 1;

    // color-contrast: detect color values and check ratio
    const fgMatch = line.match(/(?:^|[;{,\s"':])color\s*:\s*['"]?([#\w]+(?:\([^)]+\))?)/i);
    let bgForLine = null;
    const bgMatch = line.match(/background(?:-color)?\s*:\s*['"]?([#\w]+(?:\([^)]+\))?)/i);
    if (bgMatch) bgForLine = parseColor(bgMatch[1]);

    if (fgMatch) {
      const fg = parseColor(fgMatch[1]);
      const bg = bgForLine || parseColor("#ffffff");
      if (fg && bg) {
        const ratio = contrastRatio(fg, bg);
        if (ratio !== null && ratio < 4.5) {
          const suggestion = suggestCompliant(fg, bg);
          issues.push({
            id: uid(), ruleId: "color-contrast", line: ln, snippet: snippet(ln),
            meta: { ratio: Math.round(ratio * 100) / 100, fg: fgMatch[1], bg: bgMatch?.[1] || "#ffffff", suggestion },
          });
        }
      }
    }

    // focus-outline-none in CSS
    if (/\.[\w-]+\s*\{[^}]*outline\s*:\s*(none|0)/i.test(line) || /:focus\s*\{[^}]*outline\s*:\s*(none|0)/i.test(line)) {
      if (!issues.some((x) => x.ruleId === "focus-outline-none" && x.line === ln)) {
        issues.push({ id: uid(), file: fname, ruleId: "focus-outline-none", line: ln, snippet: snippet(ln) });
      }
    }
  });

  return issues;
}
