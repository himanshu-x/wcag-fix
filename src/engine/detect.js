/* ═══════════════════════════════════════════════════
   WCAG Detection Engine v2 — Multi-line & Comment-aware
   ═══════════════════════════════════════════════════ */

/**
 * Strip comments to avoid false positives.
 * Preserves newlines so line numbers stay correct.
 */
function stripComments(code) {
  return code
    .replace(/(?<![:"'])\/\/.*$/gm, (m) => " ".repeat(m.length))               // single-line JS
    .replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))             // multi-line JS
    .replace(/<!--[\s\S]*?-->/g, (m) => m.replace(/[^\n]/g, " "))              // HTML comments
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, (m) => m.replace(/[^\n]/g, " "));        // JSX comments
}

/**
 * Extract all HTML/JSX tags from code, handling multi-line tags.
 * Returns array of { name, attrs, line, raw }
 */
function extractTags(code) {
  const tags = [];
  const regex = /<(\/?)([\w.-]+)([^>]*?)(\/?)>/gs;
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
    });
  }
  return tags;
}

/**
 * Build actual heading hierarchy from tags.
 * Returns which heading levels appear in order.
 */
function getHeadingLevels(tags) {
  return tags
    .filter((t) => /^h[1-6]$/.test(t.name) && !t.closing)
    .map((t) => ({ level: parseInt(t.name[1]), line: t.line }));
}

/**
 * Check if file contains an element with a specific id.
 */
function hasId(code, id) {
  return new RegExp(`id\\s*=\\s*["']${id}["']`, "i").test(code);
}

