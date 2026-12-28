// Правила игры. Один и тот же код работает на сервере и в одиночном режиме на телефоне.
import { toXY, toLatLng, scaleAt, dist, segDist, crossAt, inRings, boxOf, boxHit, signedArea } from './geo.js';
import { union, subtract, areaOf, polygons } from './land.js';
import { ITEMS, ITEM, RARITY, COLORS, rankOf } from './items.js';

export const RULES = {
  maxAcc: 40,          // хуже этой точности координаты не берём, м
  maxSpeed: 5,         // быстрее уже не пешком, м/с
  gap: 120_000,        // пауза, после которой путь начинается заново
  gapDist: 400,        // если только игрок не остался рядом, м
  reach: 45,           // с какого расстояния можно подобрать, м
  closeDist: 20,       // насколько близко подойти к своему следу, чтобы круг замкнулся, м
  minLoop: 1000,       // минимальная площадь круга, м²
  minWidth: 12,        // защита от «туда и обратно по одной улице»
  minGain: 300,        // меньше этого землю не прирезаем, м²
  view: 450,           // радиус, в котором видны потеряшки, м
  cell: 90, slot: 25 * 60_000, chance: 0.36,
  maxTrail: 6000, maxLoopItems: 40,
};
const G = RULES;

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

// ——— Потеряшки. Их нигде не храним: место и время вычисляются из клетки карты и секрета мира.
const M_LAT = 111320;
const cellCos = (row) => Math.max(0.05, Math.cos((row + 0.5) * G.cell / M_LAT * Math.PI / 180));
const rowOf = (lat) => Math.floor(lat * M_LAT / G.cell);
const colOf = (row, lng) => Math.floor(lng * M_LAT * cellCos(row) / G.cell);
const WEIGHT = Object.values(RARITY).reduce((s, r) => s + r.weight, 0);

