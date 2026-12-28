// What this browser keeps for the page between visits. It may be full, switched off or forbidden; nothing breaks then.

/** The text under `key`: null when there is none, undefined when the browser does not let us look. */
export function recall(key) {
  try { return localStorage.getItem(key); } catch { return undefined; }
}

/** Keeps `text` and says whether that worked. */
export function retain(key, text) {
  try { localStorage.setItem(key, text); return true; } catch { return false; }
}
