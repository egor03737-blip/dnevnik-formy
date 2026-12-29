// Плоскость Меркатора. x и y в «растянутых» метрах; настоящие метры = длина * cos(широты).
const R = 6378137, D = Math.PI / 180;
export const WORLD = 2 * Math.PI * R;
export const toXY = (lat, lng) => ({ x: R * lng * D, y: R * Math.log(Math.tan(Math.PI / 4 + lat * D / 2)) });
export const toLatLng = (x, y) => ({ lat: (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / D, lng: x / R / D });
export const scaleAt = (y) => 1 / Math.cosh(y / R); // cos(широты)
export const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) * scaleAt((a.y + b.y) / 2);
