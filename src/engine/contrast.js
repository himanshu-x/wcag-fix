/* ═══════════════════════════════════════════════════
   WCAG Contrast Ratio Calculator
   Implements WCAG 2.1 relative luminance formula
   ═══════════════════════════════════════════════════ */

const NAMED_COLORS = {
  white: "#ffffff", black: "#000000", red: "#ff0000", green: "#008000",
  blue: "#0000ff", yellow: "#ffff00", orange: "#ffa500", purple: "#800080",
  gray: "#808080", grey: "#808080", silver: "#c0c0c0", navy: "#000080",
  teal: "#008080", maroon: "#800000", aqua: "#00ffff", lime: "#00ff00",
  olive: "#808000", fuchsia: "#ff00ff", transparent: null,
};

/**
 * Parse any CSS color string to { r, g, b } (0-255).
 * Supports: #hex, rgb(), rgba(), named colors.
 */
export function parseColor(str) {
  if (!str || typeof str !== "string") return null;
  str = str.trim().toLowerCase();

  if (NAMED_COLORS[str] !== undefined) {
    return NAMED_COLORS[str] ? parseColor(NAMED_COLORS[str]) : null;
  }

  // #rgb, #rrggbb
  const hex = str.match(/^#([0-9a-f]{3,8})$/);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) return { r: parseInt(h[0]+h[0],16), g: parseInt(h[1]+h[1],16), b: parseInt(h[2]+h[2],16) };
    if (h.length >= 6) return { r: parseInt(h.slice(0,2),16), g: parseInt(h.slice(2,4),16), b: parseInt(h.slice(4,6),16) };
  }

  // rgb(r, g, b) / rgba(r, g, b, a)
  const rgb = str.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgb) return { r: Math.min(255, Math.max(0, +rgb[1])), g: Math.min(255, Math.max(0, +rgb[2])), b: Math.min(255, Math.max(0, +rgb[3])) };

  return null;
}

/**
 * Relative luminance per WCAG 2.1
 */
export function luminance({ r, g, b }) {
  const [rs, gs, bs] = [r, g, b].map((c) => {
    c = c / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Contrast ratio between two colors (returns number like 4.5)
 */
export function contrastRatio(color1, color2) {
  const c1 = typeof color1 === "string" ? parseColor(color1) : color1;
  const c2 = typeof color2 === "string" ? parseColor(color2) : color2;
  if (!c1 || !c2) return null;
  const l1 = luminance(c1);
  const l2 = luminance(c2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Check if contrast meets WCAG AA for normal text (4.5:1)
 */
export function meetsAA(ratio) {
  return ratio >= 4.5;
}

/**
 * Check if contrast meets WCAG AA for large text (3:1)
 */
export function meetsAALarge(ratio) {
  return ratio >= 3;
}

/**
 * Find all color values in a CSS string
 */
export function extractColors(cssText) {
  const colors = [];
  const colorRegex = /(?:color|background(?:-color)?)\s*:\s*([^;}\n]+)/gi;
  let m;
  while ((m = colorRegex.exec(cssText))) {
    const val = m[1].trim();
    const parsed = parseColor(val);
    if (parsed) colors.push({ raw: val, parsed, property: m[0].split(":")[0].trim() });
  }
  return colors;
}

/**
 * Suggest a WCAG-compliant darker shade for a given foreground on white bg
 */
export function suggestCompliant(fgColor, bgColor = "#ffffff") {
  const fg = typeof fgColor === "string" ? parseColor(fgColor) : fgColor;
  const bg = typeof bgColor === "string" ? parseColor(bgColor) : bgColor;
  if (!fg || !bg) return null;

  let ratio = contrastRatio(fg, bg);
  if (ratio >= 4.5) return null; // already compliant

  // Determine whether to darken or lighten the fg based on bg luminance
  const bgLum = luminance(bg);
  const step = bgLum > 0.5 ? -1 : 1; // darken fg for light bg, lighten fg for dark bg
  let { r, g, b } = fg;
  for (let i = 0; i < 256 && ratio < 4.5; i++) {
    r = Math.max(0, Math.min(255, r + step));
    g = Math.max(0, Math.min(255, g + step));
    b = Math.max(0, Math.min(255, b + step));
    ratio = contrastRatio({ r, g, b }, bg);
  }

  return {
    hex: `#${r.toString(16).padStart(2,"0")}${g.toString(16).padStart(2,"0")}${b.toString(16).padStart(2,"0")}`,
    ratio: Math.round(ratio * 10) / 10,
  };
}
