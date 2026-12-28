// Операции над землёй игроков. Земля = список колец {x,y} (внешние против часовой, дырки по часовой).
import C from '../vendor/clipper.js';
import { scaleAt, signedArea } from './geo.js';

const S = 100; // сантиметры
const run = (op, subj, clip) => {
  const o = (clip[0] ?? subj[0])[0]; // считаем от местного начала координат, чтобы числа были небольшими
  const conv = (rs) => rs.map((r) => r.map((p) => ({ X: Math.round((p.x - o.x) * S), Y: Math.round((p.y - o.y) * S) })));
  const c = new C.Clipper(), out = new C.Paths();
  c.StrictlySimple = true;
  c.AddPaths(conv(subj), C.PolyType.ptSubject, true);
  c.AddPaths(conv(clip), C.PolyType.ptClip, true);
  c.Execute(op, out, C.PolyFillType.pftNonZero, C.PolyFillType.pftNonZero);
  return C.Clipper.CleanPolygons(out, 0.3 * S)
    .filter((r) => r.length > 2 && Math.abs(C.Clipper.Area(r)) > 15 * S * S)
    .map((r) => r.map((p) => ({ x: p.X / S + o.x, y: p.Y / S + o.y })));
};
export const union = (a, loop) => run(C.ClipType.ctUnion, a, [loop]);
export const subtract = (a, loop) => run(C.ClipType.ctDifference, a, [loop]);
export const areaOf = (rings) => rings.reduce((s, r) => s + signedArea(r) * scaleAt(r[0].y) ** 2, 0);

/** Группирует кольца в многоугольники с дырками: [[внешнее, дырка, ...], ...] */
export function polygons(rings) {
  const outer = rings.filter((r) => signedArea(r) > 0).map((r) => [r]);
  for (const h of rings) {
    if (signedArea(h) > 0) continue;
    const p = h[0];
    const own = outer.filter(([q]) => {
      let r = false;
      for (let i = 0, j = q.length - 1; i < q.length; j = i++)
        if ((q[i].y > p.y) !== (q[j].y > p.y) && p.x < (q[j].x - q[i].x) * (p.y - q[i].y) / (q[j].y - q[i].y) + q[i].x) r = !r;
      return r;
    }).sort((a, b) => signedArea(a[0]) - signedArea(b[0]))[0];
    own?.push(h);
  }
  return outer;
}
