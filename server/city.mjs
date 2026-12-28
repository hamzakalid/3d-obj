// A small server for playing Anytown together: serves the built game and passes on where everybody is. Nothing is stored or written down.
//   npm run city:build && node server/city.mjs [port]        then open http://localhost:8080/
// Behind a proxy that sets x-forwarded-for, start it with BEHIND_PROXY=1, or everybody counts as one address.
// With OPENROUTER_API_KEY in the environment or in .env, a language model thinks for Saqr, the boss of the city: brain.mjs.
import {createHash, randomBytes} from 'node:crypto';
import {createReadStream} from 'node:fs';
import {readFile, realpath, stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, join, sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createGzip} from 'node:zlib';
import {WebSocketServer} from 'ws';
import {checkState} from '../src/city/net/wire.js';
import {Brain} from './brain.mjs';

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.txt': 'text/plain; charset=utf-8'};
const PACKED = new Set(['.js', '.css', '.json', '.svg', '.txt']);
const MOST = 80, EACH = 30; // players in all, and from one address: a class or a family sits behind one
const RATE = 25, BURST = 60, KNOCKS = 40; // messages of one player a second and at once; new lines of one address at once, one more every second
const TICK = 90, NEAR = 140, SELDOM = 6; // milliseconds between two rounds; metres; whoever is further away is told of every sixth round
const STAY = 5000; // milliseconds that somebody whose line broke stays on the street: most come back
const DRESSES = 3; // changes of looks at once, and seconds for each more: they are long, and work for everybody
const LINKS = 300; // connections of one address for pages and files
const PULSE = 10000, SLOW = 1e6, STUCK = 8e6; // milliseconds between two signs of life; bytes that wait for somebody whose line cannot follow

export function serve({port = 8080, root = fileURLToPath(new URL('../dist-city/', import.meta.url)), host, most = MOST, each = EACH, proxy = false, brain = null} = {}) {
  const http = createServer((request, response) => Promise.resolve(brain?.handle(request, response)).then(done => done || page(root, request, response)).catch(() => { if (response.headersSent) response.destroy(); else response.writeHead(404, {'content-type': 'text/plain'}).end('Not found'); }));
  Object.assign(http, {maxConnections: 2000, headersTimeout: 10000, requestTimeout: 20000, keepAliveTimeout: 15000, timeout: 60000, maxHeadersCount: 60}); // timeout: whoever asks for a file and does not take it
  const links = new Map();
  if (!proxy) http.on('connection', socket => {
    const from = socket.remoteAddress, many = (links.get(from) ?? 0) + 1;
    if (many > LINKS) { socket.destroy(); return; }
    links.set(from, many);
    socket.on('close', () => { const left = links.get(from) - 1; if (left) links.set(from, left); else links.delete(from); });
  });

  const lines = new WebSocketServer({noServer: true, maxPayload: 8192}), players = new Map(), doors = new Map(), salt = randomBytes(16);
  const addressOf = request => (proxy && String(request.headers['x-forwarded-for'] ?? '').split(',').at(-1).trim()) || request.socket.remoteAddress || '?';
  http.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {});
    const url = URL.parse(request.url, 'http://x'), from = addressOf(request), door = doors.get(from) ?? doors.set(from, {lines: 0, knocks: 0}).get(from);
    if (url?.pathname !== '/city' || ++door.knocks > KNOCKS || door.lines >= each) { socket.end('HTTP/1.1 429 Too Many Requests\r\nconnection: close\r\n\r\n'); return; }
    lines.handleUpgrade(request, socket, head, line => welcome(line, url.searchParams.get('key'), door));
  });

  /** One player: {line, state, json: with looks, brief: without, round: when it last changed, shown: the looks that were passed on, fresh: there are others by now}. */
  function welcome(line, key, door) {
    line.on('error', () => {});
    // Whoever comes back after a lost line brings the key along and is the same one for everybody. The key itself is never told to anybody.
    const id = createHash('sha256').update(salt).update(/^[\w-]{16,64}$/.test(key ?? '') ? key : randomBytes(16)).digest('hex').slice(0, 12), old = players.get(id);
    if (!old && players.size >= most) { line.close(1013, 'The city is full'); return; }
    const me = {id, line, state: old?.state ?? null, json: old?.json, brief: old?.brief, round: 0, fresh: false, dresses: DRESSES, shown: old?.shown, left: BURST, alive: true, behind: true, told: 0, turn: turns++, lost: 0};
    door.lines++;
    players.set(id, me);
    old?.line.terminate();
    catchUp(me);
    line.on('message', data => {
      if (--me.left < 0) { if (me.left < -BURST * 4) line.close(1008, 'Too many messages'); return; }
      let raw = null;
      try { raw = JSON.parse(data); } catch { return; }
      if (!raw || typeof raw !== 'object') return;
      const state = checkState('c' in raw ? raw : {...raw, c: me.state?.c}); // looks are sent when they change
      if (!state) return;
      const {c, ...rest} = state;
      Object.assign(me, {state, json: JSON.stringify(state), brief: JSON.stringify(rest), round});
    });
    line.on('pong', () => { me.alive = true; });
    line.on('close', code => { door.lines--; if (players.get(id) !== me) return; if (code === 1006 && me.state) me.lost = Date.now(); else leave(me); });
  }
  function leave({id, state}) { players.delete(id); if (state) gone.push(id); }
  function catchUp(me) {
    const all = [...players.values()].filter(p => p !== me && p.state).map(p => `"${p.id}":${p.json}`);
    say(me, `{"me":"${me.id}","all":{${all.join()}}}`);
    me.behind = false;
  }
  const say = (me, text) => { me.told = Date.now(); me.line.send(text); };

  let round = 1, gone = [], turns = 0;
  const step = () => {
    for (const p of players.values()) if (p.lost && Date.now() - p.lost > STAY) leave(p);
    const now = round++, left = gone, list = [...players.values()].filter(p => p.state), news = list.filter(p => now - p.round < SELDOM || p.state.c !== p.shown);
    gone = [];
    for (const p of list) if (p.state.c !== p.shown && p.dresses >= 1) Object.assign(p, {fresh: true, shown: p.state.c, dresses: p.dresses - 1});
    for (const me of players.values()) {
      const {line, state} = me, waits = line.bufferedAmount;
      if (line.readyState !== 1) continue;
      if (waits > SLOW) { me.behind = true; if (waits > STUCK) line.terminate(); continue; }
      if (me.behind) { catchUp(me); continue; }
      const seldom = (now + me.turn) % SELDOM === 0, some = [];
      for (const p of news) {
        if (p === me || !p.fresh && !(p.round === now && (!state || Math.hypot(p.state.p[0] - state.p[0], p.state.p[2] - state.p[2]) < NEAR)) && !seldom) continue;
        some.push(`"${p.id}":${p.fresh ? p.json : p.brief}`);
      }
      if (some.length || left.length) say(me, `{"new":{${some.join()}},"gone":${JSON.stringify(left)}}`); else if (Date.now() - me.told > PULSE) say(me, '{}');
    }
    for (const p of list) p.fresh = false;
  };
  const beats = [
    setInterval(step, TICK),
    setInterval(() => { for (const p of players.values()) { p.left = Math.min(BURST, p.left + RATE); p.dresses = Math.min(DRESSES, p.dresses + 1 / DRESSES); } for (const [from, d] of doors) { d.knocks = Math.max(0, d.knocks - 1); if (!d.knocks && !d.lines) doors.delete(from); } }, 1000),
    setInterval(() => { for (const p of players.values()) { if (!p.alive) p.line.terminate(); p.alive = false; if (p.line.readyState === 1) p.line.ping(); } }, 20000)
  ];
  return new Promise((done, failed) => { http.once('error', failed); http.listen(port, host, () => done({
    port: http.address().port, players,
    close: () => { beats.forEach(clearInterval); for (const p of players.values()) p.line.terminate(); lines.close(); http.closeAllConnections(); return new Promise(end => http.close(end)); }
  })); });
}

