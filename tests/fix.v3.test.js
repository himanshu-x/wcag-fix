import { describe, it, expect } from "vitest";
import { applyFix } from "../src/engine/fix.v3";

describe("fix v3 — missing-alt", () => {
  it("adds alt derived from filename", () => {
    const code = `<img src="/images/hero-banner.jpg" />`;
    const result = applyFix(code, [{ ruleId: "missing-alt", line: 1 }]);
    expect(result.fixed).toContain('alt="hero banner"');
    expect(result.applied.length).toBe(1);
  });
});

describe("fix v3 — color-contrast", () => {
  it("applies suggested color", () => {
    const code = `<p style="color:#999">text</p>`;
    const result = applyFix(code, [{ ruleId: "color-contrast", line: 1, meta: { fg: "#999", bg: "#ffffff", suggestion: { hex: "#595959", ratio: 7.0 } } }]);
    expect(result.fixed).toContain("#595959");
  });
  it("fallback replaces #999", () => {
    const code = `<p style="color:#999">text</p>`;
    const result = applyFix(code, [{ ruleId: "color-contrast", line: 1, meta: { fg: "#999" } }]);
    expect(result.fixed).toContain("#595959");
  });
});

describe("fix v3 — clickable-div", () => {
  it("converts div to button", () => {
    const code = `<div onClick={() => {}}>Click</div>`;
    const result = applyFix(code, [{ ruleId: "clickable-div", line: 1 }]);
    expect(result.fixed).toContain("<button");
    expect(result.fixed).toContain("</button>");
  });
});

describe("fix v3 — missing-label", () => {
  it("adds aria-label from name attr", () => {
    const code = `<input type="text" name="username" />`;
    const result = applyFix(code, [{ ruleId: "missing-label", line: 1 }]);
    expect(result.fixed).toContain('aria-label="username"');
  });
  it("adds aria-label from placeholder", () => {
    const code = `<input type="text" placeholder="Search..." />`;
    const result = applyFix(code, [{ ruleId: "missing-label", line: 1 }]);
    expect(result.fixed).toContain('aria-label="Search..."');
  });
  it("adds aria-label to select", () => {
    const code = `<select name="country"><option>US</option></select>`;
    const result = applyFix(code, [{ ruleId: "missing-label", line: 1 }]);
    expect(result.fixed).toContain('aria-label="country"');
  });
});

describe("fix v3 — heading-skip", () => {
  it("adjusts heading to correct level", () => {
    const code = `<h1>Title</h1>\n<h4>Subtitle</h4>`;
    const result = applyFix(code, [{ ruleId: "heading-skip", line: 2 }]);
    expect(result.fixed).toContain("<h2>");
    expect(result.fixed).toContain("</h2>");
  });
});

describe("fix v3 — line-shift handling", () => {
  it("fixes multiple issues without line shift corruption", () => {
    const code = `<div onClick={() => {}}>A</div>\n<img src="a.jpg" />\n<div onClick={() => {}}>B</div>`;
    const result = applyFix(code, [
      { ruleId: "clickable-div", line: 1 },
      { ruleId: "missing-alt", line: 2 },
      { ruleId: "clickable-div", line: 3 },
    ]);
    expect(result.fixed).toContain('<button onClick={() => {}}>A</button>');
    expect(result.fixed).toContain('alt="a"');
    expect(result.fixed).toContain('<button onClick={() => {}}>B</button>');
    expect(result.applied.length).toBe(3);
  });
});

describe("fix v3 — unfixable rules", () => {
  it("skips duplicate-id", () => {
    const code = `<div id="x">a</div>`;
    const result = applyFix(code, [{ ruleId: "duplicate-id", line: 1 }]);
    expect(result.applied.length).toBe(0);
    expect(result.fixed).toBe(code);
  });
  it("skips missing-main", () => {
    const code = `<body><div>x</div></body>`;
    const result = applyFix(code, [{ ruleId: "missing-main", line: 1 }]);
    expect(result.applied.length).toBe(0);
  });
});

describe("fix v3 — aria-hidden-focusable", () => {
  it("removes aria-hidden from button", () => {
    const code = `<button aria-hidden="true">X</button>`;
    const result = applyFix(code, [{ ruleId: "aria-hidden-focusable", line: 1 }]);
    expect(result.fixed).not.toContain("aria-hidden");
    expect(result.fixed).toContain("<button");
  });
});

describe("fix v3 — link-new-window", () => {
  it("adds rel noopener", () => {
    const code = `<a href="https://x.com" target="_blank">x</a>`;
    const result = applyFix(code, [{ ruleId: "link-new-window", line: 1 }]);
    expect(result.fixed).toContain("noopener");
  });
});

describe("fix v3 — missing-lang", () => {
  it("adds lang to html", () => {
    const code = `<html><head></head></html>`;
    const result = applyFix(code, [{ ruleId: "missing-lang", line: 1 }]);
    expect(result.fixed).toContain('lang="en"');
  });
});

describe("fix v3 — focus-outline-none", () => {
  it("replaces with visible outline", () => {
    const code = `<div style="outline: none">x</div>`;
    const result = applyFix(code, [{ ruleId: "focus-outline-none", line: 1 }]);
    expect(result.fixed).toContain("outline: 2px solid");
  });
});

describe("fix v3 — table-no-headers (scoped)", () => {
  it("only converts first row", () => {
    const code = `<table>\n<tr><td>Name</td><td>Age</td></tr>\n<tr><td>Alice</td><td>30</td></tr>\n</table>`;
    const result = applyFix(code, [{ ruleId: "table-no-headers", line: 1 }]);
    expect(result.fixed).toContain('<th scope="col"');
    // Second row should still have <td>
    const lines = result.fixed.split("\n");
    expect(lines[2]).toContain("<td>");
  });
});
