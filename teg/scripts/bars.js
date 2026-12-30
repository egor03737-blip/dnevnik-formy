// Собирает бары и пабы Белграда с часами работы из OpenStreetMap в public/bars.json.
// Запускать, когда хочется обновить данные: npm run bars
// Можно дать готовый ответ Overpass файлом: npm run bars -- otvet.json
import fs from 'node:fs';
import path from 'node:path';

const HOSTS = ['overpass.private.coffee', 'overpass.kumi.systems', 'overpass-api.de'];
const BOX = '44.66,20.20,44.96,20.66';
// точные теги, а не шаблон: их сервер ищет по индексу
const query = `[out:json][timeout:15][maxsize:16000000][bbox:${BOX}];(${['bar', 'pub', 'biergarten'].map((a) => `node[amenity=${a}];way[amenity=${a}];`).join('')});out tags center;`;

async function load() {
  for (let i = 0; i < 6; i++) {
    const host = HOSTS[i % HOSTS.length];
    try {
      const r = await fetch(`https://${host}/api/interpreter`, { method: 'POST', body: new URLSearchParams({ data: query }), headers: { 'user-agent': 'teg-game-build' }, signal: AbortSignal.timeout(20_000) });
      if (r.ok) { const j = await r.json(); if (j.elements?.length && !j.remark) return j; console.log(j.remark); }
      console.log(host, r.status);
    } catch (e) { console.log(host, e.message); }
    await new Promise((f) => setTimeout(f, 5000));
  }
  throw new Error('Серверы Overpass не ответили, попробуй позже');
}
const link = (u) => { try { const x = new URL(/^https?:/i.test(u) ? u : 'https://' + u); return /^https?:$/.test(x.protocol) && x.hostname.includes('.') ? x.href : undefined; } catch { return undefined; } };
const insta = (s) => (s && (/^https?:/i.test(s) ? link(s) : link('https://www.instagram.com/' + s.replace(/^@/, '') + '/')));
const r5 = (v) => Math.round(v * 1e5) / 1e5;

const { elements, osm3s } = process.argv[2] ? JSON.parse(fs.readFileSync(process.argv[2], 'utf8')) : await load();
const list = elements.flatMap(({ type, id, lat, lon, center, tags: t }) => {
  const name = t['name:sr-Latn'] ?? t.name ?? t['name:en'] ?? t['name:ru'];
  if (!name || !['bar', 'pub', 'biergarten'].includes(t.amenity)) return []; // без имени на улице не узнать
  return [{ id: type[0] + id, name, kind: t.amenity === 'bar' ? 'bar' : 'pub', lat: r5(lat ?? center.lat), lng: r5(lon ?? center.lon), hours: t.opening_hours,
    addr: t['addr:street'] && [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), checked: t['check_date:opening_hours'] ?? t.check_date,
    web: link(t.website ?? t['contact:website'] ?? '') ?? insta(t['contact:instagram']) }];
}).sort((a, b) => (a.id < b.id ? -1 : 1));
const out = path.join(import.meta.dirname, '../public/bars.json');
fs.writeFileSync(out, `{"date":"${osm3s.timestamp_osm_base.slice(0, 10)}","list":[\n${list.map((b) => JSON.stringify(b)).join(',\n')}\n]}\n`);
console.log(list.length, 'заведений, с часами', list.filter((b) => b.hours).length);
