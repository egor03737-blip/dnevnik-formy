// Собирает лучшие рестораны и фастфуд Белграда в public/food.json: npm run food
// Оценки, число отзывов и часы: Google по подборкам Wanderlog. Отметки Мишлен: гид 2026 года, по сообщениям прессы.
// Можно дать папку с уже скачанными страницами (*.txt): npm run food -- papka
import fs from 'node:fs';
import path from 'node:path';

const LISTS = [74275, 70706, 29651, 1818686, 38577, 20726, 83199, 88554, 1562391, 1093, 1572836, 1552688, 52856, 81414, 84984, 2878];
const MIN = { rest: 4.7, fast: 4.6, guide: 4.5, reviews: 300 };
// звезда и Bib Gourmand входят всегда, «рекомендован» только с хорошей оценкой гостей
const MICHELIN = { 'Langouste Restoran': 'star', 'Bela Reka': 'bib', 'Iva New Balkan Cuisine': 'bib', 'Restaurant Souvenir': 'pick', 'Restoran Magellan': 'pick', 'Restoran 27': 'pick', 'Legat 1903': 'pick',
  'Comunale Caffe e Cucina': 'pick', 'Salon 1905': 'pick', 'Klub književnika': 'pick', 'Mezestoran Dvoriste': 'pick', 'Gušti mora': 'pick', 'Homa Central Bistrot': 'pick', 'SkyLounge Belgrade': 'pick', 'Na Ćošku': 'pick', 'Ebisu rooftop restaurant': 'pick' };
// Istok в подборках нет: место и часы из OpenStreetMap
const EXTRA = [{ id: 'g-istok', name: 'Istok', kind: 'rest', lat: 44.81885, lng: 20.46272, hours: 'Mo-Th, Su 12:00-24:00, Fr, Sa 12:00-25:00; PH off', addr: 'Gospodar Jevremova', checked: '2024-07-13', web: 'https://istokrestoran.com/', about: 'вьетнамская кухня', guide: 'bib' }];
// у этих в подборках часов нет, берём из OpenStreetMap
const OSM_HOURS = { 'Gorilla Burger Bar': 'Mo off; Tu-Su 10:00-02:00', 'Ćirino drvce': 'Mo-Th 06:00-24:00; Fr-Sa 06:00-01:00' };
const FAST = /fast food|hamburger|food court|^grill$|sandwich|shawarma|falafel/i;
const FAST_NAMES = new Set(['Burgerizza Burger Bar', 'Gorilla Burger Bar', 'Furuna Lebanese Bakery', 'Zendwich', 'Pizza Box', 'Babalu']);
const SKIP = /^(hotel|bakery|pastry shop|cookie shop|coffee shop|cocktail bar|brewery|pub|bar|art cafe|wine bar)$/i;
const ABOUT = [[/serbian/i, 'сербская кухня'], [/hamburger|burger/i, 'бургеры'], [/sushi|japanese/i, 'суши и японская кухня'], [/neapolitan|italian/i, 'итальянская кухня'], [/pizza/i, 'пицца'], [/seafood|fish/i, 'рыба и морепродукты'], [/shawarma|falafel/i, 'шаурма и фалафель'],
  [/thai/i, 'тайская кухня'], [/chinese/i, 'китайская кухня'], [/indian/i, 'индийская кухня'], [/lebanese/i, 'ливанская кухня'], [/latin american/i, 'латиноамериканская кухня'], [/vegetarian/i, 'вегетарианская кухня'], [/mediterranean/i, 'средиземноморская кухня'], [/asian/i, 'азиатская кухня'], [/fusion/i, 'фьюжн'], [/fine dining/i, 'высокая кухня']];

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'], t4 = (s) => `${s.slice(0, 2)}:${s.slice(2)}`;
/** Часы Google → запись, которую понимает shared/hours.js. */
function hours(periods) {
  if (!periods?.length) return undefined;
  if (periods.length === 1 && !periods[0].close) return '24/7';
  const week = new Map();
  for (const { open, close } of periods) { if (!close) return undefined; const d = DAYS[open.day]; week.set(d, [...(week.get(d) ?? []), `${t4(open.time)}-${t4(close.time)}`]); }
  const same = new Map(); for (const d of [...DAYS.slice(1), 'Su']) if (week.has(d)) { const k = week.get(d).sort().join(','); same.set(k, [...(same.get(k) ?? []), d]); }
  return [...same].map(([k, d]) => `${d.length === 7 ? 'Mo-Su' : d.join(',')} ${k}`).join('; ');
}
const link = (u) => { try { const x = new URL(u); return /^https?:$/.test(x.protocol) ? x.href : undefined; } catch { return undefined; } };
/** Достаёт объект, записанный в страницу: идёт по скобкам, помня о строках. */
function state(html) {
  const a = html.indexOf('{', html.indexOf('window.__MOBX_STATE__')); let deep = 0, str = false;
  for (let i = a; i < html.length; i++) { const c = html[i]; if (str) { if (c === '\\') i++; else if (c === '"') str = false; } else if (c === '"') str = true; else if (c === '{') deep++; else if (c === '}' && !--deep) return JSON.parse(html.slice(a, i + 1)).placesListPage.data.data; }
  throw new Error('Страница изменилась, данных нет');
}
async function* pages() {
  const dir = process.argv[2];
  if (dir) { for (const f of fs.readdirSync(dir).filter((f) => /^l\d+\.txt$/.test(f))) yield fs.readFileSync(path.join(dir, f), 'utf8'); return; }
  for (const id of LISTS) { const r = await fetch(`https://wanderlog.com/list/geoCategory/${id}`, { headers: { 'user-agent': 'teg-game-build' } }); if (!r.ok) throw new Error(`Список ${id}: ${r.status}`); yield await r.text(); await new Promise((f) => setTimeout(f, 1000)); }
}

