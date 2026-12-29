// Правила игры. Один и тот же код работает на сервере и в одиночном режиме на телефоне.
import { toXY, toLatLng, scaleAt, dist } from './geo.js';
import { Bits, Owners, brush, cellOf, keyOf, cellArea } from './grid.js';
import { ITEMS, ITEM, RARITY, COLORS, PAINT, rankOf } from './items.js';

export const RULES = {
  maxAcc: 40,          // хуже этой точности координаты не берём, м
  maxSpeed: 5,         // быстрее уже не пешком, м/с
  gap: 120_000,        // пауза, после которой путь начинается заново
  gapDist: 400,        // если только игрок не остался рядом, м
  open: 24,            // на сколько метров вокруг открывается город
  join: 60,            // после паузы полосу между точками открываем, только если они ближе, м
  reach: 45,           // с какого расстояния можно подобрать, м
  view: 450,           // радиус, в котором видны находки, м
  cell: 70, slot: 25 * 60_000, chance: 0.6, // находки: клетка, сколько живут, как часто
  share: 0.2,          // доля очков хозяину, если на его территории что-то нашёл гость
  tagSize: 36, tagGap: 20, tagsPerDay: 30, tagsMax: 300, // граффити: размер и расстояние между ними, м
  hideAfter: 3,        // столько жалоб прячут рисунок от всех
};
const G = RULES, HOUR = 3600_000;

