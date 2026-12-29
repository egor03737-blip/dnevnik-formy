// Определяет страну по координатам без интернета.
// Контуры грубые, поэтому у самой границы страна не засчитывается, пока не отойдёте вглубь.
const KM = 111.32;
const BORDER_KM = 4;
const COAST_KM = 12;

export function makeCountries(data) {
  const list = [];
  for (const [code, polys] of Object.entries(data))
    for (const rings of polys) {
      const box = [Infinity, Infinity, -Infinity, -Infinity], o = rings[0];
      for (let i = 0; i < o.length; i += 2) {
        box[0] = Math.min(box[0], o[i]); box[2] = Math.max(box[2], o[i]);
        box[1] = Math.min(box[1], o[i + 1]); box[3] = Math.max(box[3], o[i + 1]);
      }
      list.push({ code, rings, box });
    }

  const inside = (rings, x, y) => {
    let r = false;
    for (const p of rings)
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
        if ((p[i + 1] > y) !== (p[j + 1] > y) && x < (p[j] - p[i]) * (y - p[i + 1]) / (p[j + 1] - p[i + 1]) + p[i]) r = !r;
    return r;
  };
  const distKm = (rings, x, y) => {
    const kx = KM * Math.cos(y * Math.PI / 180);
    let best = Infinity;
    for (const p of rings)
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const ax = (p[j] - x) * kx, ay = (p[j + 1] - y) * KM, bx = (p[i] - x) * kx, by = (p[i + 1] - y) * KM;
        const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
        const t = l ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l)) : 0;
        best = Math.min(best, Math.hypot(ax + t * dx, ay + t * dy));
      }
    return best;
  };

  /** Код страны или null, если рядом граница или открытое море. */
  return function countryAt(lat, lng) {
    const padY = COAST_KM / KM, padX = padY / Math.max(0.1, Math.cos(lat * Math.PI / 180));
    const near = list.filter(({ box }) => lng > box[0] - padX && lng < box[2] + padX && lat > box[1] - padY && lat < box[3] + padY);
    const home = near.find((c) => inside(c.rings, lng, lat));
    if (home) {
      // у карликовых стран «вглубь» отойти некуда
      if (home.box[2] - home.box[0] < 0.6 && home.box[3] - home.box[1] < 0.6) return home.code;
      for (const c of near) if (c.code !== home.code && distKm(c.rings, lng, lat) < BORDER_KM) return null;
      return home.code;
    }
    const close = near.map((c) => ({ code: c.code, d: distKm(c.rings, lng, lat) })).filter((c) => c.d < COAST_KM).sort((a, b) => a.d - b.d);
    if (!close.length) return null;
    const other = close.find((c) => c.code !== close[0].code);
    return other && other.d - close[0].d < BORDER_KM ? null : close[0].code;
  };
}
