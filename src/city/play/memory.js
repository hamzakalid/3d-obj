// What this computer remembers of the game between two visits; nothing, where the browser does not allow it.
const NAME = 'anytown.play';
export function recall() { try { const all = JSON.parse(localStorage.getItem(NAME) ?? '{}'); return all && typeof all === 'object' ? all : {}; } catch { return {}; } }
export function remember(more) { try { localStorage.setItem(NAME, JSON.stringify({...recall(), ...more})); } catch { /* then only until the page is closed */ } }
