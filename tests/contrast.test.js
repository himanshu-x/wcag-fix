import { describe, it, expect } from "vitest";
import { contrastRatio, parseColor, luminance, meetsAA, suggestCompliant } from "../src/engine/contrast";

describe("parseColor", () => {
  it("parses 6-digit hex", () => {
    expect(parseColor("#ff0000")).toEqual({ r: 255, g: 0, b: 0 });
  });
  it("parses 3-digit hex", () => {
    expect(parseColor("#f00")).toEqual({ r: 255, g: 0, b: 0 });
  });
  it("parses rgb()", () => {
    expect(parseColor("rgb(255, 128, 0)")).toEqual({ r: 255, g: 128, b: 0 });
  });
  it("parses named colors", () => {
    expect(parseColor("white")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseColor("black")).toEqual({ r: 0, g: 0, b: 0 });
  });
  it("returns null for invalid", () => {
    expect(parseColor("invalid")).toBeNull();
    expect(parseColor(null)).toBeNull();
  });
});

describe("contrastRatio", () => {
  it("white on black is 21:1", () => {
    const ratio = contrastRatio("#ffffff", "#000000");
    expect(Math.round(ratio)).toBe(21);
  });
  it("black on white is 21:1", () => {
    const ratio = contrastRatio("#000000", "#ffffff");
    expect(Math.round(ratio)).toBe(21);
  });
  it("#999 on white is about 2.85", () => {
    const ratio = contrastRatio("#999999", "#ffffff");
    expect(ratio).toBeGreaterThan(2.5);
    expect(ratio).toBeLessThan(3.5);
  });
  it("returns null for unparseable", () => {
    expect(contrastRatio("xyz", "#fff")).toBeNull();
  });
});

describe("meetsAA", () => {
  it("4.5 passes", () => expect(meetsAA(4.5)).toBe(true));
  it("3.0 fails", () => expect(meetsAA(3.0)).toBe(false));
});

describe("suggestCompliant", () => {
  it("suggests darker shade for #999 on white", () => {
    const result = suggestCompliant("#999999", "#ffffff");
    expect(result).not.toBeNull();
    expect(result.ratio).toBeGreaterThanOrEqual(4.5);
  });
  it("returns null if already compliant", () => {
    const result = suggestCompliant("#000000", "#ffffff");
    expect(result).toBeNull();
  });
});
