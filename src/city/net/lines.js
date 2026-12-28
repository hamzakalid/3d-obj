// The ways to reach other players. Each gives {kind, where, send(state), wake(), close()}, calls onPeers([{id, state}], our own id for the others) with everybody else, unchecked,
// and onOpen(true or false) when the way to them opens or is lost. What is lost comes back by itself; onDown() is for what never will.
const SHORT = 2500, WHOLE = 5000; // milliseconds: without a line that are not worth a word; after which a room is told everything again, not only what changes

/** Everybody who has this page open on claude.ai. Null where that is not on offer; that answer can take a minute. */
export async function room(claude, {onPeers, onOpen = () => {}, onDown = () => {}}) {
  let it = null;
  try { it = await claude?.use?.('room'); } catch { return null; }
  if (typeof it?.onPeers !== 'function' || typeof it.presence !== 'function') return null;
  const had = new Set(), stops = []; let last = {}, lost = 0, code, full = 0, closed = false;
  const stop = () => { clearTimeout(lost); for (const f of stops.splice(0)) try { f?.(); } catch { /* it is over anyway */ } };
  const down = error => { if (closed) return; stop(); onDown(error?.code); };
  const show = news => {
    const all = it.peers?.() ?? news?.peers ?? news;
    if (closed || !Array.isArray(all)) return;
    onPeers(all.filter(p => p?.presence?.v && p.kind !== 'agent' && !(p.sameTab ?? p.isMe)).map(p => ({id: p.peer, state: p.presence})), all.find(p => p?.sameTab ?? p?.isMe)?.peer);
  };
  try {
    stops.push(it.onPeers(show, down));
    if (it.onConnection) stops.push(it.onConnection(open => { clearTimeout(lost); if (open) onOpen(true); else lost = setTimeout(() => onOpen(false), SHORT); }, () => {})); else onOpen(true);
  } catch { stop(); return null; }
  /** Presence is merged field by field, so what is gone has to be taken back, until that has worked. */
  const tell = async (state, gone) => { try { await it.presence({...state, ...Object.fromEntries(gone.map(key => [key, null]))}); gone.forEach(key => key in last || had.delete(key)); return true; } catch { return false; } };
  return {
    kind: 'room', where: null,
    async send(state) {
      const {c, ...rest} = last = state, now = Date.now(), whole = c !== code || now - full > WHOLE; // looks are long and change seldom
      Object.keys(state).forEach(key => had.add(key));
      if (whole) { code = c; full = now; }
      if (!await tell(whole ? state : rest, [...had].filter(key => !(key in state))) && whole) full = 0;
    },
    wake() {},
    close() { closed = true; stop(); last = {}; tell({}, [...had]); }
  };
}

