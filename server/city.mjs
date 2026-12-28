// A small server for playing Anytown together: serves the built game and passes on where everybody is. Nothing is stored.
//   npm run build && node server/city.mjs [port]        then open http://localhost:8080/city.html
import {createReadStream} from 'node:fs';
import {stat} from 'node:fs/promises';
import {createServer} from 'node:http';
import {extname, join, normalize} from 'node:path';
import {fileURLToPath} from 'node:url';
import {WebSocketServer} from 'ws';
import {checkState} from '../src/city/net/wire.js';

const TYPES = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.txt': 'text/plain; charset=utf-8'};
const MOST = 80, RATE = 25, TICK = 90; // players, messages of one player per second, milliseconds between two rounds

export function serve({port = 8080, root = fileURLToPath(new URL('../dist/', import.meta.url)), host} = {}) {
  const http = createServer(async (request, response) => {
    try {
      const path = normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)), file = join(root, path.endsWith('/') ? `${path}index.html` : path);
      if (!['GET', 'HEAD'].includes(request.method) || !file.startsWith(root) || !(await stat(file)).isFile()) throw 0;
      response.writeHead(200, {'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'x-content-type-options': 'nosniff', 'cache-control': 'no-cache'});
      if (request.method === 'HEAD') response.end(); else createReadStream(file).pipe(response);
    } catch { response.writeHead(404, {'content-type': 'text/plain'}).end('Not found'); }
  });
  const lines = new WebSocketServer({server: http, path: '/city', maxPayload: 8192}), players = new Map();
  let next = 1, news = {}, gone = [];
  lines.on('connection', line => {
    if (players.size >= MOST) { line.close(1013, 'The city is full'); return; }
    const id = (next++).toString(36), me = {line, state: null, spent: 0, alive: true};
    players.set(id, me);
    line.send(JSON.stringify({all: Object.fromEntries([...players].filter(([other, p]) => other !== id && p.state).map(([other, p]) => [other, p.state]))}));
    line.on('message', data => {
      if (++me.spent > RATE * 2) { line.close(1008, 'Too many messages'); return; }
      let state = null;
      try { state = checkState(JSON.parse(data)); } catch { /* not from us */ }
      if (state) { me.state = state; news[id] = state; }
    });
    line.on('pong', () => { me.alive = true; });
    line.on('error', () => {});
    line.on('close', () => { players.delete(id); delete news[id]; gone.push(id); });
  });
  const round = setInterval(() => {
    if (Object.keys(news).length || gone.length) for (const [id, {line}] of players) {
      if (line.readyState !== 1 || line.bufferedAmount > 1e6) continue; // whoever cannot follow gets the newest later
      const {[id]: own, ...others} = news;
      if (Object.keys(others).length || gone.length) line.send(JSON.stringify({new: others, gone}));
    }
    news = {};
    gone = [];
  }, TICK);
  const care = setInterval(() => { for (const p of players.values()) p.spent = Math.max(0, p.spent - RATE); }, 1000);
  const pulse = setInterval(() => { for (const p of players.values()) { if (!p.alive) p.line.terminate(); p.alive = false; if (p.line.readyState === 1) p.line.ping(); } }, 20000);
  return new Promise(done => http.listen(port, host, () => done({
    port: http.address().port, players,
    close: () => { [round, care, pulse].forEach(clearInterval); for (const p of players.values()) p.line.terminate(); lines.close(); return new Promise(end => http.close(end)); }
  })));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) serve({port: Number(process.argv[2] ?? 8080)}).then(({port}) => console.log(`Anytown is open: http://localhost:${port}/city.html`));
