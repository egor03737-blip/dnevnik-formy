// Часы работы заведений: разбор записи OpenStreetMap (opening_hours) и ответ «открыто ли сейчас».
// Время всегда местное, белградское, в каком бы поясе ни был телефон.
const DAYS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];
export const DAY_NAMES = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const D = '(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)', T = '\\d\\d:\\d\\d\\s*-\\s*\\d\\d:\\d\\d';
const RULE = new RegExp(`^(?:(${D}(?:\\s*[-,]\\s*${D})*)\\s+)?(24/7|${T}(?:\\s*,\\s*${T})*|off|closed|open|"[^"]*")\\s*(?:[;,]\\s*|$)`);
const DAY = 1440, min = (s) => { const [h, m] = s.split(':'); return h * 60 + +m; };

/** → { week: [7 дней, с понедельника, по списку [с, до] в минутах], ph: 'off' | 'open' | null } или null, если запись не разобрать. */
export function parseHours(text) {
  let s = String(text ?? '').trim(), ph = null, known = false; const week = DAYS.map(() => []);
  if (!s) return null;
  while (s) {
    const m = RULE.exec(s); if (!m) return null; s = s.slice(m[0].length);
    const days = new Set(), v = m[2];
    for (const part of (m[1] ?? 'Mo-Su').split(',')) {
      const [a, b = a] = part.trim().split(/\s*-\s*/); if (a === 'PH') { days.add('PH'); continue; }
      for (let i = DAYS.indexOf(a), n = 0; n < 7; i = (i + 1) % 7, n++) { days.add(i); if (DAYS[i] === b) break; }
    }
    const list = v === '24/7' ? [[0, DAY]] : /^\d/.test(v) ? v.split(',').map((r) => { let [a, b] = r.trim().split(/\s*-\s*/).map(min); if (b <= a) b += DAY; return [a, b]; }) : [];
    if (days.delete('PH')) ph = list.length || v === 'open' ? 'open' : 'off';
    if (v === 'open' && days.size) return null; // «открыто» без времени
    if (days.size && v[0] !== '"') known = true;
    for (const d of days) week[d] = list;
  }
  return known ? { week, ph } : null;
}

const FMT = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Belgrade', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
/** Белградские календарный день (число суток), день недели с понедельника и минуты от полуночи. */
export function belgrade(ms) {
  const p = Object.fromEntries(FMT.formatToParts(ms).map((x) => [x.type, +x.value])), day = Date.UTC(p.year, p.month - 1, p.day) / 864e5;
  return { day, dow: (day + 3) % 7, min: p.hour * 60 + p.minute };
}
const FIXED = new Set(['1-1', '1-2', '1-7', '2-15', '2-16', '5-1', '5-2', '11-11']);
/** Нерабочий праздник в Сербии: постоянные даты и четыре дня православной Пасхи. */
export function isHoliday(day) {
  const d = new Date(day * 864e5), y = d.getUTCFullYear();
  if (FIXED.has(`${d.getUTCMonth() + 1}-${d.getUTCDate()}`)) return true;
  const a = (19 * (y % 19) + 15) % 30, b = (2 * (y % 4) + 4 * (y % 7) - a + 34) % 7, m = Math.floor((a + b + 114) / 31);
  const easter = Date.UTC(y, m - 1, (a + b + 114) % 31 + 1) / 864e5 + 13; // юлианский календарь отстаёт на 13 дней
  return day >= easter - 2 && day <= easter + 1;
}
const on = (h, day) => (h.ph === 'off' && isHoliday(day) ? [] : h.week[(day + 3) % 7]);

/** → { open, always, till } или { open: false, from, inDays }; минуты от полуночи. */
export function statusAt(h, ms) {
  const { day, min: now } = belgrade(ms);
  if (h.week.every((l) => l.length === 1 && l[0][0] === 0 && l[0][1] === DAY)) return { open: true, always: true };
  for (const back of [1, 0]) for (const [a, b] of on(h, day - back)) if (now + back * DAY >= a && now + back * DAY < b) return { open: true, till: b % DAY, left: b - now - back * DAY };
  for (let d = 0; d < 8; d++) { const next = on(h, day + d).map((r) => r[0]).filter((a) => d || a > now).sort((x, y) => x - y)[0]; if (next != null) return { open: false, from: next, inDays: d }; }
  return { open: false };
}
export const clock = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const dayText = (l) => (!l.length ? 'закрыто' : l.map(([a, b]) => (a === 0 && b === DAY ? 'круглосуточно' : `${clock(a)}–${clock(b)}`)).join(', '));
