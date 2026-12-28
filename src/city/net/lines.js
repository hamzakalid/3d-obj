// The ways to reach other players. Each gives {kind, send(state), close()} and calls onPeers([{id, state}]) with everybody else, unchecked.

/** Everybody who has this page open on claude.ai. Null where that is not on offer. */
export async function room(claude, {onPeers, onDown}) {
  const it = await claude?.use?.('room').catch(() => null);
  if (!it) return null;
  const others = () => onPeers(it.peers().filter(p => !p.sameTab && p.kind === 'viewer' && p.presence?.v).map(p => ({id: p.peer, state: p.presence})));
  const stop = it.onPeers(others, error => onDown(error.code));
  let had = [];
  return {
    kind: 'room',
    send(state) {
      // Presence is merged field by field, so what is gone has to be taken back.
      const gone = Object.fromEntries(had.filter(key => !(key in state)).map(key => [key, null]));
      had = Object.keys(state);
      return it.presence({...state, ...gone}).catch(() => {});
    },
    close() { stop(); it.presence(Object.fromEntries(had.map(key => [key, null]))).catch(() => {}); }
  };
}

/** A server of one's own, see server/city.mjs. */
export function socket(url, {onPeers, onDown, Socket = globalThis.WebSocket}) {
  return new Promise(done => {
    const peers = new Map();
    let line, open = false, closed = false, wait = 1000, last = null;
    const connect = () => {
      line = new Socket(url);
      line.onopen = () => { open = true; wait = 1000; if (last) line.send(JSON.stringify(last)); done(it); };
      line.onmessage = ({data}) => {
        let news;
        try { news = JSON.parse(data); } catch { return; }
        if (news.all) peers.clear();
        for (const [id, state] of Object.entries(news.all ?? news.new ?? {})) peers.set(id, state);
        for (const id of news.gone ?? []) peers.delete(id);
        onPeers([...peers].map(([id, state]) => ({id, state})));
      };
      line.onclose = () => {
        if (closed) return;
        if (!open && !last) { closed = true; done(null); return; }
        open = false;
        peers.clear();
        onPeers([]);
        onDown('away');
        setTimeout(() => closed || connect(), wait);
        wait = Math.min(20000, wait * 1.7);
      };
      line.onerror = () => {};
    };
    const it = {
      kind: 'socket',
      send(state) { last = state; if (open) line.send(JSON.stringify(state)); },
      close() { closed = true; line.close(); }
    };
    connect();
    setTimeout(() => { if (!open && !closed) { closed = true; line.close(); done(null); } }, 6000);
  });
}

/** Windows of the same browser on the same address. */
export function windows({onPeers, Channel = globalThis.BroadcastChannel, name = 'anytown', every = 1000}) {
  let line;
  try { line = new Channel(name); } catch { return null; } // where pages are kept apart
  const me = globalThis.crypto.randomUUID(), peers = new Map();
  let last = null;
  const show = () => onPeers([...peers].map(([id, {state}]) => ({id, state})));
  line.onmessage = ({data}) => {
    if (typeof data?.id !== 'string') return;
    if (data.gone) peers.delete(data.id);
    else {
      if (!peers.has(data.id) && last) line.postMessage({id: me, state: last}); // whoever is new hears of us at once
      peers.set(data.id, {state: data.state, seen: Date.now()});
    }
    show();
  };
  const beat = setInterval(() => {
    if (last) line.postMessage({id: me, state: last});
    for (const [id, {seen}] of peers) if (Date.now() - seen > every * 6) { peers.delete(id); show(); }
  }, every);
  const it = {kind: 'windows', send(state) { last = state; line.postMessage({id: me, state}); }, close() { clearInterval(beat); line.postMessage({id: me, gone: true}); line.close(); }};
  globalThis.addEventListener?.('pagehide', it.close, {once: true});
  return it;
}