function rng(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ——— Находки. Их нигде не храним: место и время вычисляются из клетки карты и номера игрока, поэтому у каждого они свои.
const M_LAT = 111320;
const cellCos = (row) => Math.max(0.05, Math.cos((row + 0.5) * G.cell / M_LAT * Math.PI / 180));
const rowOf = (lat) => Math.floor(lat * M_LAT / G.cell);
const colOf = (row, lng) => Math.floor(lng * M_LAT * cellCos(row) / G.cell);
const WEIGHT = Object.values(RARITY).reduce((s, r) => s + r.weight, 0);

function spawn(seed, row, col, slot) {
  const r = rng(`${seed}|${row}|${col}|${slot}`);
  if (r() > G.chance) return null;
  const start = slot * G.slot - phase(seed, row, col);
  const from = start + r() * 5 * 60_000, until = start + G.slot - r() * 4 * 60_000;
  let w = r() * WEIGHT, rarity = 'common';
  for (const [k, v] of Object.entries(RARITY)) { rarity = k; if ((w -= v.weight) < 0) break; }
  const kinds = ITEMS.filter((i) => i.rarity === rarity);
  const kind = kinds[Math.floor(r() * kinds.length)].id;
  const lat = (row + 0.1 + 0.8 * r()) * G.cell / M_LAT, lng = (col + 0.1 + 0.8 * r()) * G.cell / (M_LAT * cellCos(row));
  return { id: `${row}.${col}.${slot}`, kind, lat, lng, from, until: Math.round(until) };
}
const phase = (seed, row, col) => Math.floor(rng(`${seed}~${row}~${col}`)() * G.slot);
const spawnNow = (seed, row, col, now) => {
  const s = spawn(seed, row, col, Math.floor((now + phase(seed, row, col)) / G.slot));
  return s && now >= s.from && now < s.until ? s : null;
};

export class Game {
  constructor({ seed, countryAt = () => null, onDirty = () => {} }) {
    this.seed = seed; this.countryAt = countryAt; this.onDirty = onDirty;
    this.players = new Map();
    this.land = new Owners();
    this.tags = new Map(); this.tagsAt = new Map(); // граффити по номеру и по куску карты
    this.visits = new Map(); // «гость|хозяин» -> когда последний раз об этом сказали
  }

  addPlayer({ id, name, color, now = Date.now() }) {
    const p = { id, name: cleanName(name), color: COLORS.includes(color) ? color : COLORS[0], created: now, visible: true,
      score: 0, dist: 0, area: 0, seen: 0, bag: {}, wear: {}, taken: {}, countries: {}, country: null, muted: [], away: null,
      pos: null, fix: null, recent: [], flt: null, lastT: 0, fastUntil: 0, open: new Bits() };
    this.players.set(id, p); this.onDirty(p);
    return p;
  }
  /** Открытые клетки хранятся отдельно от остального: их много, а меняются они понемногу. */
  static dump({ open, ...d }) { return d; }
  loadPlayer(d) { const p = { ...d, open: new Bits() }; this.players.set(p.id, p); return p; }

  edit(p, { name, color, visible }) {
    if (name != null) p.name = cleanName(name);
    if (COLORS.includes(color)) p.color = color;
    if (typeof visible === 'boolean') p.visible = visible;
    this.onDirty(p);
  }
  /** Надеть вещь или снять, если она уже надета. */
  wear(p, id) {
    const it = ITEM[id];
    if (!it || !Object.hasOwn(p.bag, id)) return;
    if (p.wear[it.slot] === id) delete p.wear[it.slot]; else p.wear[it.slot] = id;
    this.onDirty(p);
  }

  /** Координаты с телефона. Возвращает события и куски карты, которые изменились. */
  track(p, points, now = Date.now()) {
    const out = { ev: [], land: new Set(), open: new Set() };
    for (const q of points) {
      const { lat, lng, acc, t } = q ?? {};
      if (![lat, lng, acc, t].every(Number.isFinite) || Math.abs(lat) > 84 || Math.abs(lng) > 180) continue;
      if (acc < 0 || acc > G.maxAcc || t <= p.lastT || t > now + 120_000 || t < now - 12 * HOUR) continue;
      p.lastT = t;
      this.#step(p, { ...toXY(lat, lng), t, acc }, out);
    }
    this.onDirty(p);
    return out;
  }

  #step(p, c, out) {
    const o = p.pos, last = p.fix;
    const anchor = () => { p.pos = p.fix = c; p.recent = [c]; p.flt = { x: c.x, y: c.y, t: c.t, v: c.acc ** 2 }; };
    if (!o || (c.t - last.t > G.gap && dist(o, c) > G.gapDist)) { anchor(); return this.#open(p, c, c, out); }
    // скорость меряем и от прошлой точки, и за последние 15 секунд: так дрожание GPS не мешает бежать, а машина заметна
    const tooFast = (q) => (dist(q, c) - Math.min(c.acc, 20) * 0.7) / ((c.t - q.t) / 1000) > G.maxSpeed;
    if (tooFast(last) || tooFast(p.recent[0])) {
      // одиночный скачок GPS просто пропускаем, а если это надолго, значит игрок едет: город из окна не открывается
      if (c.t - last.t > 25_000) { anchor(); if (p.fastUntil < c.t) out.ev.push({ type: 'fast' }); p.fastUntil = c.t + 45_000; }
      return;
    }
    if (c.t < p.fastUntil) { const r = p.recent; anchor(); p.recent = [...r, c].filter((q) => c.t - q.t <= 15_000); return; }
    p.fix = c; p.recent = [...p.recent, c].filter((q) => c.t - q.t <= 15_000);
    // сглаживаем дрожание GPS: чем хуже точность, тем меньше верим новой точке
    const f = p.flt; f.v += Math.min(30, (c.t - f.t) / 1000) * 9;
    const w = f.v / (f.v + Math.max(3, c.acc) ** 2);
    f.x += (c.x - f.x) * w; f.y += (c.y - f.y) * w; f.t = c.t; f.v *= 1 - w;
    c = { ...c, x: f.x, y: f.y }; const d = dist(o, c);
    if (d < Math.max(5, c.acc * 0.5)) return;
    p.pos = c;
    const was = rankOf(p.dist);
    p.dist += d;
    if (rankOf(p.dist) > was) out.ev.push({ type: 'rank', rank: rankOf(p.dist) });
    this.#country(p, c, d, out.ev);
    this.#open(p, d <= G.join || c.t - last.t < 30_000 ? o : c, c, out);
  }

  /** Открывает город вдоль пути. Ничья земля становится территорией игрока навсегда, чужая остаётся чужой. */
  #open(p, a, b, out) {
    const area = cellArea(b.y);
    for (const [i, j] of brush(a, b, G.open)) {
      if (p.open.add(i, j)) { p.seen += area; out.open.add(keyOf(i, j)); }
      if (this.land.claim(i, j, p.id)) { p.area += area; out.land.add(keyOf(i, j)); }
    }
    const host = this.land.get(...cellOf(b));
    if (!host || host === p.id) return;
    const k = `${p.id}|${host}`;
    if (!(this.visits.get(k) > b.t - HOUR / 2)) out.ev.push({ type: 'guest', host });
    this.visits.set(k, b.t);
  }

  #country(p, c, d, ev) {
    const k = p.country;
    if (!k || dist(k, c) > 500) {
      const { lat, lng } = toLatLng(c.x, c.y);
      p.country = { x: c.x, y: c.y, code: this.countryAt(lat, lng) };
    }
    const code = p.country.code;
    if (!code) return;
    if (!(code in p.countries)) { p.countries[code] = 0; ev.push({ type: 'country', code }); }
    p.countries[code] += d;
  }

  #seed(p) { return `${this.seed}/${p.id}`; }
  /** Стоит ли игрок сейчас на ногах и знаем ли мы где: нужно и для находок, и для граффити. */
  #here(p, now) { return !p.fix || now - p.lastT > 90_000 ? 'nogps' : p.fastUntil > p.lastT ? 'fast' : null; }

  itemsNear(p, now = Date.now()) {
    if (!p.fix) return [];
    const { lat, lng } = toLatLng(p.fix.x, p.fix.y), dy = G.view / M_LAT, dx = dy / Math.cos(lat * Math.PI / 180), out = [], seed = this.#seed(p);
    for (let row = rowOf(lat - dy); row <= rowOf(lat + dy); row++) for (let col = colOf(row, lng - dx); col <= colOf(row, lng + dx); col++) {
      const s = spawnNow(seed, row, col, now), c = s && toXY(s.lat, s.lng);
      if (s && !(s.id in p.taken) && p.open.has(...cellOf(c)) && dist(p.fix, c) <= G.view)
        out.push({ id: s.id, kind: s.kind, lat: +s.lat.toFixed(6), lng: +s.lng.toFixed(6), until: s.until });
    }
    return out;
  }
  collect(p, id, now = Date.now()) {
    const m = /^(-?\d{1,7})\.(-?\d{1,7})\.(\d{1,9})$/.exec(id), s = m && spawn(this.#seed(p), +m[1], +m[2], +m[3]), c = s && toXY(s.lat, s.lng);
    if (!s || now < s.from || now > s.until + 20_000 || !p.open.has(...cellOf(c))) return { ok: false, why: 'gone' };
    if (s.id in p.taken) return { ok: false, why: 'mine' };
    const why = this.#here(p, now) ?? (dist(p.fix, c) > G.reach + Math.min(p.fix.acc, 20) ? 'far' : null);
    if (why) return { ok: false, why };
    const it = ITEM[s.kind], first = !p.bag[s.kind], put = first && !p.wear[it.slot];
    p.taken[s.id] = s.until; p.bag[s.kind] = (p.bag[s.kind] ?? 0) + 1; p.score += it.points;
    if (put) p.wear[it.slot] = s.kind;
    const host = this.players.get(this.land.get(...cellOf(c)));
    let share = null;
    if (host && host !== p) { share = { host: host.id, points: Math.ceil(it.points * G.share), kind: s.kind }; host.score += share.points; this.onDirty(host); }
    this.onDirty(p);
    return { ok: true, item: { id: s.id, kind: s.kind, first, put, points: it.points }, share };
  }

  // ——— Граффити. Рисунок хранится линиями: [краска, толщина, x, y, x, y, …], координаты 0…255.
  paint(p, { rot, s }, now = Date.now()) {
    const lines = cleanLines(s);
    if (!lines) return { ok: false, why: 'empty' };
    const why = this.#here(p, now); if (why) return { ok: false, why };
    const mine = [...this.tags.values()].filter((t) => t.by === p.id);
    if (mine.length >= G.tagsMax || mine.filter((t) => t.t > now - 24 * HOUR).length >= G.tagsPerDay) return { ok: false, why: 'limit' };
    // рисунок ложится на асфальт у ног героя, ближе к смотрящему, и читается с той стороны, с которой его рисовали
    rot = Number.isFinite(rot) ? ((Math.round(rot) % 360) + 360) % 360 : 0;
    const f = p.flt, step = -20 / scaleAt(f.y), a = rot * Math.PI / 180, c = { x: f.x + Math.sin(a) * step, y: f.y + Math.cos(a) * step };
    const [i, j] = cellOf(c);
    for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++)
      for (const id of this.tagsAt.get(keyOf(i + x * 32, j + y * 32)) ?? []) { const t = this.tags.get(id); if (t.rep.length < G.hideAfter && dist(toXY(t.lat, t.lng), c) < G.tagGap) return { ok: false, why: 'busy' }; }
    const { lat, lng } = toLatLng(c.x, c.y);
    const tag = { id: Math.floor(now / 1000).toString(36) + Math.random().toString(36).slice(2, 8), by: p.id, lat: +lat.toFixed(6), lng: +lng.toFixed(6), rot, s: lines, t: now, rep: [] };
    this.loadTag(tag);
    return { ok: true, tag };
  }
  loadTag(t) { this.tags.set(t.id, t); const k = this.tagKey(t); this.tagsAt.get(k)?.add(t.id) ?? this.tagsAt.set(k, new Set([t.id])); }
  tagKey(t) { return keyOf(...cellOf(toXY(t.lat, t.lng))); }
  /** Чужое граффити видно, только если дошёл до него сам. */
  seesTag(p, t) {
    if (t.by === p.id) return true;
    if (t.rep.length >= G.hideAfter || t.rep.includes(p.id) || p.muted.includes(t.by)) return false;
    const [i, j] = cellOf(toXY(t.lat, t.lng)); // рисунок больше клетки: хватит и соседней
    for (let y = -1; y < 2; y++) for (let x = -1; x < 2; x++) if (p.open.has(i + x, j + y)) return true;
    return false;
  }
  erase(p, id) {
    const t = this.tags.get(id); if (t?.by !== p.id) return null;
    this.tags.delete(id); this.tagsAt.get(this.tagKey(t)).delete(id); return t;
  }
  report(p, id) {
    const t = this.tags.get(id); if (!t || t.by === p.id || !this.seesTag(p, t)) return null;
    t.rep.push(p.id); return t;
  }
  mute(p, id) {
    if (id === p.id || !this.players.has(id) || p.muted.includes(id)) return;
    p.muted.push(id); this.onDirty(p);
  }
  unmute(p) { p.muted = []; this.onDirty(p); }

  prune(now = Date.now()) {
    for (const p of this.players.values()) for (const id in p.taken) if (p.taken[id] + 60_000 < now) delete p.taken[id];
    for (const [k, t] of this.visits) if (t < now - HOUR) this.visits.delete(k);
  }

  /** То, что видит сам игрок. */
  me(p) {
    const { id, name, color, visible, score, dist, bag, wear, countries, area, seen, muted } = p;
    return { id, name, color, visible, score, dist: Math.round(dist), area: Math.round(area), seen: Math.round(seen), bag, wear, muted: muted.length,
      countries: Object.fromEntries(Object.entries(countries).map(([k, v]) => [k, Math.round(v)])) };
  }
  top(key, n = 50) {
    return [...this.players.values()].filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, n)
      .map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, area: Math.round(p.area), dist: Math.round(p.dist) }));
  }
}

export const cleanName = (s) => String(s ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 18) || 'Без имени';

/** Проверяет присланный рисунок. Возвращает линии или null. */
export function cleanLines(s) {
  if (!Array.isArray(s) || !s.length || s.length > 80) return null;
  let total = 0; const out = [];
  for (const l of s) {
    if (!Array.isArray(l) || l.length < 4 || l.length % 2 || (total += l.length) > 4000) return null;
    if (!l.every((v) => Number.isInteger(v) && v >= 0 && v <= 255) || l[0] >= PAINT.length || l[1] < 4 || l[1] > 40) return null;
    out.push([...l]);
  }
  return out;
}
