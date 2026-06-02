import { describe, it, expect } from "vitest";
import { detect } from "../src/engine/detect";

/* ═══════════════════════════════════════════════════
   Detection Engine Tests — All 24 Rules
   ═══════════════════════════════════════════════════ */

// ─── Perceivable ───

describe("missing-alt", () => {
  it("detects img without alt", () => {
    const issues = detect("f", `<img src="a.jpg" />`);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(true);
  });
  it("passes img with alt", () => {
    const issues = detect("f", `<img src="a.jpg" alt="photo" />`);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(false);
  });
});

describe("color-contrast", () => {
  it("detects #999 color", () => {
    const issues = detect("f", `<p style="color:#999">text</p>`);
    expect(issues.some((i) => i.ruleId === "color-contrast")).toBe(true);
  });
});

describe("autoplay-media", () => {
  it("detects video autoplay without muted/controls", () => {
    const issues = detect("f", `<video src="v.mp4" autoplay></video>`);
    expect(issues.some((i) => i.ruleId === "autoplay-media")).toBe(true);
  });
  it("passes autoplay with muted+controls", () => {
    const issues = detect("f", `<video src="v.mp4" autoplay muted controls></video>`);
    expect(issues.some((i) => i.ruleId === "autoplay-media")).toBe(false);
  });
});

