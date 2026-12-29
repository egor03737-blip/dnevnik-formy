import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { Game, RULES, cleanLines } from '../public/shared/game.js';
import { makeCountries } from '../public/shared/countries.js';
import { ITEM } from '../public/shared/items.js';
import { toXY } from '../public/shared/geo.js';
import { cellOf } from '../public/shared/grid.js';

const countryAt = makeCountries(JSON.parse(fs.readFileSync(new URL('../public/vendor/countries.json', import.meta.url))));
const LAT = 55.75, LNG = 37.6, T0 = Date.UTC(2026, 5, 1, 9);
const at = (x, y) => ({ lat: LAT + y / 111320, lng: LNG + x / (111320 * Math.cos(LAT * Math.PI / 180)) });
/** Идёт по точкам (метры) со скоростью v и шумом GPS. */
function walk(game, p, pts, { t = T0, v = 1.4, noise = 0, acc = 6 } = {}) {
  const ev = []; let r = 7; const rnd = () => ((r = r * 16807 % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  for (let i = 1; i < pts.length; i++) {
    const [ax, ay] = pts[i - 1], [bx, by] = pts[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, by - ay) / v));
    for (let k = i === 1 ? 0 : 1; k <= n; k++) { t += 1000; ev.push(...game.track(p, [{ ...at(ax + (bx - ax) * k / n + rnd(), ay + (by - ay) * k / n + rnd()), acc, t }], t).ev); }
  }
  return { ev, t };
}
const mk = () => { const g = new Game({ seed: 's', countryAt }); return [g, g.addPlayer({ id: 'a', name: 'Аня', color: '#2f6bff', now: T0 }), g.addPlayer({ id: 'b', name: 'Боря' })]; };
const near = (v, want, pct) => assert.ok(Math.abs(v - want) <= want * pct, `${v} вместо ${want}`);
const cell = (x, y) => { const q = at(x, y); return cellOf(toXY(q.lat, q.lng)); };
const stand = (g, p, q, t) => g.track(p, [{ ...q, acc: 5, t }], t);
const LINE = [[0, 20, 10, 10, 200, 200]];

