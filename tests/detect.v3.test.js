import { describe, it, expect } from "vitest";
import { detect } from "../src/engine/detect.v3";

describe("detect v3 — missing-alt", () => {
  it("flags img without alt", () => {
    const issues = detect("t.html", `<img src="hero.jpg" />`);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(true);
  });
  it("ignores img with alt", () => {
    const issues = detect("t.html", `<img alt="hero" src="hero.jpg" />`);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(false);
  });
  it("ignores img with role=presentation", () => {
    const issues = detect("t.html", `<img role="presentation" src="bg.jpg" />`);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(false);
  });
  it("ignores img with aria-hidden", () => {
    const issues = detect("t.html", `<img aria-hidden="true" src="bg.jpg" />`);
    expect(issues.some((i) => i.ruleId === "missing-alt")).toBe(false);
  });
});

describe("detect v3 — missing-label", () => {
  it("flags input without any label", () => {
    const issues = detect("t.tsx", `<input type="text" />`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(true);
  });
  it("accepts input with aria-label", () => {
    const issues = detect("t.tsx", `<input type="text" aria-label="Name" />`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(false);
  });
  it("accepts input with matching label[for]", () => {
    const code = `<label for="name">Name</label>\n<input id="name" type="text" />`;
    const issues = detect("t.html", code);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(false);
  });
  it("accepts input wrapped in label", () => {
    const code = `<label>Name <input type="text" /></label>`;
    const issues = detect("t.html", code);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(false);
  });
  it("flags select without label", () => {
    const issues = detect("t.tsx", `<select><option>A</option></select>`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(true);
  });
  it("flags textarea without label", () => {
    const issues = detect("t.tsx", `<textarea></textarea>`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(true);
  });
  it("ignores hidden inputs", () => {
    const issues = detect("t.tsx", `<input type="hidden" />`);
    expect(issues.some((i) => i.ruleId === "missing-label")).toBe(false);
  });
});

describe("detect v3 — color-contrast", () => {
  it("flags #999 on white", () => {
    const issues = detect("t.tsx", `<p style="color:#999;background:#fff">text</p>`);
    const cc = issues.find((i) => i.ruleId === "color-contrast");
    expect(cc).toBeTruthy();
    expect(cc.meta.ratio).toBeLessThan(4.5);
  });
  it("passes black on white", () => {
    const issues = detect("t.tsx", `<p style="color:#000;background:#fff">text</p>`);
    expect(issues.some((i) => i.ruleId === "color-contrast")).toBe(false);
  });
  it("provides suggestion for fix", () => {
    const issues = detect("t.tsx", `<div style="color:#999;background:#ffffff">x</div>`);
    const cc = issues.find((i) => i.ruleId === "color-contrast");
    expect(cc?.meta?.suggestion?.hex).toBeTruthy();
  });
});

describe("detect v3 — clickable-div", () => {
  it("flags div with onClick", () => {
    const issues = detect("t.tsx", `<div onClick={() => {}}>Click</div>`);
    expect(issues.some((i) => i.ruleId === "clickable-div")).toBe(true);
  });
  it("ignores div with role=button", () => {
    const issues = detect("t.tsx", `<div onClick={() => {}} role="button">Click</div>`);
    expect(issues.some((i) => i.ruleId === "clickable-div")).toBe(false);
  });
  it("flags angular (click) syntax", () => {
    const issues = detect("t.html", `<div (click)="doSomething()">Click</div>`);
    expect(issues.some((i) => i.ruleId === "clickable-div")).toBe(true);
  });
});

describe("detect v3 — heading-skip", () => {
  it("flags h1 to h4 skip", () => {
    const issues = detect("t.html", `<h1>Title</h1>\n<h4>Subtitle</h4>`);
    expect(issues.some((i) => i.ruleId === "heading-skip")).toBe(true);
  });
  it("passes h1 to h2", () => {
    const issues = detect("t.html", `<h1>Title</h1>\n<h2>Sub</h2>`);
    expect(issues.some((i) => i.ruleId === "heading-skip")).toBe(false);
  });
});

describe("detect v3 — missing-lang", () => {
  it("flags html without lang", () => {
    const issues = detect("t.html", `<html><head></head></html>`);
    expect(issues.some((i) => i.ruleId === "missing-lang")).toBe(true);
  });
  it("passes html with lang", () => {
    const issues = detect("t.html", `<html lang="en"><head></head></html>`);
    expect(issues.some((i) => i.ruleId === "missing-lang")).toBe(false);
  });
});

describe("detect v3 — link-new-window", () => {
  it("flags target=_blank without rel", () => {
    const issues = detect("t.html", `<a href="https://x.com" target="_blank">x</a>`);
    expect(issues.some((i) => i.ruleId === "link-new-window")).toBe(true);
  });
  it("passes target=_blank with rel=noopener", () => {
    const issues = detect("t.html", `<a href="https://x.com" target="_blank" rel="noopener noreferrer">x</a>`);
    expect(issues.some((i) => i.ruleId === "link-new-window")).toBe(false);
  });
});

describe("detect v3 — aria-hidden-focusable", () => {
  it("flags aria-hidden on button", () => {
    const issues = detect("t.html", `<button aria-hidden="true">X</button>`);
    expect(issues.some((i) => i.ruleId === "aria-hidden-focusable")).toBe(true);
  });
  it("flags aria-hidden on a tag", () => {
    const issues = detect("t.html", `<a href="/" aria-hidden="true">Home</a>`);
    expect(issues.some((i) => i.ruleId === "aria-hidden-focusable")).toBe(true);
  });
});

describe("detect v3 — autocomplete-missing", () => {
  it("flags email input without autocomplete", () => {
    const issues = detect("t.tsx", `<input type="email" />`);
    expect(issues.some((i) => i.ruleId === "autocomplete-missing")).toBe(true);
  });
  it("passes email input with autocomplete", () => {
    const issues = detect("t.tsx", `<input type="email" autoComplete="email" />`);
    expect(issues.some((i) => i.ruleId === "autocomplete-missing")).toBe(false);
  });
});

describe("detect v3 — table-no-headers", () => {
  it("flags table without th", () => {
    const issues = detect("t.html", `<table><tr><td>A</td></tr></table>`);
    expect(issues.some((i) => i.ruleId === "table-no-headers")).toBe(true);
  });
  it("passes table with th", () => {
    const issues = detect("t.html", `<table><tr><th>A</th></tr></table>`);
    expect(issues.some((i) => i.ruleId === "table-no-headers")).toBe(false);
  });
});

describe("detect v3 — duplicate-id", () => {
  it("flags duplicate IDs", () => {
    const issues = detect("t.html", `<div id="x">a</div>\n<div id="x">b</div>`);
    const dups = issues.filter((i) => i.ruleId === "duplicate-id");
    expect(dups.length).toBe(2);
  });
});

describe("detect v3 — modal-focus", () => {
  it("flags fixed overlay without role=dialog", () => {
    const issues = detect("t.tsx", `<div style="position:fixed;width:100%;height:100%">Modal</div>`);
    expect(issues.some((i) => i.ruleId === "modal-focus")).toBe(true);
  });
  it("passes overlay with role=dialog", () => {
    const issues = detect("t.tsx", `<div style="position:fixed;width:100%;height:100%" role="dialog">Modal</div>`);
    expect(issues.some((i) => i.ruleId === "modal-focus")).toBe(false);
  });
});

describe("detect v3 — focus-outline-none", () => {
  it("flags outline:none inline", () => {
    const issues = detect("t.tsx", `<button style="outline:none">X</button>`);
    expect(issues.some((i) => i.ruleId === "focus-outline-none")).toBe(true);
  });
  it("flags outline:none in CSS", () => {
    const issues = detect("t.css", `.btn:focus { outline: none; }`);
    expect(issues.some((i) => i.ruleId === "focus-outline-none")).toBe(true);
  });
});

describe("detect v3 — icon-button", () => {
  it("flags icon without aria-hidden", () => {
    const issues = detect("t.tsx", `<i class="icon-close" />`);
    expect(issues.some((i) => i.ruleId === "icon-button")).toBe(true);
  });
  it("flags font-awesome icons", () => {
    const issues = detect("t.html", `<i class="fa-close" />`);
    expect(issues.some((i) => i.ruleId === "icon-button")).toBe(true);
  });
  it("passes icon with aria-hidden", () => {
    const issues = detect("t.tsx", `<i class="icon-close" aria-hidden="true" />`);
    expect(issues.some((i) => i.ruleId === "icon-button")).toBe(false);
  });
});