/** 'example.org:8080', 'http://...' or 'ws://...' as the address of a city's line, or null. */
export function address(server, page = globalThis.location?.href ?? 'http://localhost/') {
  try {
    const url = new URL(/^\w+:\/\//.test(server) ? server : `${page.startsWith('https') ? 'wss' : 'ws'}://${server}`);
    url.protocol = {'http:': 'ws:', 'https:': 'wss:'}[url.protocol] ?? url.protocol;
    if (!/^wss?:$/.test(url.protocol)) return null;
    if (url.pathname === '/') url.pathname = '/city';
    return url.href;
  } catch { return null; }
}

/** A name nobody else has. (randomUUID is missing on plain http addresses.) */
const unique = () => [...globalThis.crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

/**
 * A server of one's own, see server/city.mjs. Never gives up: it tries again after growing pauses, and at once when wake() says that the computer is back.
 * Whoever comes back has the same name for the others, so nobody sees them leave for a moment.
 */
export function socket(url, {onPeers, onOpen = () => {}, Socket = globalThis.WebSocket, first = 1000, most = 20000, quiet = 25000, keep = 4000}) {
  const peers = new Map(), own = new URL(url), show = () => onPeers([...peers].map(([id, state]) => ({id, state})), me);
  own.searchParams.set('key', unique());
  let line = null, open = false, closed = false, pause = first, again = 0, gone = 0, last = null, code, heard = 0, me = null;
  const say = () => { if (!open || !last) return; const {c, ...rest} = last; line.send(JSON.stringify(c === code ? rest : last)); code = c; }; // looks are long and change seldom
  const lost = it => {
    if (it !== line || closed) return;
    line = null;
    if (open) { open = false; gone = setTimeout(() => { onOpen(false); peers.clear(); show(); }, keep); }
    clearTimeout(again);
    again = setTimeout(connect, pause * (.7 + Math.random() * .6)); // not everybody at the same moment
    pause = Math.min(most, pause * 1.7);
  };
  const connect = () => {
    clearTimeout(again);
    if (closed || line) return;
    let it;
    try { it = line = new Socket(own.href); } catch { again = setTimeout(connect, most); return; }
    heard = Date.now();
    it.onopen = () => { if (it !== line) return; open = true; pause = first; code = undefined; clearTimeout(gone); heard = Date.now(); onOpen(true); say(); };
    it.onmessage = ({data}) => {
      if (it !== line) return;
      heard = Date.now();
      let news;
      try { news = JSON.parse(data); } catch { return; }
      if (!news || !(news.all || news.new || news.gone)) return; // only a sign of life
      if (typeof news.me === 'string') me = news.me;
      if (news.all) for (const id of peers.keys()) if (!Object.hasOwn(news.all, id)) peers.delete(id);
      for (const [id, state] of Object.entries(news.all ?? news.new ?? {})) peers.set(id, state && !('c' in state) && peers.has(id) ? {...state, c: peers.get(id).c} : state);
      for (const id of Array.isArray(news.gone) ? news.gone : []) peers.delete(id);
      show();
    };
    it.onclose = ({code: why}) => { if (it === line) api.full = why === 1013; lost(it); };
    it.onerror = () => {};
  };
  const api = {
    kind: 'socket', where: own.host, full: false,
    send(state) { last = state; say(); },
    wake() {
      if (closed) return;
      if (line && Date.now() - heard > quiet) { const old = line; lost(old); old.close(); } // after a sleep a dead line still looks alive
      if (!line) { pause = first; connect(); }
    },
    close() { closed = true; [again, gone].forEach(clearTimeout); clearInterval(care); line?.close(); }
  };
  const care = setInterval(() => { if (line && Date.now() - heard > quiet) api.wake(); }, 5000);
  care.unref?.();
  connect();
  return api;
}

/** Windows of the same browser on the same address. Null where pages are kept apart. */
export function windows({onPeers, onOpen = () => {}, Channel = globalThis.BroadcastChannel, name = 'anytown', every = 1000, forget = 75}) {
  let line;
  try { line = new Channel(name); } catch { return null; }
  const me = unique(), peers = new Map(), show = () => onPeers([...peers].map(([id, {state}]) => ({id, state})), me);
  let last = null;
  line.onmessage = ({data}) => {
    if (typeof data?.id !== 'string' || data.id === me) return;
    if (data.gone) peers.delete(data.id);
    else {
      if (!peers.has(data.id) && last) line.postMessage({id: me, state: last}); // whoever is new hears of us at once
      peers.set(data.id, {state: data.state, seen: Date.now()});
    }
    show();
  };
  const beat = setInterval(() => {
    if (last) line.postMessage({id: me, state: last});
    // Browsers let hidden windows speak once a minute only.
    for (const [id, {seen}] of peers) if (Date.now() - seen > every * forget) { peers.delete(id); show(); }
  }, every);
  queueMicrotask(() => onOpen(true));
  return {kind: 'windows', where: null, send(state) { last = state; line.postMessage({id: me, state}); }, wake() {}, close() { clearInterval(beat); line.postMessage({id: me, gone: true}); line.close(); }};
}