test('прошёл по улице: полоса открыта и твоя, вокруг ничего', () => {
  const [g, p] = mk();
  walk(g, p, [[0, 0], [500, 0]]);
  near(p.area, 500 * 48 + Math.PI * 24 ** 2, 0.15) /* клетки по 11 м */; assert.equal(p.area, p.seen); near(p.dist, 500, 0.03);
  assert.ok(p.open.has(...cell(250, 0))); assert.ok(!p.open.has(...cell(250, 60)));
  const a = p.area; walk(g, p, [[500, 0], [0, 0]], { t: T0 + 600_000 }); near(p.area, a, 0.02);
});
test('территория остаётся за первым, гость открывает её только для себя', () => {
  const [g, p, q] = mk();
  walk(g, p, [[0, 0], [300, 0]]); const mine = p.area;
  const { ev } = walk(g, q, [[150, -200], [150, 200]], { t: T0 + 900_000 });
  assert.equal(p.area, mine); assert.equal(g.land.get(...cell(150, 0)), 'a'); assert.equal(g.land.get(...cell(150, 150)), 'b');
  assert.ok(q.open.has(...cell(150, 0))); near(q.seen - q.area, 48 * 48, 0.3);
  assert.deepEqual(ev.filter((e) => e.type === 'guest').map((e) => e.host), ['a']);
  assert.ok(!p.open.has(...cell(150, 150)));
});
test('шумный GPS не ломает ни полосу, ни километры', () => {
  const [g, p] = mk();
  walk(g, p, [[0, 0], [400, 0]], { noise: 5, acc: 12 }); near(p.dist, 400, 0.2); near(p.area, 400 * 48 + 1800, 0.2);
});
test('стоять на месте: одно пятно и ни километра', () => {
  const [g, p] = mk();
  walk(g, p, Array.from({ length: 900 }, () => [0, 0]), { noise: 6, acc: 18 });
  assert.ok(p.dist < 60, String(p.dist)); assert.ok(p.area < 4000, String(p.area));
});
test('из машины город не открывается', () => {
  const [g, p] = mk();
  const { ev } = walk(g, p, [[0, 0], [4000, 0]], { v: 14 });
  assert.equal(ev.filter((e) => e.type === 'fast').length, 1); assert.ok(p.area < 2500, String(p.area)); assert.ok(p.dist < 50, String(p.dist));
});
test('бег считается полностью, велосипед и автобус нет', () => {
  for (const [v, noise] of [[3, 3], [4, 2], [4.5, 1]]) { const [g, p] = mk(); walk(g, p, [[0, 0], [900, 0]], { v, noise, acc: 8 }); near(p.dist, 900, 0.06); near(p.area, 900 * 48, 0.2); }
  for (const v of [6.5, 8, 14]) { const [g, p] = mk(), { ev, t } = walk(g, p, [[0, 0], [4000, 0]], { v, noise: 1, acc: 8 }); assert.ok(p.dist < 130, `${v}: ${p.dist}`); assert.equal(ev.filter((e) => e.type === 'fast').length, 1);
    const d = p.dist; walk(g, p, [[4000, 0], [4300, 0]], { t }); assert.ok(p.dist - d > 200, 'вышел из автобуса'); }
});
test('одиночный скачок GPS не портит путь', () => {
  const [g, p] = mk();
  const a = walk(g, p, [[0, 0], [60, 0]]);
  stand(g, p, at(900, 900), a.t + 1000);
  walk(g, p, [[62, 0], [120, 0]], { t: a.t + 1000 });
  near(p.dist, 118, 0.08); assert.ok(!p.open.has(...cell(900, 900)));
});
test('после паузы кварталы между точками не открываются', () => {
  const [g, p] = mk();
  const a = walk(g, p, [[0, 0], [60, 0]]); stand(g, p, at(300, 0), a.t + 200_000);
  assert.ok(!p.open.has(...cell(180, 0))); assert.ok(p.open.has(...cell(300, 0)));
});
test('повторно присланные точки не считаются дважды', () => {
  const [g, p] = mk(); const pts = Array.from({ length: 80 }, (_, i) => ({ ...at(i * 1.4, 0), acc: 5, t: T0 + i * 1000 }));
  g.track(p, pts, T0 + 80_000); const d = p.dist;
  g.track(p, pts, T0 + 80_000); assert.equal(p.dist, d);
});
test('находки: только на открытом, у каждого свои, берутся вблизи и один раз', () => {
  const [g, p, q] = mk();
  const { t } = walk(g, p, [[0, 0], [400, 0]]); walk(g, q, [[0, 0], [400, 0]]);
  const list = g.itemsNear(p, t), other = g.itemsNear(q, t);
  assert.ok(list.length >= 2 && list.length <= 12, String(list.length));
  for (const s of list) assert.ok(p.open.has(...cellOf(toXY(s.lat, s.lng))));
  assert.notDeepEqual(list.map((i) => i.id + i.kind), other.map((i) => i.id + i.kind));
  const m = (s) => Math.hypot((s.lat - LAT) * 111320, (s.lng - LNG) * 111320 * Math.cos(LAT * Math.PI / 180) - 400);
  const s = list.filter((i) => i.until > t + 200_000 && m(i) > 80).sort((a, b) => m(b) - m(a))[0];
  assert.equal(g.collect(p, s.id, t).why, 'far');
  const t2 = t + 200_000; stand(g, p, s, t2);
  const r = g.collect(p, s.id, t2), it = ITEM[s.kind];
  assert.ok(r.ok && r.item.first && r.item.put); assert.equal(p.score, it.points); assert.equal(p.wear[it.slot], s.kind); assert.equal(r.share, null);
  assert.equal(g.collect(p, s.id, t2).why, 'mine'); assert.ok(!g.itemsNear(p, t2).some((i) => i.id === s.id));
  assert.equal(g.collect(p, 'мусор', t2).why, 'gone');
  g.wear(p, s.kind); assert.equal(p.wear[it.slot], undefined); g.wear(p, 'toString'); g.wear(p, 'helmet'); assert.deepEqual(p.wear, {});
});
test('хозяин получает долю, когда гость находит вещь у него', () => {
  const [g, p, q] = mk(); walk(g, p, [[0, 0], [600, 0]]);
  const { t } = walk(g, q, [[0, 0], [600, 0]], { t: T0 + 1_200_000 });
  const s = g.itemsNear(q, t).find((i) => i.until > t + 300_000); stand(g, q, s, t + 300_000);
  const r = g.collect(q, s.id, t + 300_000); assert.equal(r.share.host, 'a'); assert.equal(p.score, Math.ceil(ITEM[s.kind].points * RULES.share));
});
test('на километр новой улицы приходится несколько находок', () => {
  let n = 0; for (let i = 0; i < 12; i++) { const g = new Game({ seed: 'z' + i }), p = g.addPlayer({ id: 'a', name: 'x' }); const { t } = walk(g, p, [[0, 0], [400, 0]]); n += g.itemsNear(p, t).length; }
  const km = n / 12 / 0.4; assert.ok(km > 4 && km < 14, String(km));
});
test('граффити: видит тот, кто дошёл; рядом второе нельзя; жалобы прячут', () => {
  const [g, p, q] = mk(); const { t } = walk(g, p, [[0, 0], [100, 0]]);
  assert.equal(g.paint(p, { s: [] }, t).why, 'empty'); assert.equal(g.paint(q, { s: LINE }, t).why, 'nogps');
  const r = g.paint(p, { rot: 0, s: LINE }, t); assert.ok(r.ok); assert.equal(g.paint(p, { rot: 0, s: LINE }, t).why, 'busy');
  assert.ok(!g.seesTag(q, r.tag)); walk(g, q, [[0, 0], [100, 0]]); assert.ok(g.seesTag(q, r.tag));
  assert.equal(g.erase(q, r.tag.id), null); assert.equal(g.report(p, r.tag.id), null);
  g.mute(q, 'a'); assert.ok(!g.seesTag(q, r.tag)); g.unmute(q); assert.ok(g.seesTag(q, r.tag));
  assert.ok(g.report(q, r.tag.id)); assert.ok(!g.seesTag(q, r.tag)); assert.equal(g.report(q, r.tag.id), null);
  const more = ['c', 'd', 'e'].map((id) => { const x = g.addPlayer({ id, name: id }); walk(g, x, [[0, 0], [100, 0]]); return x; });
  assert.ok(g.seesTag(more[2], r.tag)); g.report(more[0], r.tag.id); g.report(more[1], r.tag.id); assert.ok(!g.seesTag(more[2], r.tag)); assert.ok(g.seesTag(p, r.tag));
  assert.ok(g.erase(p, r.tag.id)); assert.equal(g.tags.size, 0);
});
test('граффити видно прохожему, с какой бы стороны его ни рисовали', () => {
  for (let rot = 0; rot < 360; rot += 15) {
    const [g, p, q] = mk(), { t } = walk(g, p, [[0, 0], [60, 0]]), r = g.paint(p, { rot, s: LINE }, t); assert.ok(r.ok);
    walk(g, q, [[0, 0], [100, 0]]); assert.ok(g.seesTag(q, r.tag), String(rot));
  }
});
test('граффити: чужие данные проверяются, есть дневной предел', () => {
  for (const bad of [null, 'x', [[0, 20]], [[9, 20, 1, 1]], [[0, 20, 1, 300]], [[0, 20, 1.5, 3]], [[0, 90, 1, 1]], [[0, 20, 1]], Array(81).fill(LINE[0]), [[0, 20, ...Array(5000).fill(1)]]]) assert.equal(cleanLines(bad), null);
  const [g, p] = mk(); let t = T0, n = 0;
  for (let i = 0; i < 40; i++) { t += 400_000; stand(g, p, at(i * 500, 0), t); if (g.paint(p, { s: LINE }, t).ok) n++; }
  assert.equal(n, RULES.tagsPerDay);
});
test('страны', () => {
  assert.equal(countryAt(55.75, 37.6), 'RU'); assert.equal(countryAt(41.01, 28.97), 'TR'); assert.equal(countryAt(41.72, 44.79), 'GE');
  assert.equal(countryAt(43.58, 39.72), 'RU'); assert.equal(countryAt(43.94, 12.45), 'SM'); assert.equal(countryAt(1.35, 103.82), 'SG');
  assert.equal(countryAt(0, -30), null); assert.equal(countryAt(64.73, 177.5), 'RU');
  const [g, p] = mk(); const { ev } = walk(g, p, [[0, 0], [300, 0]]);
  assert.deepEqual(ev.filter((e) => e.type === 'country').map((e) => e.code), ['RU']); near(p.countries.RU, p.dist, 0.01);
});
test('сохранение и загрузка', () => {
  const [g, p, q] = mk(); walk(g, p, [[0, 0], [100, 0]]); walk(g, q, [[50, -100], [50, 100]]);
  const g2 = new Game({ seed: 's' }), r = g2.loadPlayer(JSON.parse(JSON.stringify(Game.dump(p))));
  for (const k of p.open.map.keys()) r.open.load(k, p.open.save(k));
  for (const k of g.land.map.keys()) g2.land.load(k, JSON.parse(JSON.stringify(g.land.save(k))));
  assert.deepEqual(g2.me(r), g.me(p)); assert.deepEqual(r.open.map, p.open.map); assert.deepEqual(g2.land.map, g.land.map);
});
