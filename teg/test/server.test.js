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
const line = (x0, y0, x1, y1, end) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 2);
  return Array.from({ length: n + 1 }, (_, i) => ({ ...at(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n), acc: 5, t: end - (n - i) * 1000 }));
};
const enter = async (port, name, color) => { const c = client(port); await c.open(); c.send({ m: 'join', name, color }); c.w = await c.wait((m) => m.m === 'welcome'); return c; };

test('два игрока, чужая территория, граффити, перезапуск сервера', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teg-'));
  let s = await start({ port: 0, dataDir, tickMs: 50 });
  const a = await enter(s.port, 'Аня', '#2f6bff'), b = await enter(s.port, '<b>Боря</b>', '#ff3b2f');
  assert.equal(b.w.me.name, 'bБоря/b'); assert.match(a.w.key, /^[0-9a-f]{24}$/);
  const now = Date.now(), A = a.w.me.id, B = b.w.me.id;
  a.send({ m: 'track', pts: line(0, 0, 300, 0, now) });
  const la = await a.wait((m) => m.m === 'land'); assert.deepEqual(la.who, [[A, 'Аня', '#2f6bff']]); await a.wait((m) => m.m === 'open'); await a.wait((m) => m.m === 'me' && m.me.area > 14000);
  a.send({ m: 'paint', rot: 30, s: [[0, 20, 10, 10, 90, 90]] }); assert.ok((await a.wait((m) => m.m === 'painted')).ok);
  const mine = await a.wait((m) => m.m === 'tags'); assert.equal(mine.list.length, 1); assert.ok(!('rep' in mine.list[0]));
  b.send({ m: 'track', pts: line(100, 60, 100, 40, now - 200_000) }); await b.wait((m) => m.m === 'land'); assert.ok(!b.log.some((m) => m.m === 'tags'));
  b.send({ m: 'track', pts: line(100, 40, 100, 0, now - 160_000) }); assert.equal((await b.wait((m) => m.m === 'ev' && m.list.some((e) => e.type === 'guest'))).list.find((e) => e.type === 'guest').name, 'Аня');
  assert.equal((await a.wait((m) => m.m === 'ev' && m.list[0].type === 'visit')).list[0].name, 'bБоря/b');
  b.send({ m: 'track', pts: line(100, 0, 300, 0, now) }); const seen = await b.wait((m) => m.m === 'tags'); assert.equal(seen.list[0].by, A);
  const nearMsg = await a.wait((m) => m.m === 'near' && m.list.length); assert.ok(!('key' in nearMsg.list[0]) && !('fix' in nearMsg.list[0]));
  b.send({ m: 'report', id: seen.list[0].id }); assert.deepEqual((await b.wait((m) => m.m === 'tags' && m.gone.length)).gone, [seen.list[0].id]);
  b.send({ m: 'profile', color: '#19c257' }); assert.equal((await a.wait((m) => m.m === 'who')).list[0][2], '#19c257');
  a.send({ m: 'top' }); assert.equal((await a.wait((m) => m.m === 'top')).area.length, 2);
  const before = { me: s.game.me(s.game.players.get(A)), land: s.game.land.map, open: s.game.players.get(A).open.map };
  await s.stop();

  s = await start({ port: 0, dataDir });
  assert.deepEqual(s.game.land.map, before.land); assert.deepEqual(s.game.players.get(A).open.map, before.open); assert.equal(s.game.tags.size, 1); assert.deepEqual([...s.game.tags.values()][0].rep, [B]);
  const c = client(s.port); await c.open(); c.send({ m: 'hello', key: a.w.key.toUpperCase().replace(/(.{4})/g, '$1-') });
  assert.deepEqual((await c.wait((m) => m.m === 'welcome')).me, before.me); assert.ok((await c.wait((m) => m.m === 'open')).list.length); assert.equal((await c.wait((m) => m.m === 'tags')).list.length, 1);
  const d = client(s.port); await d.open(); d.send({ m: 'hello', key: 'чужой' }); assert.equal((await d.wait((m) => m.m === 'need-join')).badKey, true);
  for (const bad of [{ m: 'track', pts: [] }, null, { m: 'paint' }]) d.send(bad); d.ws.send('мусор'); d.send({ m: 'hello', key: a.w.key });
  await c.wait((m) => m.m === 'replaced');
  for (const bad of [{ m: 'track', pts: [null, {}, { lat: 'x' }] }, { m: 'look', lat: 1e9 }, { m: 'paint', s: { a: 1 } }, { m: 'erase' }, { m: 'mute', id: A }, { m: 'wear', id: '__proto__' }]) d.send(bad);
  d.send({ m: 'erase', id: seen.list[0].id }); await d.wait((m) => m.m === 'tags' && m.gone.length); assert.equal(s.game.tags.size, 0);
  await s.stop(); fs.rmSync(dataDir, { recursive: true });
});
test('файлы, выход за папку, лимит регистраций', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'teg-')), s = await start({ port: 0, dataDir, joinsPerHour: 2 }), u = `http://127.0.0.1:${s.port}`;
  assert.match(await (await fetch(u + '/config.js')).text(), /same/);
  assert.equal((await fetch(u + '/shared/game.js')).status, 200);
  for (const p of ['/..%2fserver.js', '/%2e%2e/package.json', '/data/game.db', '/%zz']) assert.ok((await fetch(u + p)).status >= 400, p);
  await enter(s.port, '1'); await enter(s.port, '2');
  const c = client(s.port); await c.open(); c.send({ m: 'join', name: '3' }); assert.equal((await c.wait((m) => m.m === 'join-error')).why, 'limit');
  await s.stop(); fs.rmSync(dataDir, { recursive: true });
});
