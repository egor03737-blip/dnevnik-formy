import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Game, RULES } from '../public/shared/game.js';
import { makeCountries } from '../public/shared/countries.js';
import { ITEM, RARITY } from '../public/shared/items.js';

const countryAt = makeCountries(JSON.parse(fs.readFileSync(new URL('../public/vendor/countries.json', import.meta.url))));
const LAT = 55.75, LNG = 37.6, T0 = Date.UTC(2026, 5, 1, 9);
const at = (x, y) => ({ lat: LAT + y / 111320, lng: LNG + x / (111320 * Math.cos(LAT * Math.PI / 180)) });
/** Идёт по точкам (метры) со скоростью v и шумом GPS. */
function walk(game, p, pts, { t = T0, v = 1.4, noise = 0, walkId = 'w1', acc = 6 } = {}) {
  const ev = []; let r = 7; const rnd = () => ((r = r * 16807 % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / v));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) { t += 1000; ev.push(...game.track(p, walkId, [{ ...at(ax + (bx - ax) * k / n + rnd(), ay + (by - ay) * k / n + rnd()), acc, t }], t)); }
  }
  return { ev, t };
}
const mk = () => { const g = new Game({ seed: 's', countryAt }); return [g, g.addPlayer({ id: 'a', name: 'Аня', color: '#1c6fe0', now: T0 })]; };
const loops = (ev) => ev.filter((e) => e.type === 'loop' && e.gained);
const near = (v, want, pct) => assert.ok(Math.abs(v - want) <= want * pct, `${v} вместо ${want}`);

