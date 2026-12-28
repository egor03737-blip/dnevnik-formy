// Геометрия на плоскости Меркатора. x и y в «растянутых» метрах; настоящие метры = длина * cos(широты).
const R = 6378137, D = Math.PI / 180;
export const toXY = (lat, lng) => ({ x: R * lng * D, y: R * Math.log(Math.tan(Math.PI / 4 + lat * D / 2)) });
export const toLatLng = (x, y) => ({ lat: (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / D, lng: x / R / D });
export const scaleAt = (y) => 1 / Math.cosh(y / R); // cos(широты)
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * scaleAt((a.y + b.y) / 2);

const orient = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
const toSeg = (p, a, b) => {
  const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};
/** Доля пути по ab, где его пересекает cd, или -1. */
export function crossAt(a, b, c, d) {
  const o1 = orient(c, d, a), o2 = orient(c, d, b), o3 = orient(a, b, c), o4 = orient(a, b, d);
  return (o1 > 0) !== (o2 > 0) && (o3 > 0) !== (o4 > 0) ? o1 / (o1 - o2) : -1;
}
/** Расстояние между отрезками в единицах карты (0, если пересеклись). */
export const segDist = (a, b, c, d) =>
  crossAt(a, b, c, d) >= 0 ? 0 : Math.min(toSeg(a, c, d), toSeg(b, c, d), toSeg(c, a, b), toSeg(d, a, b));

export function inRings(rings, p) { // чёт-нечет, поэтому дырки учитываются сами
  let r = false;
  for (const q of rings)
    for (let i = 0, j = q.length - 1; i < q.length; j = i++)
      if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) r = !r;
  return r;
}
export function boxOf(rings) {
  const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const q of rings) for (const p of q) {
    b.x0 = Math.min(b.x0, p.x); b.x1 = Math.max(b.x1, p.x); b.y0 = Math.min(b.y0, p.y); b.y1 = Math.max(b.y1, p.y);
  }
  return b;
}
export const boxHit = (a, b) => a.x0 <= b.x1 && b.x0 <= a.x1 && a.y0 <= b.y1 && b.y0 <= a.y1;
export const signedArea = (q) => {
  let s = 0;
  for (let i = 0, j = q.length - 1; i < q.length; j = i++) s += (q[j].x - q[0].x) * (q[i].y - q[0].y) - (q[i].x - q[0].x) * (q[j].y - q[0].y);
  return s / 2;
};
