// Сервер игры «ТЕГ»: раздаёт приложение и держит общий мир. Запуск: npm start
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { DatabaseSync } from 'node:sqlite';
import { WebSocketServer } from 'ws';
import { Game } from './public/shared/game.js';
import { Room } from './public/shared/room.js';
import { makeCountries } from './public/shared/countries.js';

const PUBLIC = path.join(import.meta.dirname, 'public');
const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8',
  json: 'application/json', webmanifest: 'application/manifest+json', png: 'image/png', svg: 'image/svg+xml', woff2: 'font/woff2' };
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

export function start({ port = 8080, dataDir = path.join(import.meta.dirname, 'data'), joinsPerHour = 30, tickMs = 4000 } = {}) {
  fs.mkdirSync(dataDir, { recursive: true });
  const db = new DatabaseSync(path.join(dataDir, 'game.db'));
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;
    CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, key_hash TEXT UNIQUE NOT NULL, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS land (k TEXT PRIMARY KEY, data TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS opened (p TEXT NOT NULL, k TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (p, k)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS tags (id TEXT PRIMARY KEY, data TEXT NOT NULL);`);
  const getMeta = db.prepare('SELECT v FROM meta WHERE k = ?'), setMeta = db.prepare('INSERT OR REPLACE INTO meta VALUES (?, ?)');
  const insert = db.prepare('INSERT INTO players VALUES (?, ?, ?)'), update = db.prepare('UPDATE players SET data = ? WHERE id = ?');
  const putLand = db.prepare('INSERT OR REPLACE INTO land VALUES (?, ?)'), putOpen = db.prepare('INSERT OR REPLACE INTO opened VALUES (?, ?, ?)');
  const putTag = db.prepare('INSERT OR REPLACE INTO tags VALUES (?, ?)'), dropTag = db.prepare('DELETE FROM tags WHERE id = ?');
  if (!getMeta.get('seed')) setMeta.run('seed', crypto.randomBytes(16).toString('hex'));

  const dirty = new Set(), dirtyLand = new Set(), dirtyOpen = new Map(), keys = new Map(), joins = new Map();
  const game = new Game({ seed: getMeta.get('seed').v, onDirty: (p) => dirty.add(p),
    countryAt: makeCountries(JSON.parse(fs.readFileSync(path.join(PUBLIC, 'vendor/countries.json'), 'utf8'))) });
  for (const r of db.prepare('SELECT * FROM players').all()) { game.loadPlayer(JSON.parse(r.data)); keys.set(r.key_hash, r.id); }
  for (const r of db.prepare('SELECT * FROM land').all()) game.land.load(r.k, JSON.parse(r.data));
  for (const r of db.prepare('SELECT * FROM opened').all()) game.players.get(r.p)?.open.load(r.k, r.data);
  for (const r of db.prepare('SELECT * FROM tags').all()) game.loadTag(JSON.parse(r.data));

  const flush = () => {
    if (!dirty.size && !dirtyLand.size && !dirtyOpen.size) return;
    db.exec('BEGIN');
    try {
      for (const p of dirty) update.run(JSON.stringify(Game.dump(p)), p.id);
      for (const k of dirtyLand) putLand.run(k, JSON.stringify(game.land.save(k)));
      for (const [p, ks] of dirtyOpen) for (const k of ks) putOpen.run(p.id, k, p.open.save(k));
      db.exec('COMMIT'); dirty.clear(); dirtyLand.clear(); dirtyOpen.clear();
    } catch (e) { db.exec('ROLLBACK'); console.error('Не удалось сохранить:', e); }
  };
  const room = new Room(game, {
    onLand: (k) => dirtyLand.add(k),
    onOpen: (p, k) => { dirtyOpen.get(p)?.add(k) ?? dirtyOpen.set(p, new Set([k])); },
    onTag: (t, gone) => { gone ? dropTag.run(t.id) : putTag.run(t.id, JSON.stringify(t)); },
    auth: (key) => game.players.get(keys.get(sha(key.replace(/[\s-]/g, '').toLowerCase()))),
    create: (name, color, ip) => {
      const hour = Date.now() - 3600_000, log = (joins.get(ip) ?? []).filter((t) => t > hour);
      if (log.length >= joinsPerHour) return { error: 'limit' };
      joins.set(ip, [...log, Date.now()]);
      const key = crypto.randomBytes(12).toString('hex'), player = game.addPlayer({ id: crypto.randomBytes(6).toString('hex'), name, color });
      insert.run(player.id, sha(key), JSON.stringify(Game.dump(player))); keys.set(sha(key), player.id);
      return { player, key };
    },
  });

  const server = http.createServer((req, res) => {
    let url;
    try { url = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (url === '/health') { res.end('ok'); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    if (url === '/config.js') { res.writeHead(200, { 'Content-Type': TYPES.js, 'Cache-Control': 'no-cache' }).end("window.GAME_SERVER = 'same';\n"); return; }
    const file = path.join(PUBLIC, url.endsWith('/') ? url + 'index.html' : url);
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(404).end(); return; }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Не найдено'); return; }
      const ext = path.extname(file).slice(1), etag = `"${st.size.toString(36)}-${st.mtimeMs.toString(36)}"`;
      const head = { 'Content-Type': TYPES[ext] ?? 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: etag, Vary: 'Accept-Encoding', 'X-Content-Type-Options': 'nosniff' };
      if (req.headers['if-none-match'] === etag) { res.writeHead(304, head).end(); return; }
      const zip = /^(html|js|mjs|css|json|svg)$/.test(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] ?? '');
      res.writeHead(200, zip ? { ...head, 'Content-Encoding': 'gzip' } : head);
      if (req.method === 'HEAD') { res.end(); return; }
      const src = fs.createReadStream(file).on('error', () => res.destroy());
      zip ? src.pipe(zlib.createGzip()).pipe(res) : src.pipe(res);
    });
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 256 * 1024 });
  wss.on('connection', (ws, req) => {
    // за прокси хостинга настоящий адрес лежит в заголовке; снаружи этому заголовку не верим
    let ip = req.socket.remoteAddress ?? '';
    if (/^(::ffff:)?(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|^::1$|^f[cd]/i.test(ip)) ip = req.headers['x-forwarded-for']?.split(',').at(-1).trim() || ip;
    const s = room.open((m) => { if (ws.readyState === ws.OPEN) { ws.send(JSON.stringify(m)); if (m.m === 'replaced') ws.close(4001); } }, ip);
    let budget = 60, last = Date.now();
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('message', (raw) => {
      const now = Date.now(); budget = Math.min(60, budget + (now - last) / 100); last = now;
      if (--budget < 0) { ws.close(1008); return; }
      let m; try { m = JSON.parse(raw); } catch { return; }
      try { s.receive(m); } catch (e) { console.error('Ошибка обработки', m?.m, e); }
    });
    ws.on('close', () => s.close());
    ws.on('error', () => {});
  });

  const timers = [setInterval(() => room.tick(), tickMs), setInterval(flush, 5000), setInterval(() => {
    for (const ws of wss.clients) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); }
    for (const [ip, l] of joins) if (l.at(-1) < Date.now() - 3600_000) joins.delete(ip);
  }, 30_000)];

  const stop = async () => {
    timers.forEach(clearInterval);
    for (const ws of wss.clients) ws.terminate();
    await new Promise((r) => server.close(r));
    flush(); db.close();
  };
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, () => resolve({ port: server.address().port, game, room, stop, flush })));
}

if (process.argv[1] === import.meta.filename) {
  const s = await start({ port: Number(process.env.PORT) || 8080, dataDir: process.env.DATA_DIR || undefined });
  console.log(`ТЕГ: http://localhost:${s.port}`);
  for (const sig of ['SIGTERM', 'SIGINT']) process.once(sig, async () => { await s.stop(); process.exit(0); });
}