function spawn(seed, row, col, slot) {
  const r = rng(`${seed}|${row}|${col}|${slot}`);
  if (r() > G.chance) return null;
  const start = slot * G.slot - phase(seed, row, col);
  const from = start + r() * 8 * 60_000, until = start + G.slot - r() * 5 * 60_000;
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
function* cellsIn(lat0, lng0, lat1, lng1, limit) {
  for (let row = rowOf(lat0); row <= rowOf(lat1); row++)
    for (let col = colOf(row, lng0); col <= colOf(row, lng1); col++) { if (limit-- <= 0) return; yield [row, col]; }
}

// ——— Игра
export class Game {
  constructor({ seed, countryAt = () => null, onDirty = () => {} }) {
    this.seed = seed; this.countryAt = countryAt; this.onDirty = onDirty;
    this.players = new Map();
    this.taken = new Map(); // редкие потеряшки, уже кем-то найденные: id -> время, до которого помнить
  }

  addPlayer({ id, name, color, now = Date.now() }) {
    const p = {
      id, name: cleanName(name), color: COLORS.includes(color) ? color : COLORS[0], created: now, visible: true,
      score: 0, dist: 0, loops: 0, bag: {}, taken: {}, countries: {}, country: null,
      land: [], area: 0, box: null, walk: null, trail: [], pos: null, fix: null, flt: null, lastT: 0, fastUntil: 0,
    };
    this.players.set(id, p); this.onDirty(p);
    return p;
  }
  loadPlayer(d) {
    const p = { ...d, box: d.land.length ? boxOf(d.land) : null };
    retrace(p); this.players.set(p.id, p);
    return p;
  }
  static dump(p) {
    const { box, ...d } = p, r = (v) => Math.round(v * 100) / 100;
    return { ...d, land: d.land.map((q) => q.map((c) => ({ x: r(c.x), y: r(c.y) }))), trail: d.trail.map((c) => ({ x: r(c.x), y: r(c.y), t: c.t })) };
  }
  rename(p, { name, color, visible }) {
    if (name != null) p.name = cleanName(name);
    if (COLORS.includes(color)) p.color = color;
    if (typeof visible === 'boolean') p.visible = visible;
    this.onDirty(p);
  }

  /** Координаты с телефона. walk = номер прогулки или null, если игрок просто смотрит карту. Возвращает список событий. */
  track(p, walk, points, now = Date.now()) {
    const ev = [];
    if (typeof walk !== 'string' || !walk) walk = null; else walk = walk.slice(0, 40);
    if (walk !== p.walk) { p.walk = walk; p.trail = []; if (walk && p.pos) p.pos = null; }
    for (const q of points) {
      const { lat, lng, acc, t } = q ?? {};
      if (![lat, lng, acc, t].every(Number.isFinite) || Math.abs(lat) > 84 || Math.abs(lng) > 180) continue;
      if (acc < 0 || acc > G.maxAcc || t <= p.lastT || t > now + 120_000 || t < now - 12 * 3600_000) continue;
      p.lastT = t;
      this.#step(p, { ...toXY(lat, lng), t, acc }, ev);
    }
    this.onDirty(p);
    return ev;
  }

  #step(p, c, ev) {
    const o = p.pos;
    const anchor = () => { p.pos = p.fix = c; p.flt = { x: c.x, y: c.y, t: c.t, v: c.acc ** 2 }; if (p.trail.length > 1) ev.push({ type: 'cut', after: 0, upto: c.t }); p.trail = []; if (p.walk) push(p, c); };
    if (!o) return anchor();
    let d = dist(o, c); const seen = o.seen ?? o.t;
    if (c.t - seen > G.gap && d > G.gapDist) return anchor();
    const dt = (c.t - Math.max(o.t, seen - 10_000)) / 1000;
    if ((d - Math.min(c.acc, 20) * 0.5) / dt > G.maxSpeed) {
      // одиночный скачок GPS просто пропускаем, а если это надолго, значит игрок едет
      if (c.t - seen > 25_000) { anchor(); p.fastUntil = c.t + 30_000; ev.push({ type: 'fast' }); }
      return;
    }
    p.fix = c;
    // сглаживаем дрожание GPS: чем хуже точность, тем меньше верим новой точке
    const f = p.flt; f.v += Math.min(30, (c.t - f.t) / 1000) * 9;
    const w = f.v / (f.v + Math.max(3, c.acc) ** 2);
    f.x += (c.x - f.x) * w; f.y += (c.y - f.y) * w; f.t = c.t; f.v *= 1 - w;
    c = { ...c, x: f.x, y: f.y }; d = dist(o, c);
    if (d < Math.max(5, c.acc * 0.5)) { o.seen = c.t; return; }
    p.pos = c;
    if (!p.walk) return;

    const was = rankOf(p.dist);
    p.dist += d;
    if (rankOf(p.dist) > was) ev.push({ type: 'rank', rank: rankOf(p.dist) });
    this.#country(p, c, d, ev);
    if (!p.trail.length) push(p, { ...o });
    const prev = p.trail.at(-1);
    push(p, c);
    const loop = findLoop(p.trail) ?? findExtension(p, prev, c);
    if (loop) this.#close(p, loop, ev);
    if (p.trail.length > G.maxTrail) { p.trail.splice(0, 500); retrace(p); }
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

  #close(p, { ring, keep }, ev) {
    const now = p.trail.at(-1).t, before = p.area;
    const cut = { type: 'cut', after: p.trail[keep].t, upto: now };
    p.trail = [...p.trail.slice(0, keep + 1), p.trail.at(-1)]; retrace(p);
    ev.push(cut);

    let gained = 0;
    const land = union(p.land, ring), area = areaOf(land);
    if (area - before >= G.minGain) {
      gained = area - before; p.land = land; p.area = area; p.box = boxOf(land); p.loops++;
      const box = boxOf([ring]);
      for (const v of this.players.values()) {
        if (v === p || !v.box || !boxHit(v.box, box)) continue;
        const rest = subtract(v.land, ring), left = areaOf(rest), lost = v.area - left;
        if (lost < 1) continue;
        v.land = rest; v.area = left; v.box = rest.length ? boxOf(rest) : null;
        this.onDirty(v); ev.push({ type: 'stolen', from: v.id, area: lost });
      }
    }
    const items = [], b = boxOf([ring]), a0 = toLatLng(b.x0, b.y0), a1 = toLatLng(b.x1, b.y1);
    for (const [row, col] of cellsIn(a0.lat, a0.lng, a1.lat, a1.lng, 6000)) {
      const s = spawnNow(this.seed, row, col, now);
      if (s && items.length < G.maxLoopItems && !this.#gone(p, s) && inRings([ring], toXY(s.lat, s.lng))) items.push(this.#take(p, s));
    }
    if (gained || items.length) ev.push({ type: 'loop', gained, items });
  }

  #gone(p, s) { return s.id in p.taken || (RARITY[ITEM[s.kind].rarity].unique && this.taken.has(s.id)); }
  #take(p, s) {
    const it = ITEM[s.kind];
    p.taken[s.id] = s.until;
    if (RARITY[it.rarity].unique) this.taken.set(s.id, s.until);
    const first = !p.bag[s.kind];
    p.bag[s.kind] = (p.bag[s.kind] ?? 0) + 1; p.score += it.points;
    return { id: s.id, kind: s.kind, first, points: it.points };
  }

  /** Игрок нажал на потеряшку. */
  collect(p, id, now = Date.now()) {
    const m = /^(-?\d{1,7})\.(-?\d{1,7})\.(\d{1,9})$/.exec(id);
    const s = m && spawn(this.seed, +m[1], +m[2], +m[3]);
    if (!s || now < s.from || now > s.until + 20_000) return { ok: false, why: 'gone' };
    if (this.#gone(p, s)) return { ok: false, why: s.id in p.taken ? 'mine' : 'taken' };
    if (!p.fix || now - p.lastT > 90_000) return { ok: false, why: 'nogps' };
    if (p.fastUntil > p.lastT) return { ok: false, why: 'fast' };
    if (dist(p.fix, toXY(s.lat, s.lng)) > G.reach + Math.min(p.fix.acc, 20)) return { ok: false, why: 'far' };
    const item = this.#take(p, s);
    this.onDirty(p);
    return { ok: true, item, unique: !!RARITY[ITEM[s.kind].rarity].unique };
  }

  itemsNear(p, now = Date.now()) {
    if (!p.fix) return [];
    const { lat, lng } = toLatLng(p.fix.x, p.fix.y), dy = G.view / M_LAT, dx = dy / Math.cos(lat * Math.PI / 180), out = [];
    for (const [row, col] of cellsIn(lat - dy, lng - dx, lat + dy, lng + dx, 400)) {
      const s = spawnNow(this.seed, row, col, now);
      if (s && !this.#gone(p, s) && dist(p.fix, toXY(s.lat, s.lng)) <= G.view)
        out.push({ id: s.id, kind: s.kind, lat: +s.lat.toFixed(6), lng: +s.lng.toFixed(6), until: s.until });
    }
    return out;
  }

  prune(now = Date.now()) {
    for (const [id, t] of this.taken) if (t + 60_000 < now) this.taken.delete(id);
    for (const p of this.players.values()) for (const id in p.taken) if (p.taken[id] + 60_000 < now) delete p.taken[id];
  }

  /** То, что видит сам игрок. */
  me(p) {
    const { id, name, color, visible, score, dist, loops, bag, countries, area } = p;
    return { id, name, color, visible, score, dist: Math.round(dist), loops, bag, area: Math.round(area),
      countries: Object.fromEntries(Object.entries(countries).map(([k, v]) => [k, Math.round(v)])) };
  }
  /** То, что видят все: имя, цвет и земля. */
  landOf(p) {
    const f = (c) => { const l = toLatLng(c.x, c.y); return [+l.lng.toFixed(6), +l.lat.toFixed(6)]; };
    return { id: p.id, name: p.name, color: p.color, area: Math.round(p.area),
      coords: polygons(p.land).map((poly) => poly.map((r) => { const q = r.map(f); q.push(q[0]); return q; })) };
  }
  trailOf(p) { return p.trail.map((c) => { const l = toLatLng(c.x, c.y); return { lat: l.lat, lng: l.lng, t: c.t }; }); }
  top(key, n = 50) {
    return [...this.players.values()].filter((p) => p[key] > 0).sort((a, b) => b[key] - a[key]).slice(0, n)
      .map((p) => ({ id: p.id, name: p.name, color: p.color, score: p.score, area: Math.round(p.area), dist: Math.round(p.dist) }));
  }
}

export const cleanName = (s) => String(s ?? '').replace(/[\p{C}<>]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 18) || 'Путник';

// ——— След. У каждой точки накопленные длина (l) и площадь (s), чтобы проверять круги за один проход.
function push(p, c) {
  const a = p.trail.at(-1), o = p.trail[0] ?? c;
  p.trail.push({ x: c.x, y: c.y, t: c.t,
    l: a ? a.l + Math.hypot(c.x - a.x, c.y - a.y) : 0,
    s: a ? a.s + (a.x - o.x) * (c.y - o.y) - (c.x - o.x) * (a.y - o.y) : 0 });
}
function retrace(p) { const t = p.trail; p.trail = []; for (const c of t) push(p, c); }

export function findLoop(tr) {
  const n = tr.length - 1;
  if (n < 3) return null;
  const c = tr[n], b = tr[n - 1], o = tr[0], k = scaleAt(c.y), tol = G.closeDist / k;
  for (let i = 0; i < n - 2; i++) {
    const a = tr[i];
    if ((c.l - tr[i + 1].l) * k < 90) break;
    if (Math.min(a.x, tr[i + 1].x) - tol > Math.max(b.x, c.x) || Math.max(a.x, tr[i + 1].x) + tol < Math.min(b.x, c.x)) continue;
    if (segDist(a, tr[i + 1], b, c) > tol) continue;
    const s = c.s - a.s + (c.x - o.x) * (a.y - o.y) - (a.x - o.x) * (c.y - o.y);
    const area = Math.abs(s) / 2 * k * k, len = (c.l - a.l + Math.hypot(c.x - a.x, c.y - a.y)) * k;
    if (area >= G.minLoop && 2 * area / len >= G.minWidth) return { ring: ccw(tr.slice(i)), keep: i };
  }
  return null;
}
const ccw = (q) => { const r = q.map(({ x, y }) => ({ x, y })); return signedArea(r) < 0 ? r.reverse() : r; };

/** Вышел со своей земли и вернулся на неё: прирезаем то, что обошёл. */
function findExtension(p, a, b) {
  if (!p.land.length || !inRings(p.land, b) || inRings(p.land, a)) return null;
  const tr = p.trail, back = hit(p.land, a, b, false);
  if (!back) return null;
  for (let i = tr.length - 3; i >= 0; i--) {
    const out = hit(p.land, tr[i], tr[i + 1], true);
    if (!out) continue;
    if (out.ring !== back.ring) return null;
    const mid = tr.slice(i + 1, -1), q = p.land[back.ring], n = q.length, S = out.p, E = back.p, options = [];
    if (out.edge === back.edge) options.push([S, ...mid, E]);
    else {
      const fwd = [], bwd = [];
      for (let e = back.edge; e !== out.edge; e = (e + 1) % n) fwd.push(q[(e + 1) % n]);
      for (let e = back.edge; e !== out.edge; e = (e - 1 + n) % n) bwd.push(q[e]);
      options.push([S, ...mid, E, ...fwd], [S, ...mid, E, ...bwd]);
    }
    const best = options.sort((u, v) => Math.abs(signedArea(u)) - Math.abs(signedArea(v)))[0];
    const k = scaleAt(b.y), area = Math.abs(signedArea(best)) * k * k;
    return best.length > 2 && area >= G.minLoop ? { ring: ccw(best), keep: i } : null;
  }
  return null;
}
/** Пересечение отрезка ab с границей: первое или последнее по ходу. Ребро e идёт от q[e] к q[e+1]. */
function hit(rings, a, b, last) {
  let best = null;
  rings.forEach((q, ring) => {
    for (let e = 0; e < q.length; e++) {
      const t = crossAt(a, b, q[e], q[(e + 1) % q.length]);
      if (t >= 0 && (!best || (last ? t > best.t : t < best.t))) best = { t, ring, edge: e, p: { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t } };
    }
  });
  return best;
}
