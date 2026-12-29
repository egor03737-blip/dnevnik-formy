// Город поделён на клетки (около 11 м в Москве), клетки лежат кусками 32×32.
// Bits: что открыл один игрок. Owners: чья это территория, одна на всех.
import { WORLD, scaleAt } from './geo.js';

export const CELLS = 2 ** 21, SIDE = 32;
const UNIT = WORLD / CELLS;
export const cellOf = (c) => [Math.floor((c.x / WORLD + 0.5) * CELLS), Math.floor((0.5 - c.y / WORLD) * CELLS)];
export const keyOf = (i, j) => `${i >> 5}.${j >> 5}`;
const spot = (i, j) => (j & 31) * SIDE + (i & 31);
export const cellArea = (y) => (UNIT * scaleAt(y)) ** 2;

/** Клетки не дальше r метров от отрезка ab. */
export function* brush(a, b, r) {
  const m = r / scaleAt((a.y + b.y) / 2), dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const [i0, j0] = cellOf({ x: Math.min(a.x, b.x) - m, y: Math.max(a.y, b.y) + m }), [i1, j1] = cellOf({ x: Math.max(a.x, b.x) + m, y: Math.min(a.y, b.y) - m });
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = ((i + 0.5) / CELLS - 0.5) * WORLD, y = (0.5 - (j + 0.5) / CELLS) * WORLD;
    const t = l ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / l)) : 0;
    if (Math.hypot(x - a.x - t * dx, y - a.y - t * dy) <= m) yield [i, j];
  }
}

const pack = (u8) => btoa(String.fromCharCode(...u8));
const unpack = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

export class Bits {
  constructor() { this.map = new Map(); }
  has(i, j) { const c = this.map.get(keyOf(i, j)), n = spot(i, j); return !!c && (c[n >> 3] >> (n & 7) & 1) === 1; }
  add(i, j) {
    const k = keyOf(i, j), n = spot(i, j); let c = this.map.get(k);
    if (!c) this.map.set(k, c = new Uint8Array(SIDE * SIDE / 8));
    if (c[n >> 3] >> (n & 7) & 1) return false;
    c[n >> 3] |= 1 << (n & 7); return true;
  }
  save(k) { return pack(this.map.get(k)); }
  load(k, s) { this.map.set(k, unpack(s)); }
}

export class Owners {
  constructor() { this.map = new Map(); }
  get(i, j) { const c = this.map.get(keyOf(i, j)); return c ? c.o[c.d[spot(i, j)] - 1] ?? null : null; }
  /** Занимает клетку, если она ничья. */
  claim(i, j, id) {
    const k = keyOf(i, j), n = spot(i, j); let c = this.map.get(k);
    if (!c) this.map.set(k, c = { o: [], d: new Uint8Array(SIDE * SIDE) });
    if (c.d[n]) return false;
    let w = c.o.indexOf(id);
    if (w < 0) { if (c.o.length >= 255) return false; w = c.o.push(id) - 1; }
    c.d[n] = w + 1; return true;
  }
  /** Кусок в сжатом виде: пары «сколько подряд, чьё». */
  save(k) {
    const { o, d } = this.map.get(k), out = [];
    for (let i = 0; i < d.length;) { let n = 1; while (n < 256 && i + n < d.length && d[i + n] === d[i]) n++; out.push(n - 1, d[i]); i += n; }
    return { o, d: pack(out) };
  }
  load(k, { o, d }) {
    const c = { o: [...o], d: new Uint8Array(SIDE * SIDE) }, r = unpack(d);
    for (let i = 0, at = 0; i < r.length; i += 2) { c.d.fill(r[i + 1], at, at + r[i] + 1); at += r[i] + 1; }
    this.map.set(k, c);
  }
}
