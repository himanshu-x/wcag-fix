/* Persistence helpers — sessionStorage (BFSI-safe: cleared on tab close) with localStorage fallback */

const PREFIX = "wcag-agent-";

/* Use sessionStorage by default for BFSI compliance — data is cleared when the browser tab closes.
   Falls back to localStorage only if sessionStorage is unavailable. */
function getStorage() {
  try { sessionStorage.setItem("__test__", "1"); sessionStorage.removeItem("__test__"); return sessionStorage; }
  catch { /* fall through */ }
  try { localStorage.setItem("__test__", "1"); localStorage.removeItem("__test__"); return localStorage; }
  catch { return null; }
}

export function save(key, value) {
  try {
    const store = getStorage();
    if (store) store.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    console.warn("wcag-agent: storage quota exceeded or unavailable");
  }
}

export function load(key, fallback = null) {
  try {
    const store = getStorage();
    if (!store) return fallback;
    const raw = store.getItem(PREFIX + key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function remove(key) {
  try {
    const store = getStorage();
    if (store) store.removeItem(PREFIX + key);
  } catch {
    // ignore
  }
}

export function saveSession(files, issues, fixes) {
  save("files", files);
  save("issues", issues);
  save("fixes", fixes);
}

export function loadSession() {
  return {
    files: load("files", {}),
    issues: load("issues", {}),
    fixes: load("fixes", {}),
  };
}

export function clearSession() {
  remove("files");
  remove("issues");
  remove("fixes");
}
