import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseHours, statusAt, isHoliday, belgrade, dayText } from '../public/shared/hours.js';

const BARS = JSON.parse(fs.readFileSync(new URL('../public/bars.json', import.meta.url)));
const day = (y, m, d) => Date.UTC(y, m - 1, d) / 864e5;
const bg = (s) => Date.parse(s + '+01:00'); // зимнее время Белграда

test('часы: дни, запятые вместо точек с запятой, время после полуночи', () => {
  const h = parseHours('Su-Th 09:00-24:00, Fr,Sa 09:00-01:00');
  assert.deepEqual(h.week.map(dayText), ['09:00–00:00', '09:00–00:00', '09:00–00:00', '09:00–00:00', '09:00–01:00', '09:00–01:00', '09:00–00:00']);
  assert.deepEqual(parseHours('Fr, Sa 09:00-25:00').week[4], parseHours('Fr-Sa 09:00-01:00').week[4]);
  assert.deepEqual(parseHours('Mo-Su 10:00-20:00; Su off').week[6], []);
  assert.deepEqual(parseHours('Mo-Fr 08:00-12:00,17:00-23:00').week[0], [[480, 720], [1020, 1380]]);
});
test('часы: непонятное не выдумываем', () => {
  for (const s of ['', undefined, 'как получится', '"Opens for events"', 'Mo-Fr 9-17', 'sunset-02:00']) assert.equal(parseHours(s), null, s);
});
test('открыто ли сейчас: полночь, вчерашняя ночь, следующий рабочий день', () => {
  const h = parseHours('Mo-Th 18:00-24:00; Fr-Sa 18:00-02:00'); // 1 января 2027 это пятница
  assert.deepEqual(statusAt(h, bg('2026-12-30T17:59')), { open: false, from: 1080, inDays: 0 });
  assert.deepEqual(statusAt(h, bg('2026-12-30T18:00')), { open: true, till: 0, left: 360 });
  assert.equal(statusAt(h, bg('2026-12-31T00:00')).open, false);
  assert.deepEqual(statusAt(h, bg('2027-01-10T01:30')), { open: true, till: 120, left: 30 }); // воскресенье, ещё субботняя ночь
  assert.deepEqual(statusAt(h, bg('2027-01-10T02:00')), { open: false, from: 1080, inDays: 1 });
  assert.equal(statusAt(parseHours('24/7'), bg('2026-12-30T04:00')).always, true);
});
test('праздники Сербии и пометка PH', () => {
  for (const d of [day(2027, 1, 1), day(2026, 4, 10), day(2026, 4, 13), day(2027, 5, 2), day(2027, 4, 30), day(2027, 5, 3)]) assert.ok(isHoliday(d));
  for (const d of [day(2026, 12, 30), day(2026, 4, 14), day(2026, 4, 9)]) assert.ok(!isHoliday(d));
  const at = bg('2027-01-01T20:00');
  assert.equal(statusAt(parseHours('Mo-Su 15:00-24:00; PH closed'), at).open, false);
  assert.equal(statusAt(parseHours('Mo-Su 15:00-24:00'), at).open, true);
});
test('время белградское, летнее тоже', () => {
  assert.equal(belgrade(Date.UTC(2026, 6, 1, 22, 30)).min, 30); assert.equal(belgrade(Date.UTC(2026, 6, 1, 22, 30)).dow, 3);
  assert.equal(belgrade(Date.UTC(2026, 11, 30, 23, 30)).min, 30);
});
test('файл еды: только высокие оценки, часы разбираются', () => {
  const { list } = JSON.parse(fs.readFileSync(new URL('../public/food.json', import.meta.url)));
  assert.ok(list.length > 50); assert.equal(new Set(list.map((b) => b.id)).size, list.length);
  for (const b of list) {
    assert.ok(b.lat > 44.6 && b.lat < 45 && b.lng > 20.1 && b.lng < 20.7, b.name); if (b.web) assert.match(b.web, /^https?:\/\//); if (b.hours) assert.ok(parseHours(b.hours), b.hours);
    if (b.guide === 'star' || b.guide === 'bib') continue;
    assert.ok(b.votes >= 300 && b.rating >= (b.guide ? 4.5 : b.kind === 'rest' ? 4.7 : 4.6), b.name);
  }
});
test('файл баров: все в Белграде, ссылки безопасны, часы разбираются', () => {
  const { list } = BARS; assert.ok(list.length > 300); assert.equal(new Set(list.map((b) => b.id)).size, list.length);
  for (const b of list) { assert.ok(b.name && b.lat > 44.6 && b.lat < 45 && b.lng > 20.1 && b.lng < 20.7, b.id); if (b.web) assert.match(b.web, /^https?:\/\//); }
  const bad = list.filter((b) => b.hours && !parseHours(b.hours)).map((b) => b.hours);
  assert.ok(bad.length <= 3, bad.join(' | '));
});