export function detect(fname, code) {
  const issues = [];
  const cleaned = stripComments(code);
  const tags = extractTags(cleaned);
  const lines = code.split("\n");
  const snippet = (ln) => (lines[ln - 1] || "").trim().slice(0, 70);

  // ═══ FILE-LEVEL CHECKS ═══

  // missing-lang: <html> without lang
  const htmlTag = tags.find((t) => t.name === "html" && !t.closing);
  if (htmlTag && !/\blang\s*=/i.test(htmlTag.attrs)) {
    issues.push({ id: `${fname}-lang-${htmlTag.line}`, ruleId: "missing-lang", line: htmlTag.line, snippet: snippet(htmlTag.line) });
  }

  // missing-skip-link: has <nav>/<header> but no skip link
  const hasNav = tags.some((t) => (t.name === "nav" || t.name === "header") && !t.closing);
  if (hasNav && !/#main|skip/i.test(cleaned)) {
    issues.push({ id: `${fname}-skip-1`, ruleId: "missing-skip-link", line: 1, snippet: "No skip navigation link found" });
  }

  // heading-skip: context-aware heading hierarchy
  const headings = getHeadingLevels(tags);
  for (let i = 1; i < headings.length; i++) {
    const prev = headings[i - 1].level;
    const curr = headings[i].level;
    if (curr > prev + 1) {
      issues.push({ id: `${fname}-h-${headings[i].line}`, ruleId: "heading-skip", line: headings[i].line, snippet: snippet(headings[i].line) });
    }
  }

  // missing-title: HTML file without <title>
  if (htmlTag && !tags.some((t) => t.name === "title" && !t.closing)) {
    issues.push({ id: `${fname}-title-1`, ruleId: "missing-title", line: 1, snippet: "HTML document missing <title>" });
  }

  // missing-main: has <body> but no <main>
  if (tags.some((t) => t.name === "body" && !t.closing) && !tags.some((t) => t.name === "main" && !t.closing)) {
    issues.push({ id: `${fname}-main-1`, ruleId: "missing-main", line: 1, snippet: "Page missing <main> landmark" });
  }

  // duplicate-id: find ids that appear multiple times
  const idMap = {};
  tags.forEach((t) => {
    if (t.closing) return;
    const m = t.attrs.match(/\bid\s*=\s*["']([^"']+)["']/i);
    if (m) {
      const id = m[1];
      if (!idMap[id]) idMap[id] = [];
      idMap[id].push(t.line);
    }
  });
  Object.entries(idMap).forEach(([id, lns]) => {
    if (lns.length > 1) {
      lns.forEach((ln) => {
        issues.push({ id: `${fname}-dupid-${ln}-${id}`, ruleId: "duplicate-id", line: ln, snippet: `Duplicate id="${id}"` });
      });
    }
  });

  // table-no-headers: <table> without any <th>
  const tableTag = tags.find((t) => t.name === "table" && !t.closing);
  if (tableTag && !tags.some((t) => t.name === "th" && !t.closing)) {
    issues.push({ id: `${fname}-tbl-${tableTag.line}`, ruleId: "table-no-headers", line: tableTag.line, snippet: snippet(tableTag.line) });
  }

  // ═══ TAG-LEVEL CHECKS ═══
  tags.forEach((tag) => {
    if (tag.closing) return;
    const ln = tag.line;

    // missing-alt: <img> without alt
    if (tag.name === "img" && !/\balt\s*=/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-img-${ln}`, ruleId: "missing-alt", line: ln, snippet: snippet(ln) });
    }

    // clickable-div: <div> with onClick
    if (tag.name === "div" && /\bonClick\b/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-div-${ln}`, ruleId: "clickable-div", line: ln, snippet: snippet(ln) });
    }

    // missing-label: <input> without aria-label (skip hidden, submit, button)
    if (tag.name === "input") {
      const typeMatch = tag.attrs.match(/type\s*=\s*["'](\w+)["']/i);
      const type = typeMatch ? typeMatch[1].toLowerCase() : "text";
      if (!["hidden", "submit", "button", "reset", "image"].includes(type) && !/\baria-label\s*=/i.test(tag.attrs)) {
        issues.push({ id: `${fname}-inp-${ln}`, ruleId: "missing-label", line: ln, snippet: snippet(ln) });
      }
    }

    // icon-button: <i> with icon class
    if (tag.name === "i" && /class\s*=\s*["']icon-/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-ico-${ln}`, ruleId: "icon-button", line: ln, snippet: snippet(ln) });
    }

    // modal-focus: position:fixed that looks like a modal overlay (full dimensions)
    if (tag.name === "div" && /position\s*:\s*['"]?fixed/i.test(tag.attrs)) {
      if (/width\s*:\s*['"]?100/i.test(tag.attrs) || /height\s*:\s*['"]?100/i.test(tag.attrs) || /inset/i.test(tag.attrs)) {
        if (!/role\s*=\s*["']dialog["']/i.test(tag.attrs)) {
          issues.push({ id: `${fname}-modal-${ln}`, ruleId: "modal-focus", line: ln, snippet: snippet(ln) });
        }
      }
    }

    // empty-link: <a href="#" onClick>
    if (tag.name === "a" && /href\s*=\s*["']#["']/i.test(tag.attrs) && /\bonClick\b/i.test(tag.attrs)) {
      if (!/aria-label\s*=/i.test(tag.attrs)) {
        issues.push({ id: `${fname}-lnk-${ln}`, ruleId: "empty-link", line: ln, snippet: snippet(ln) });
      }
    }

    // autoplay-media: <video>/<audio> with autoplay but missing muted/controls
    if ((tag.name === "video" || tag.name === "audio") && /\bautoplay\b/i.test(tag.attrs)) {
      if (!/\bmuted\b/i.test(tag.attrs) || !/\bcontrols\b/i.test(tag.attrs)) {
        issues.push({ id: `${fname}-media-${ln}`, ruleId: "autoplay-media", line: ln, snippet: snippet(ln) });
      }
    }

    // missing-tabindex: <span onClick> without tabindex
    if (tag.name === "span" && /\bonClick\b/i.test(tag.attrs) && !/tabindex/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-tab-${ln}`, ruleId: "missing-tabindex", line: ln, snippet: snippet(ln) });
    }

    // form-error: <input required> without aria-describedby
    if (tag.name === "input" && /\brequired\b/i.test(tag.attrs) && !/aria-describedby/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-ferr-${ln}`, ruleId: "form-error", line: ln, snippet: snippet(ln) });
    }

    // empty-button: <button> without text content or aria-label
    if (tag.name === "button" && !/aria-label\s*=/i.test(tag.attrs) && tag.selfClosing) {
      issues.push({ id: `${fname}-ebtn-${ln}`, ruleId: "empty-button", line: ln, snippet: snippet(ln) });
    }

    // positive-tabindex: tabindex > 0
    if (/tabindex\s*=\s*["']?([1-9]\d*)/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-ptab-${ln}`, ruleId: "positive-tabindex", line: ln, snippet: snippet(ln) });
    }

    // link-new-window: target="_blank" without rel="noopener" or aria warning
    if (tag.name === "a" && /target\s*=\s*["']_blank["']/i.test(tag.attrs)) {
      if (!/rel\s*=\s*["'][^"']*noopener/i.test(tag.attrs) && !/aria-label/i.test(tag.attrs)) {
        issues.push({ id: `${fname}-lnw-${ln}`, ruleId: "link-new-window", line: ln, snippet: snippet(ln) });
      }
    }

    // autocomplete-missing: login/payment inputs without autocomplete
    if (tag.name === "input") {
      const typeMatch = tag.attrs.match(/type\s*=\s*["'](\w+)["']/i);
      const type = typeMatch ? typeMatch[1].toLowerCase() : "text";
      if (["email", "password", "tel"].includes(type) && !/autocomplete\s*=/i.test(tag.attrs)) {
        issues.push({ id: `${fname}-ac-${ln}`, ruleId: "autocomplete-missing", line: ln, snippet: snippet(ln) });
      }
    }

    // meta-viewport-scalable: user-scalable=no
    if (tag.name === "meta" && /user-scalable\s*=\s*["']?no/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-vp-${ln}`, ruleId: "meta-viewport-scalable", line: ln, snippet: snippet(ln) });
    }

    // focus-outline-none: outline:none or outline:0 in inline styles
    if (/outline\s*:\s*['"]?(none|0)\b/i.test(tag.attrs)) {
      issues.push({ id: `${fname}-foc-${ln}`, ruleId: "focus-outline-none", line: ln, snippet: snippet(ln) });
    }
  });

  // ═══ LINE-LEVEL CHECKS (for non-tag patterns) ═══
  const cleanedLines = cleaned.split("\n");
  cleanedLines.forEach((line, i) => {
    const ln = i + 1;

    // color-contrast: #999 in styles
    if (/color\s*:\s*['"]?#999/i.test(line)) {
      issues.push({ id: `${fname}-cc-${ln}`, ruleId: "color-contrast", line: ln, snippet: snippet(ln) });
    }

    // focus-outline-none: in CSS files or style blocks
    if (/\.[\w-]+\s*\{[^}]*outline\s*:\s*(none|0)/i.test(line) || /:focus\s*\{[^}]*outline\s*:\s*(none|0)/i.test(line)) {
      if (!issues.some((x) => x.ruleId === "focus-outline-none" && x.line === ln)) {
        issues.push({ id: `${fname}-focss-${ln}`, ruleId: "focus-outline-none", line: ln, snippet: snippet(ln) });
      }
    }
  });

  return issues;
}
