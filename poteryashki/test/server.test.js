import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { start } from '../server.js';

const at = (x, y) => ({ lat: 55.75 + y / 111320, lng: 37.6 + x / (111320 * Math.cos(55.75 * Math.PI / 180)) });
function client(port) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), log = [], waits = [];
  ws.on('message', (d) => { const m = JSON.parse(d); log.push(m); for (const w of [...waits]) if (w.f(m)) { waits.splice(waits.indexOf(w), 1); w.ok(m); } });
  return { ws, log, open: () => new Promise((r) => ws.once('open', r)), send: (m) => ws.send(JSON.stringify(m)),
    wait: (f) => new Promise((ok, no) => { const m = log.find(f); if (m) return ok(m); waits.push({ f, ok }); setTimeout(() => no(new Error('нет ответа: ' + f)), 3000).unref(); }) };
}
const square = (x, y, s, end) => {
  const c = [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]], out = [];
  for (let i = 1; i < 5; i++) for (let k = 0; k < s; k += 2) out.push(at(c[i - 1][0] + (c[i][0] - c[i - 1][0]) * k / s, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * k / s));
  return out.map((p, i) => ({ ...p, acc: 5, t: end - (out.length - i) * 1000 }));
};
const enter = async (port, name, color) => { const c = client(port); await c.open(); c.send({ m: 'join', name, color }); c.w = await c.wait((m) => m.m === 'welcome'); return c; };

test('два игрока, отъём земли, перезапуск сервера', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pot-'));
  let s = await start({ port: 0, dataDir, tickMs: 50 });
  const a = await enter(s.port, 'Аня', '#1c6fe0'), b = await enter(s.port, '<b>Боря</b>', '#e4412c');
  assert.equal(b.w.me.name, 'bБоря/b'); assert.match(a.w.key, /^[0-9a-f]{24}$/);
  const now = Date.now();
  a.send({ m: 'track', walk: 'w1', pts: square(0, 0, 200, now - 60_000) });
  const la = await a.wait((m) => m.m === 'ev' && m.list.some((e) => e.type === 'loop')); assert.ok(la.list.find((e) => e.type === 'loop').gained > 35000);
  b.send({ m: 'track', walk: 'w1', pts: square(100, 100, 200, now) });
  const lost = await a.wait((m) => m.m === 'ev' && m.list.some((e) => e.type === 'lost'));
  assert.equal(lost.list[0].by, 'bБоря/b');
  assert.ok((await b.wait((m) => m.m === 'lands')).list.length >= 1);
  const near = await a.wait((m) => m.m === 'near' && m.list.length);
  assert.ok(!('key' in near.list[0])); const real = s.game.players.get(near.list[0].id).fix;
  assert.ok(real); assert.ok(!('x' in near.list[0]));
  a.send({ m: 'top' }); assert.equal((await a.wait((m) => m.m === 'top')).area.length, 2);
  const area = s.game.players.get(a.w.me.id).area;
  await s.stop();

  s = await start({ port: 0, dataDir });
  const c = client(s.port); await c.open(); c.send({ m: 'hello', key: a.w.key.toUpperCase().replace(/(.{4})/g, '$1-') });
  const w = await c.wait((m) => m.m === 'welcome');
  assert.equal(w.me.name, 'Аня'); assert.equal(w.me.area, Math.round(area));
  const d = client(s.port); await d.open(); d.send({ m: 'hello', key: 'чужой' }); assert.equal((await d.wait((m) => m.m === 'need-join')).badKey, true);
  d.send({ m: 'track', walk: 'x', pts: [] }); d.ws.send('мусор'); d.send(null); d.send({ m: 'hello', key: a.w.key });
  await c.wait((m) => m.m === 'replaced');
  await s.stop(); fs.rmSync(dataDir, { recursive: true });
});
test('файлы, выход за папку, лимит регистраций', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pot-')), s = await start({ port: 0, dataDir, joinsPerHour: 2 }), u = `http://127.0.0.1:${s.port}`;
  assert.match(await (await fetch(u + '/config.js')).text(), /same/);
  assert.equal((await fetch(u + '/shared/game.js')).status, 200);
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/data/game.db', '/%zz']) assert.ok((await fetch(u + p)).status >= 400, p);
  await enter(s.port, '1'); await enter(s.port, '2');
  const c = client(s.port); await c.open(); c.send({ m: 'join', name: '3' }); assert.equal((await c.wait((m) => m.m === 'join-error')).why, 'limit');
  await s.stop(); fs.rmSync(dataDir, { recursive: true });
});