test('круг вокруг квартала становится землёй', () => {
  const [g, p] = mk();
  const { ev } = walk(g, p, [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]);
  assert.equal(loops(ev).length, 1);
  near(p.area, 10000, 0.05); near(p.dist, 385, 0.05);
});
test('круг замыкается и при шумном GPS', () => {
  const [g, p] = mk();
  walk(g, p, [[0, 0], [150, 0], [150, 120], [0, 120], [0, 0]], { noise: 5, acc: 12 });
  near(p.area, 18000, 0.15);
});
test('туда и обратно по одной улице ничего не даёт', () => {
  const [g, p] = mk();
  walk(g, p, [[0, 0], [600, 0], [600, 8], [0, 8]], { noise: 3 });
  assert.equal(p.area, 0);
});
test('стоять на месте: ни километров, ни земли', () => {
  const [g, p] = mk();
  walk(g, p, Array.from({ length: 900 }, () => [0, 0]), { noise: 6, acc: 18 });
  assert.equal(p.area, 0); assert.ok(p.dist < 60, String(p.dist));
});
test('леденец: круг на конце тропинки, начало следа остаётся', () => {
  const [g, p] = mk();
  walk(g, p, [[-300, 0], [0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]);
  near(p.area, 10000, 0.05); assert.ok(p.trail.length > 30);
});
test('выход со своей земли и возврат прирезают соседний квартал', () => {
  const [g, p] = mk();
  const a = walk(g, p, [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]);
  const { ev } = walk(g, p, [[0, 0], [50, 50], [200, 50], [200, 200], [50, 200], [50, 50]], { t: a.t, walkId: 'w2' });
  assert.ok(loops(ev).length >= 1); near(p.area, 10000 + 150 * 150 - 50 * 50, 0.05);
});
test('обход вокруг своей земли с выходом и входом через одну сторону', () => {
  const [g, p] = mk();
  const a = walk(g, p, [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0]]);
  walk(g, p, [[0, 0], [50, 50], [50, -60], [200, -60], [200, 200], [-60, 200], [-60, -30], [20, -30], [20, 50]], { t: a.t, walkId: 'w2' });
  assert.ok(p.area > 45000, String(p.area)); assert.ok(p.land.length === 1);
});
test('соперник отбирает кусок, сумма земли сходится', () => {
  const [g, p] = mk(); const q = g.addPlayer({ id: 'b', name: 'Боря', color: '#e4412c' });
  walk(g, p, [[0, 0], [200, 0], [200, 200], [0, 200], [0, 0]]);
  const { ev } = walk(g, q, [[100, -50], [100, 100], [300, 100], [300, -50], [100, -50]]);
  const st = ev.find((e) => e.type === 'stolen');
  assert.equal(st.from, 'a'); near(st.area, 10000, 0.06); near(p.area, 30000, 0.05); near(q.area, 30000, 0.05);
});
test('захват внутри чужой земли оставляет дырку', () => {
  const [g, p] = mk(); const q = g.addPlayer({ id: 'b', name: 'Боря', color: '#e4412c' });
  walk(g, p, [[0, 0], [400, 0], [400, 400], [0, 400], [0, 0]]);
  walk(g, q, [[150, 150], [250, 150], [250, 250], [150, 250], [150, 150]]);
  const l = g.landOf(p); assert.equal(l.coords.length, 1); assert.equal(l.coords[0].length, 2);
  near(p.area, 150000, 0.03);
});
test('в машине след рвётся, километры и земля не идут', () => {
  const [g, p] = mk();
  const { ev } = walk(g, p, [[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]], { v: 14 });
  assert.ok(ev.some((e) => e.type === 'fast')); assert.equal(p.area, 0); assert.ok(p.dist < 50, String(p.dist));
});
test('одиночный скачок GPS не портит след', () => {
  const [g, p] = mk();
  const a = walk(g, p, [[0, 0], [60, 0]]);
  g.track(p, 'w1', [{ ...at(900, 900), acc: 10, t: a.t + 1000 }], a.t + 1000);
  walk(g, p, [[62, 0], [120, 0]], { t: a.t + 1000 });
  near(p.dist, 118, 0.08);
});
test('повторно присланные точки не считаются дважды', () => {
  const [g, p] = mk(); const pts = Array.from({ length: 80 }, (_, i) => ({ ...at(i * 1.4, 0), acc: 5, t: T0 + i * 1000 }));
  g.track(p, 'w', pts, T0 + 80_000); const d = p.dist;
  g.track(p, 'w', pts, T0 + 80_000); assert.equal(p.dist, d);
});
test('потеряшки: видны рядом, берутся только вблизи и один раз', () => {
  const [g, p] = mk();
  g.track(p, null, [{ ...at(0, 0), acc: 5, t: T0 }], T0);
  const list = g.itemsNear(p, T0);
  assert.ok(list.length >= 6 && list.length <= 35, String(list.length));
  const m = (s) => Math.hypot((s.lat - LAT) * 111320, (s.lng - LNG) * 111320 * Math.cos(LAT * Math.PI / 180));
  const s = list.sort((a, b) => m(b) - m(a))[0];
  assert.equal(g.collect(p, s.id, T0).why, 'far');
  const t = T0 + 30_000, p2 = g.addPlayer({ id: 'c', name: 'В' });
  g.track(p2, null, [{ lat: s.lat, lng: s.lng, acc: 5, t }], t);
  const r = g.collect(p2, s.id, t);
  assert.ok(r.ok); assert.equal(p2.score, ITEM[s.kind].points); assert.equal(g.collect(p2, s.id, t).why, 'mine');
  assert.ok(!g.itemsNear(p2, t).some((i) => i.id === s.id));
  assert.equal(g.collect(p2, 'мусор', t).why, 'gone');
});
test('редкая достаётся первому, доли редкостей похожи на заданные', () => {
  const g = new Game({ seed: 's' }), n = {}; let rare, total = 0;
  for (let i = 0; i < 60; i++) {
    const p = g.addPlayer({ id: 'p' + i, name: 'x' });
    g.track(p, null, [{ ...at(i * 1000, 0), acc: 5, t: T0 }], T0);
    for (const s of g.itemsNear(p, T0)) { total++; const r = ITEM[s.kind].rarity; n[r] = (n[r] ?? 0) + 1; if (RARITY[r].unique) rare = s; }
  }
  assert.ok(n.common / total > 0.7 && n.common / total < 0.85); assert.ok(rare);
  const [u, v] = ['u', 'v'].map((id) => { const p = g.addPlayer({ id, name: id }); g.track(p, null, [{ lat: rare.lat, lng: rare.lng, acc: 5, t: T0 }], T0); return p; });
  assert.ok(g.collect(u, rare.id, T0).ok); assert.equal(g.collect(v, rare.id, T0).why, 'taken');
});
test('круг собирает всё внутри', () => {
  const [g, p] = mk();
  const { ev } = walk(g, p, [[0, 0], [400, 0], [400, 400], [0, 400], [0, 0]]);
  const l = loops(ev)[0]; assert.ok(l.items.length >= 2, String(l.items.length)); assert.equal(p.score, l.items.reduce((s, i) => s + i.points, 0));
});
test('страны', () => {
  assert.equal(countryAt(55.75, 37.6), 'RU'); assert.equal(countryAt(41.01, 28.97), 'TR'); assert.equal(countryAt(41.72, 44.79), 'GE');
  assert.equal(countryAt(43.58, 39.72), 'RU'); assert.equal(countryAt(43.94, 12.45), 'SM'); assert.equal(countryAt(1.35, 103.82), 'SG');
  assert.equal(countryAt(0, -30), null); assert.equal(countryAt(64.73, 177.5), 'RU');
  const [g, p] = mk(); const { ev } = walk(g, p, [[0, 0], [300, 0]]);
  assert.deepEqual(ev.filter((e) => e.type === 'country').map((e) => e.code), ['RU']); near(p.countries.RU, p.dist, 0.01);
});
test('сохранение и загрузка', () => {
  const [g, p] = mk(); walk(g, p, [[0, 0], [100, 0], [100, 100], [0, 100], [0, 0], [-60, 0]]);
  const g2 = new Game({ seed: 's' }), q = g2.loadPlayer(JSON.parse(JSON.stringify(Game.dump(p))));
  assert.deepEqual(g2.me(q), g.me(p)); assert.equal(q.trail.length, p.trail.length); assert.deepEqual(g2.landOf(q), g.landOf(p));
});