/** One file of the game. Throws when there is none: whatever goes wrong looks the same from outside. */
async function page(root, request, response) {
  if (!['GET', 'HEAD'].includes(request.method)) throw new Error('Only for reading');
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  if (/\0|\\|(^|\/)\./.test(path)) throw new Error('Not a file of the game'); // nothing that begins with a dot, and no way up
  const home = await realpath(root), file = await realpath(join(home, path.endsWith('/') ? `${path}index.html` : path));
  if (!file.startsWith(home.endsWith(sep) ? home : home + sep)) throw new Error('Outside');
  const about = await stat(file), type = extname(file), tag = `"${about.size.toString(36)}-${Math.round(about.mtimeMs).toString(36)}"`;
  if (!about.isFile()) throw new Error('Not a file');
  const head = {'content-type': TYPES[type] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', etag: tag, 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache'};
  if (type === '.html') { // the page learns that there is a line to others here
    const text = (await readFile(file, 'utf8')).replace(/<head>/i, '$&<meta name="anytown-line" content="city">');
    response.writeHead(200, {...head, etag: `${tag.slice(0, -1)}-l"`}).end(request.method === 'HEAD' ? '' : text);
    return;
  }
  if (request.headers['if-none-match'] === tag) { response.writeHead(304, head).end(); return; }
  const packed = PACKED.has(type) && /\bgzip\b/.test(request.headers['accept-encoding'] ?? '');
  response.writeHead(200, packed ? {...head, 'content-encoding': 'gzip', vary: 'accept-encoding'} : {...head, 'content-length': about.size});
  if (request.method === 'HEAD') { response.end(); return; }
  const from = createReadStream(file), way = packed ? from.pipe(createGzip({level: 5})) : from;
  from.on('error', () => response.destroy());
  response.on('close', () => from.destroy());
  way.pipe(response);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../dist-city/', import.meta.url));
  if (!(await stat(join(root, 'index.html')).catch(() => null))) { console.error('The game is not built yet: npm run city:build'); process.exit(1); }
  const brain = Brain.fromEnv(), {port} = await serve({port: Number(process.argv[2] ?? process.env.PORT ?? 8080), root, proxy: Boolean(process.env.BEHIND_PROXY), brain});
  console.log(`Anytown is open: http://localhost:${port}/`);
  console.log(brain.key ? `Saqr thinks with ${brain.model} on OpenRouter: http://localhost:${port}/#boss` : 'Saqr lives on instinct: set OPENROUTER_API_KEY, in the environment or in .env, and a model of OpenRouter thinks for him.');
}
