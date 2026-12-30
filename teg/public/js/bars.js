// Бары и пабы Белграда: данные OpenStreetMap, значки для карты, подписи «открыто до…».
import { parseHours, statusAt, isHoliday, belgrade, clock, DAY_NAMES } from '../shared/hours.js';

export const KIND = { bar: 'Бар', pub: 'Паб' };
const IN = ['в понедельник', 'во вторник', 'в среду', 'в четверг', 'в пятницу', 'в субботу', 'в воскресенье'];

export async function loadBars() {
  const r = await fetch('bars.json'); if (!r.ok) throw new Error('bars ' + r.status);
  const { date, list } = await r.json();
  return { date, list: list.map((b) => ({ ...b, plan: parseHours(b.hours) })) };
}
/** Состояние на сейчас: { s: open | closed | none, short: для карты, text: для карточки }. */
export function barState(b, now = Date.now()) {
  if (!b.plan) return { s: 'none', short: '', text: b.hours ? `Часы: ${b.hours.replaceAll('"', '')}` : 'Часы не указаны' };
  const t = statusAt(b.plan, now);
  if (t.always) return { s: 'open', short: '24 часа', text: 'Открыто круглосуточно' };
  if (t.open) return { s: 'open', short: `до ${clock(t.till)}`, text: `Открыто до ${clock(t.till)}${t.left <= 45 ? `, закроется через ${t.left} мин` : ''}` };
  if (t.from == null) return { s: 'closed', short: 'закрыто', text: 'Закрыто' };
  const when = t.inDays === 0 ? '' : t.inDays === 1 ? 'завтра ' : IN[(belgrade(now).dow + t.inDays) % 7] + ' ';
  return { s: 'closed', short: t.inDays ? 'закрыто' : `с ${clock(t.from)}`, text: `Закрыто, откроется ${when}в ${clock(t.from)}` };
}
export const today = (now = Date.now()) => { const { day, dow } = belgrade(now); return { dow, holiday: isHoliday(day) }; };
export { DAY_NAMES };

const FILL = { open: '#ffb02e', closed: '#7c818d', none: '#ffffff' };
const GLASS = { pub: 'M9 11h11v15H9zM20 14h3.500v8H20M12.700 15v7M16.300 15v7M8.500 11c0-4 4-4.500 5-3 1.500-2 6-1.500 6.500 3', bar: 'M8 9h16l-8 9zM16 18v8M11.500 26h9M19 6l-3 6' };
/** Значок-наклейка 32×32, рисуется сразу в нужной плотности. */
export function barIcon(kind, s, ratio = 2) {
  const c = document.createElement('canvas'); c.width = c.height = 32 * ratio; const x = c.getContext('2d'); x.scale(ratio, ratio);
  x.beginPath(); x.roundRect(2, 2, 28, 28, 9); x.fillStyle = FILL[s]; x.fill(); x.lineWidth = 2.5; x.strokeStyle = '#101114'; x.stroke();
  x.lineWidth = 2; x.lineJoin = x.lineCap = 'round'; x.stroke(new Path2D(GLASS[kind]));
  return x.getImageData(0, 0, c.width, c.height);
}
export const barSvg = (kind, s) => `<svg class="bi" viewBox="0 0 32 32" aria-hidden="true"><rect x="2" y="2" width="28" height="28" rx="9" fill="${FILL[s]}" stroke="#101114" stroke-width="2.500"/><path d="${GLASS[kind]}" fill="none" stroke="#101114" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>`;
