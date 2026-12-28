// Копирует сторонние библиотеки в public/vendor и готовит контуры стран.
// Запускать после обновления зависимостей: npm run vendor
import fs from 'node:fs';
import path from 'node:path';
import { feature } from 'topojson-client';
import iso from 'i18n-iso-countries';

const root = path.join(import.meta.dirname, '..');
const nm = (...p) => path.join(root, 'node_modules', ...p);
const out = path.join(root, 'public', 'vendor');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const f of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css'])
  fs.copyFileSync(nm('maplibre-gl/dist', f), path.join(out, f));
fs.copyFileSync(nm('@capacitor/core/dist/capacitor.js'), path.join(out, 'capacitor.js'));
for (const [pkg, name] of [['unbounded', 'unbounded'], ['golos-text', 'golos-text']])
  for (const s of ['cyrillic', 'latin'])
    fs.copyFileSync(nm('@fontsource-variable', pkg, 'files', `${name}-${s}-wght-normal.woff2`), path.join(out, `${name}-${s}.woff2`));

// clipper-lib распространяется как CommonJS, оборачиваем в ES-модуль
const clipper = fs.readFileSync(nm('clipper-lib/clipper.js'), 'utf8');
fs.writeFileSync(path.join(out, 'clipper.js'),
  `const module = { exports: {} };\n(function (module, exports) {\n${clipper}\n}).call(globalThis, module, module.exports);\nexport default module.exports;\n`);

const topo = JSON.parse(fs.readFileSync(nm('world-atlas/countries-50m.json'), 'utf8'));
const r = (v) => Math.round(v * 1000) / 1000;
const countries = {};
for (const f of feature(topo, topo.objects.countries).features) {
  const code = f.id && iso.numericToAlpha2(f.id);
  if (!code || !f.geometry) continue;
  const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  (countries[code] ??= []).push(...polys.map((p) => p.map((ring) => ring.flatMap(([x, y]) => [r(x), r(y)]))));
}
fs.writeFileSync(path.join(out, 'countries.json'), JSON.stringify(countries));
console.log(Object.keys(countries).length, 'стран;', fs.readdirSync(out).join(', '));
