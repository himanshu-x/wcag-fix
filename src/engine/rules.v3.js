/* ═══════════════════════════════════════════════════
   WCAG Rules Registry v3 — 26 Rules (BFSI Production)
   ═══════════════════════════════════════════════════ */

export const RULES = {
  // ─── Perceivable ───
  "missing-alt":          { title: "Missing alt text",                  wcag: "1.1.1", sev: "critical", cat: "Perceivable" },
  "color-contrast":       { title: "Insufficient color contrast",       wcag: "1.4.3", sev: "serious",  cat: "Perceivable" },
  "autoplay-media":       { title: "Autoplay without controls",         wcag: "1.4.2", sev: "serious",  cat: "Perceivable" },
  "missing-label":        { title: "Input without accessible label",    wcag: "1.3.1", sev: "serious",  cat: "Perceivable" },
  "heading-skip":         { title: "Heading hierarchy skip",            wcag: "1.3.1", sev: "moderate", cat: "Perceivable" },
  "table-no-headers":     { title: "Table missing headers",             wcag: "1.3.1", sev: "serious",  cat: "Perceivable" },
  "img-link-alt":         { title: "Image link missing alt",            wcag: "1.1.1", sev: "critical", cat: "Perceivable" },

  // ─── Operable ───
  "missing-tabindex":     { title: "Interactive element not focusable", wcag: "2.1.1", sev: "serious",  cat: "Operable" },
  "missing-role":          { title: "Click handler without ARIA role",  wcag: "4.1.2", sev: "serious",  cat: "Operable" },
  "modal-focus":          { title: "Modal missing ARIA role",           wcag: "4.1.2", sev: "critical", cat: "Operable" },
  "missing-skip-link":    { title: "No skip navigation link",          wcag: "2.4.1", sev: "moderate", cat: "Operable" },
  "empty-link":           { title: "Ambiguous link text",               wcag: "2.4.4", sev: "serious",  cat: "Operable" },
  "focus-outline-none":   { title: "Focus indicator removed",           wcag: "2.4.7", sev: "serious",  cat: "Operable" },
  "meta-viewport-scalable":{ title: "Zoom disabled",                    wcag: "1.4.4", sev: "critical", cat: "Operable" },

  // ─── Understandable ───
  "missing-lang":         { title: "Missing lang attribute",            wcag: "3.1.1", sev: "serious",  cat: "Understandable" },
  "form-error":           { title: "Required input missing error binding", wcag: "3.3.1", sev: "moderate", cat: "Understandable" },
  "autocomplete-missing": { title: "Login field missing autocomplete",  wcag: "1.3.5", sev: "moderate", cat: "Understandable" },
  "missing-title":        { title: "Page missing title",                wcag: "2.4.2", sev: "serious",  cat: "Understandable" },

  // ─── Robust ───
  "clickable-div":        { title: "Clickable div misuse",              wcag: "4.1.2", sev: "serious",  cat: "Robust" },
  "icon-button":          { title: "Icon missing accessible name",      wcag: "4.1.2", sev: "serious",  cat: "Robust" },
  "empty-button":         { title: "Button without accessible name",    wcag: "4.1.2", sev: "serious",  cat: "Robust" },
  "positive-tabindex":    { title: "Positive tabindex value",           wcag: "2.4.3", sev: "moderate", cat: "Robust" },
  "link-new-window":      { title: "Link opens new window silently",    wcag: "3.2.1", sev: "moderate", cat: "Robust" },
  "duplicate-id":         { title: "Duplicate element ID",              wcag: "4.1.1", sev: "serious",  cat: "Robust" },
  "missing-main":         { title: "No main landmark",                  wcag: "2.4.1", sev: "moderate", cat: "Robust" },
  "missing-landmark":     { title: "No ARIA landmarks",                 wcag: "1.3.6", sev: "moderate", cat: "Robust" },
  "aria-hidden-focusable":{ title: "aria-hidden on focusable element",  wcag: "4.1.2", sev: "critical", cat: "Robust" },
};