const all = new Map(); let date = '';
for await (const html of pages()) {
  const d = state(html), at = new Map(d.boardSections.flatMap((s) => s.blocks).filter((b) => b.place).map((b) => [b.place.placeId, b.place]));
  const m = /updated[^A-Z]{0,40}([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(html.replace(/<[^>]+>/g, '')); const seen = m ? new Date(m[1] + ' UTC').toISOString().slice(0, 10) : undefined; if (seen > date) date = seen;
  // место бывает в нескольких подборках: берём запись, где отзывов больше, она свежее
  for (const p of d.placeMetadata) if (at.has(p.placeId) && !(all.get(p.placeId)?.numRatings >= p.numRatings)) all.set(p.placeId, { ...p, ...at.get(p.placeId), name: p.name, seen });
}
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const list = [...all.values()].flatMap((p) => {
  const cats = p.categories ?? [], guide = MICHELIN[p.name], fast = FAST_NAMES.has(p.name) || /snack bar/i.test(cats[0]) || cats.some((c) => FAST.test(c)), kind = fast && !guide ? 'fast' : 'rest';
  if (p.businessStatus !== 'OPERATIONAL' || p.permanentlyClosed || !p.rating || p.numRatings < MIN.reviews) return [];
  if (!guide && !FAST_NAMES.has(p.name) && SKIP.test(cats[0] ?? '')) return [];
  if (p.rating < (guide === 'star' || guide === 'bib' ? 0 : guide ? MIN.guide : MIN[kind])) return [];
  const text = cats.join(' ') + (/burger/i.test(p.name) ? ' burger' : '');
  return [{ id: 'g' + p.placeId, name: p.name.replace(/\s*(\||\(| - ).*$/, '').trim(), kind, lat: r5(p.latitude), lng: r5(p.longitude), hours: hours(p.openingPeriods) ?? OSM_HOURS[p.name], osmHours: !p.openingPeriods?.length && OSM_HOURS[p.name] ? true : undefined, addr: /\bRS$|unnamed|apartments/i.test(p.address?.split(',')[0] ?? 'RS') ? undefined : p.address.split(',')[0], checked: p.seen, web: link(p.website),
    about: ABOUT.find(([r]) => r.test(text))?.[1], rating: p.rating, votes: p.numRatings, guide }];
}).concat(EXTRA).sort((a, b) => (a.id < b.id ? -1 : 1));
fs.writeFileSync(path.join(import.meta.dirname, '../public/food.json'), `{"date":"${date}","list":[\n${list.map((b) => JSON.stringify(b)).join(',\n')}\n]}\n`);
console.log(date, 'ресторанов', list.filter((b) => b.kind === 'rest').length, 'фастфуда', list.filter((b) => b.kind === 'fast').length, 'без часов', list.filter((b) => !b.hours).length);
