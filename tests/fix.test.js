import { describe, it, expect } from "vitest";
import { applyFix } from "../src/engine/fix";

/* ═══════════════════════════════════════════════════
   Fix Engine Tests
   ═══════════════════════════════════════════════════ */

describe("missing-alt fix", () => {
  it("adds alt derived from filename", () => {
    const code = `<img src="/images/hero-banner.jpg" />`;
    const result = applyFix(code, [{ ruleId: "missing-alt", line: 1 }]);
    expect(result.fixed).toContain('alt="hero banner"');
  });
});

describe("color-contrast fix", () => {
  it("replaces #999 with #595959", () => {
    const code = `<p style="color:#999">text</p>`;
    const result = applyFix(code, [{ ruleId: "color-contrast", line: 1 }]);
    expect(result.fixed).toContain("#595959");
    expect(result.fixed).not.toContain("#999");
  });
});

describe("clickable-div fix", () => {
  it("converts div to button", () => {
    const code = `<div onClick={() => {}}>Click</div>`;
    const result = applyFix(code, [{ ruleId: "clickable-div", line: 1 }]);
    expect(result.fixed).toContain("<button");
    expect(result.fixed).toContain("</button>");
    expect(result.fixed).not.toContain("<div");
  });
});

describe("missing-label fix", () => {
  it("adds aria-label from name", () => {
    const code = `<input type="text" name="username" />`;
    const result = applyFix(code, [{ ruleId: "missing-label", line: 1 }]);
    expect(result.fixed).toContain('aria-label="username"');
  });
});

describe("heading-skip fix", () => {
  it("adjusts heading to correct level", () => {
    const code = `<h1>Title</h1>\n<h4>Subtitle</h4>`;
    const result = applyFix(code, [{ ruleId: "heading-skip", line: 2 }]);
    expect(result.fixed).toContain("<h2>");
    expect(result.fixed).toContain("</h2>");
  });
});

describe("missing-lang fix", () => {
  it("adds lang to html", () => {
    const code = `<html><head></head></html>`;
    const result = applyFix(code, [{ ruleId: "missing-lang", line: 1 }]);
    expect(result.fixed).toContain('lang="en"');
  });
});

describe("autoplay-media fix", () => {
  it("adds muted and controls", () => {
    const code = `<video src="v.mp4" autoplay></video>`;
    const result = applyFix(code, [{ ruleId: "autoplay-media", line: 1 }]);
    expect(result.fixed).toContain("muted");
    expect(result.fixed).toContain("controls");
  });
});

describe("positive-tabindex fix", () => {
  it("converts to tabindex 0", () => {
    const code = `<div tabindex="5">x</div>`;
    const result = applyFix(code, [{ ruleId: "positive-tabindex", line: 1 }]);
    expect(result.fixed).toContain('tabIndex="0"');
    expect(result.fixed).not.toContain("5");
  });
});

describe("meta-viewport-scalable fix", () => {
  it("removes user-scalable=no", () => {
    const code = `<meta name="viewport" content="width=device-width, user-scalable=no">`;
    const result = applyFix(code, [{ ruleId: "meta-viewport-scalable", line: 1 }]);
    expect(result.fixed).not.toContain("user-scalable=no");
  });
});

describe("focus-outline-none fix", () => {
  it("replaces outline:none with visible outline", () => {
    const code = `<div style="outline: none">x</div>`;
    const result = applyFix(code, [{ ruleId: "focus-outline-none", line: 1 }]);
    expect(result.fixed).toContain("outline: 2px solid");
  });
});

describe("autocomplete-missing fix", () => {
  it("adds autocomplete for email", () => {
    const code = `<input type="email" />`;
    const result = applyFix(code, [{ ruleId: "autocomplete-missing", line: 1 }]);
    expect(result.fixed).toContain('autoComplete="email"');
  });
  it("adds autocomplete for password", () => {
    const code = `<input type="password" />`;
    const result = applyFix(code, [{ ruleId: "autocomplete-missing", line: 1 }]);
    expect(result.fixed).toContain('autoComplete="current-password"');
  });
});

describe("duplicate-id fix", () => {
  it("skips unfixable rule", () => {
    const code = `<div id="x">a</div>`;
    const result = applyFix(code, [{ ruleId: "duplicate-id", line: 1 }]);
    expect(result.applied).toHaveLength(0);
    expect(result.fixed).toBe(code);
  });
});

describe("missing-main fix", () => {
  it("skips unfixable rule", () => {
    const code = `<body><div>x</div></body>`;
    const result = applyFix(code, [{ ruleId: "missing-main", line: 1 }]);
    expect(result.applied).toHaveLength(0);
    expect(result.fixed).toBe(code);
  });
});

describe("link-new-window fix", () => {
  it("adds rel and aria-label", () => {
    const code = `<a href="https://x.com" target="_blank">x</a>`;
    const result = applyFix(code, [{ ruleId: "link-new-window", line: 1 }]);
    expect(result.fixed).toContain("noopener");
    expect(result.fixed).toContain("aria-label");
  });
});