export const EXPLAIN = {
  "missing-alt": {
    why: "Screen readers cannot convey image content without alt text. RBI digital banking guidelines require all images be described.",
    fix: "Added descriptive alt derived from filename.",
    sr:  "Image is announced with its description.",
    kb:  "No direct impact.",
  },
  "clickable-div": {
    why: "div with onClick is invisible to keyboard and assistive technology users. BFSI forms must be fully operable via keyboard.",
    fix: "Replaced with <button> preserving all handlers.",
    sr:  "Announced as 'button' with its label.",
    kb:  "Reachable via Tab, activatable via Enter/Space.",
  },
  "missing-label": {
    why: "Screen readers cannot identify field purpose without a label. Banking forms require all inputs to have associated labels.",
    fix: "Added aria-label attribute to identify the input.",
    sr:  "Label is read aloud when field receives focus.",
    kb:  "No visual change — aria-label is invisible to sighted users.",
  },
  "heading-skip": {
    why: "Skipping heading levels breaks the document outline for assistive navigation.",
    fix: "Adjusted heading level to maintain sequential hierarchy.",
    sr:  "Heading navigation (H key) now follows correct order.",
    kb:  "No direct impact.",
  },
  "icon-button": {
    why: "Icon-only elements communicate nothing to screen reader users.",
    fix: "Added aria-hidden to icon and sr-only text label.",
    sr:  "Announces the element's purpose.",
    kb:  "No direct change.",
  },
  "color-contrast": {
    why: "Low contrast text fails WCAG 2.1 AA (4.5:1 minimum for normal text). Critical for users with low vision.",
    fix: "Adjusted color to meet 4.5:1 contrast ratio.",
    sr:  "No direct impact.",
    kb:  "No direct impact.",
  },
  "modal-focus": {
    why: "Without role='dialog' screen readers do not enter dialog mode. Banking modals (OTP, confirmation) must trap focus.",
    fix: "Added role, aria-modal, aria-labelledby to dialog wrapper.",
    sr:  "Screen reader enters dialog mode.",
    kb:  "Focus should move to first focusable element on open.",
  },
  "empty-link": {
    why: "Link with no meaningful text is meaningless for assistive navigation.",
    fix: "Added aria-label describing the action.",
    sr:  "Announces link purpose.",
    kb:  "No direct impact.",
  },
  "missing-lang": {
    why: "Without lang, screen readers cannot select the correct pronunciation engine.",
    fix: "Added lang='en' to the html element.",
    sr:  "Screen reader uses the correct speech synthesizer.",
    kb:  "No direct impact.",
  },
  "autoplay-media": {
    why: "Autoplaying media can disorient users and interfere with screen readers.",
    fix: "Added muted and controls attributes.",
    sr:  "Media will not unexpectedly play over the screen reader.",
    kb:  "Controls are now keyboard-accessible.",
  },
  "missing-tabindex": {
    why: "Non-native interactive elements are not keyboard-focusable by default.",
    fix: "Added tabindex='0' to make the element focusable.",
    sr:  "No direct impact — focusability alone doesn't change announcements.",
    kb:  "Reachable via Tab.",
  },
  "missing-role": {
    why: "A <span> with a click handler has no semantic role — screen readers announce it as plain text.",
    fix: "Added role='button' so assistive tech announces it as interactive.",
    sr:  "Element is now announced as a button.",
    kb:  "No direct impact — role alone doesn't add focusability.",
  },
  "form-error": {
    why: "Required inputs without aria-describedby cannot link to error messages. Banking forms must clearly associate error messages.",
    fix: "Added aria-describedby pointing to an error container.",
    sr:  "Error message is read when the field receives focus.",
    kb:  "No direct impact.",
  },
  "missing-skip-link": {
    why: "Without a skip link, keyboard users must tab through every nav item.",
    fix: "Added a 'Skip to main content' link.",
    sr:  "First focusable element announces skip option.",
    kb:  "Enter on skip link jumps past navigation.",
  },
  "table-no-headers": {
    why: "Tables without th or scope prevent screen readers from associating data with headers. Financial data tables must be fully accessible.",
    fix: "Added scope='col' to header cells.",
    sr:  "Column headers are announced when navigating cells.",
    kb:  "No direct impact.",
  },
  "empty-button": {
    why: "Buttons without text or aria-label are announced as 'button' with no context.",
    fix: "Added aria-label to the button.",
    sr:  "Button purpose will be announced.",
    kb:  "No direct impact.",
  },
  "positive-tabindex": {
    why: "tabindex > 0 disrupts the natural tab order, causing unpredictable navigation.",
    fix: "Changed to tabindex='0' to follow natural DOM order.",
    sr:  "No direct impact.",
    kb:  "Tab order follows visual/DOM order.",
  },
  "link-new-window": {
    why: "Opening new windows without warning disorients screen reader and keyboard users.",
    fix: "Added rel='noopener noreferrer' and aria notice.",
    sr:  "User is warned that link opens in new window.",
    kb:  "No direct impact.",
  },
  "autocomplete-missing": {
    why: "Login/payment fields without autocomplete prevent browser autofill and AT assistance.",
    fix: "Added appropriate autocomplete attribute.",
    sr:  "Browser can offer saved credentials.",
    kb:  "Autofill is available.",
  },
  "meta-viewport-scalable": {
    why: "user-scalable=no prevents users with low vision from zooming.",
    fix: "Removed user-scalable=no from viewport meta.",
    sr:  "No direct impact.",
    kb:  "Users can now pinch-to-zoom.",
  },
  "focus-outline-none": {
    why: "Removing focus outline makes keyboard navigation invisible.",
    fix: "Replaced with visible custom focus style.",
    sr:  "No direct impact.",
    kb:  "Focus indicator is visible during keyboard navigation.",
  },
  "duplicate-id": {
    why: "Duplicate IDs break ARIA references and label associations.",
    fix: "Requires manual renaming of duplicate IDs.",
    sr:  "ARIA references point to the correct element.",
    kb:  "No direct impact.",
  },
  "missing-title": {
    why: "Pages without a title cannot be identified in browser tabs or screen reader page lists.",
    fix: "Added a descriptive title element.",
    sr:  "Page title is announced on load.",
    kb:  "No direct impact.",
  },
  "missing-main": {
    why: "Without a main landmark, screen reader users cannot jump directly to content.",
    fix: "Requires wrapping primary content in a main element.",
    sr:  "Users can navigate directly to main content.",
    kb:  "No direct impact.",
  },
  "missing-landmark": {
    why: "Pages without ARIA landmarks force screen reader users to navigate linearly through all content.",
    fix: "Add semantic landmarks: <nav>, <main>, <header>, <footer>.",
    sr:  "Users can jump between page regions.",
    kb:  "No direct impact.",
  },
  "aria-hidden-focusable": {
    why: "aria-hidden='true' on focusable elements creates invisible focus traps — users can tab to an element they cannot perceive.",
    fix: "Remove aria-hidden or add tabindex='-1'.",
    sr:  "Element is either properly hidden or properly announced.",
    kb:  "No invisible focus traps.",
  },
  "img-link-alt": {
    why: "A link wrapping an image without alt text provides no accessible name for the link destination.",
    fix: "Add alt text to the image or aria-label to the link.",
    sr:  "Link purpose is announced.",
    kb:  "No direct impact.",
  },
};