describe("missing-label", () => {
  it("detects input without aria-label", () => {
    const issues = detect("f", `<input type="text" />`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(true);
  });
  it("skips hidden inputs", () => {
    const issues = detect("f", `<input type="hidden" />`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(false);
  });
  it("skips submit buttons", () => {
    const issues = detect("f", `<input type="submit" />`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(false);
  });
});

describe("heading-skip", () => {
  it("detects h1 → h4 skip", () => {
    const issues = detect("f", `<h1>Title</h1>\n<h4>Sub</h4>`);
    expect(issues.some((i) => i.ruleId === "heading-skip")).toBe(true);
  });
  it("passes h1 → h2 sequential", () => {
    const issues = detect("f", `<h1>Title</h1>\n<h2>Sub</h2>`);
    expect(issues.some((i) => i.ruleId === "heading-skip")).toBe(false);
  });
});

describe("table-no-headers", () => {
  it("detects table without th", () => {
    const issues = detect("f", `<table><tr><td>A</td></tr></table>`);
    expect(issues.some((i) => i.ruleId === "table-no-headers")).toBe(true);
  });
  it("passes table with th", () => {
    const issues = detect("f", `<table><tr><th>A</th></tr></table>`);
    expect(issues.some((i) => i.ruleId === "table-no-headers")).toBe(false);
  });
});

// ─── Operable ───

describe("missing-tabindex", () => {
  it("detects span onClick without tabindex", () => {
    const issues = detect("f", `<span onClick={() => {}}>click</span>`);
    expect(issues.some((i) => i.ruleId === "missing-tabindex")).toBe(true);
  });
});

describe("modal-focus", () => {
  it("detects fixed overlay without role=dialog", () => {
    const issues = detect("f", `<div style="position:fixed;width:100%;height:100%"></div>`);
    expect(issues.some((i) => i.ruleId === "modal-focus")).toBe(true);
  });
  it("passes with role=dialog", () => {
    const issues = detect("f", `<div style="position:fixed;width:100%" role="dialog"></div>`);
    expect(issues.some((i) => i.ruleId === "modal-focus")).toBe(false);
  });
});

describe("missing-skip-link", () => {
  it("detects nav without skip link", () => {
    const issues = detect("f", `<nav><a href="/">Home</a></nav>`);
    expect(issues.some((i) => i.ruleId === "missing-skip-link")).toBe(true);
  });
  it("passes when #main skip link exists", () => {
    const issues = detect("f", `<a href="#main">Skip</a><nav><a href="/">Home</a></nav>`);
    expect(issues.some((i) => i.ruleId === "missing-skip-link")).toBe(false);
  });
});

describe("empty-link", () => {
  it("detects a href='#' onClick without aria-label", () => {
    const issues = detect("f", `<a href="#" onClick={() => {}}>x</a>`);
    expect(issues.some((i) => i.ruleId === "empty-link")).toBe(true);
  });
});

describe("focus-outline-none", () => {
  it("detects inline outline:none", () => {
    const issues = detect("f", `<div style="outline: none">x</div>`);
    expect(issues.some((i) => i.ruleId === "focus-outline-none")).toBe(true);
  });
});

describe("meta-viewport-scalable", () => {
  it("detects user-scalable=no", () => {
    const issues = detect("f", `<meta name="viewport" content="width=device-width, user-scalable=no">`);
    expect(issues.some((i) => i.ruleId === "meta-viewport-scalable")).toBe(true);
  });
});

// ─── Understandable ───

describe("missing-lang", () => {
  it("detects html without lang", () => {
    const issues = detect("f", `<html><head></head><body></body></html>`);
    expect(issues.some((i) => i.ruleId === "missing-lang")).toBe(true);
  });
  it("passes html with lang", () => {
    const issues = detect("f", `<html lang="en"><head></head><body></body></html>`);
    expect(issues.some((i) => i.ruleId === "missing-lang")).toBe(false);
  });
});

describe("form-error", () => {
  it("detects required input without aria-describedby", () => {
    const issues = detect("f", `<input type="text" required />`);
    expect(issues.some((i) => i.ruleId === "form-error")).toBe(true);
  });
  it("passes with aria-describedby", () => {
    const issues = detect("f", `<input type="text" required aria-describedby="err" />`);
    expect(issues.some((i) => i.ruleId === "form-error")).toBe(false);
  });
});

describe("autocomplete-missing", () => {
  it("detects email input without autocomplete", () => {
    const issues = detect("f", `<input type="email" />`);
    expect(issues.some((i) => i.ruleId === "autocomplete-missing")).toBe(true);
  });
  it("passes with autocomplete", () => {
    const issues = detect("f", `<input type="email" autoComplete="email" />`);
    expect(issues.some((i) => i.ruleId === "autocomplete-missing")).toBe(false);
  });
});

describe("missing-title", () => {
  it("detects html without title", () => {
    const issues = detect("f", `<html lang="en"><head></head><body></body></html>`);
    expect(issues.some((i) => i.ruleId === "missing-title")).toBe(true);
  });
  it("passes with title", () => {
    const issues = detect("f", `<html lang="en"><head><title>Page</title></head><body></body></html>`);
    expect(issues.some((i) => i.ruleId === "missing-title")).toBe(false);
  });
});

// ─── Robust ───

describe("clickable-div", () => {
  it("detects div with onClick", () => {
    const issues = detect("f", `<div onClick={() => {}}>x</div>`);
    expect(issues.some((i) => i.ruleId === "clickable-div")).toBe(true);
  });
});

describe("icon-button", () => {
  it("detects i with icon class", () => {
    const issues = detect("f", `<i class="icon-close"></i>`);
    expect(issues.some((i) => i.ruleId === "icon-button")).toBe(true);
  });
});

describe("empty-button", () => {
  it("detects self-closing button", () => {
    const issues = detect("f", `<button />`);
    expect(issues.some((i) => i.ruleId === "empty-button")).toBe(true);
  });
});

describe("positive-tabindex", () => {
  it("detects tabindex > 0", () => {
    const issues = detect("f", `<div tabindex="5">x</div>`);
    expect(issues.some((i) => i.ruleId === "positive-tabindex")).toBe(true);
  });
  it("passes tabindex=0", () => {
    const issues = detect("f", `<div tabindex="0">x</div>`);
    expect(issues.some((i) => i.ruleId === "positive-tabindex")).toBe(false);
  });
});

describe("link-new-window", () => {
  it("detects target=_blank without rel or aria-label", () => {
    const issues = detect("f", `<a href="https://x.com" target="_blank">x</a>`);
    expect(issues.some((i) => i.ruleId === "link-new-window")).toBe(true);
  });
  it("passes with rel=noopener", () => {
    const issues = detect("f", `<a href="https://x.com" target="_blank" rel="noopener">x</a>`);
    expect(issues.some((i) => i.ruleId === "link-new-window")).toBe(false);
  });
});

describe("duplicate-id", () => {
  it("detects duplicate IDs", () => {
    const issues = detect("f", `<div id="x">a</div>\n<div id="x">b</div>`);
    expect(issues.filter((i) => i.ruleId === "duplicate-id").length).toBe(2);
  });
  it("passes unique IDs", () => {
    const issues = detect("f", `<div id="a">a</div>\n<div id="b">b</div>`);
    expect(issues.some((i) => i.ruleId === "duplicate-id")).toBe(false);
  });
});

describe("missing-main", () => {
  it("detects body without main", () => {
    const issues = detect("f", `<html lang="en"><head><title>T</title></head><body><div>x</div></body></html>`);
    expect(issues.some((i) => i.ruleId === "missing-main")).toBe(true);
  });
  it("passes with main", () => {
    const issues = detect("f", `<html lang="en"><head><title>T</title></head><body><main>x</main></body></html>`);
    expect(issues.some((i) => i.ruleId === "missing-main")).toBe(false);
  });
});

// ─── Multi-line & Comment handling ───

describe("multi-line tags", () => {
  it("detects issue on multi-line img", () => {
    const code = `<img\n  src="a.jpg"\n  class="hero"\n/>`;
    const issues = detect("f", code);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(true);
  });
});

describe("comment stripping", () => {
  it("ignores issues inside HTML comments", () => {
    const code = `<!-- <img src="a.jpg" /> -->`;
    const issues = detect("f", code);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(false);
  });
  it("ignores issues inside JSX comments", () => {
    const code = `{/* <img src="a.jpg" /> */}`;
    const issues = detect("f", code);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(false);
  });
});
