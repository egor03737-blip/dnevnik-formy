// Карта: свой игровой стиль поверх данных OpenStreetMap (OpenFreeMap), значки героя, игроков и находок.
import * as ml from '../vendor/maplibre-gl.mjs';
import { item, hero } from './art.js';
import { ITEM, rankOf } from '../shared/items.js';
import { Ground } from './ground.js';
import { barIcon, KIND } from './bars.js';

// Цвета открытого города. Неоткрытую часть слой ground переводит в серый по яркости, поэтому яркости здесь разнесены нарочно.
const INK = { land: '#1a1b20', wood: '#22301a', park: '#263519', sand: '#2e2c22', water: '#0b1f38', path: '#7d9c2a', road: '#c8ff2e', casing: '#0c0d10', rail: '#30323a', house: '#3d404b', text: '#ffffff', halo: '#101114' };

const line = (id, filter, color, w, extra = {}) => ({ id, type: 'line', source: 'osm', 'source-layer': 'transportation', filter, layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.8], ['zoom'], 12, w * 0.12, 15, w * 0.7, 18, w * 4, 20, w * 12], ...extra } });
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
function style(c) {
  const fill = (id, layer, filter, color) => ({ id, type: 'fill', source: 'osm', 'source-layer': layer, ...(filter && { filter }), paint: { 'fill-color': color } });
  const BIG = cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), SMALL = cls('minor', 'service', 'street', 'busway'), PATH = cls('path', 'track', 'pedestrian');
  const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  return { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, reach: empty, bars: empty },
    sky: { 'sky-color': c.halo, 'horizon-color': c.halo, 'fog-color': c.halo },
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.25 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
      fill('green', 'landcover', cls('grass', 'wetland', 'farmland'), c.park), fill('park', 'park', null, c.park), fill('wood', 'landcover', cls('wood'), c.wood),
      fill('sport', 'landuse', cls('pitch', 'playground', 'cemetery'), c.park), fill('sand', 'landcover', cls('sand'), c.sand), fill('water', 'water', null, c.water),
      { id: 'river', type: 'line', source: 'osm', 'source-layer': 'waterway', paint: { 'line-color': c.water, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 18, 9] } },
      { id: 'square', type: 'fill', source: 'osm', 'source-layer': 'transportation', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': c.path } },
      line('rail', cls('rail', 'transit'), c.rail, 2.5), line('small-c', SMALL, c.casing, 5.4), line('big-c', BIG, c.casing, 9.4),
      line('path', PATH, c.path, 2), line('small', SMALL, c.road, 4.4), line('big', BIG, c.road, 8),
      // дома занижены, чтобы не закрывали улицы
      { id: 'house', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building', minzoom: 14, filter: ['!=', ['get', 'hide_3d'], true],
        paint: { 'fill-extrusion-color': c.house, 'fill-extrusion-opacity': 0.84, 'fill-extrusion-height': ['min', 22, ['*', 0.45, ['coalesce', ['get', 'render_height'], 8]]] } },
      { id: 'reach', type: 'line', source: 'reach', paint: { 'line-color': '#101114', 'line-width': 3, 'line-opacity': 0.55, 'line-dasharray': [1.5, 1.5] } },
      { id: 'names', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 15, layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:ru'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 14, 'text-pitch-alignment': 'viewport', 'symbol-spacing': 320 }, paint: { 'text-color': c.halo, 'text-halo-color': c.text, 'text-halo-width': 2 } },
      { id: 'places', type: 'symbol', source: 'osm', 'source-layer': 'place', maxzoom: 15, layout: { 'text-field': ['coalesce', ['get', 'name:ru'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 15 }, paint: { 'text-color': c.halo, 'text-halo-color': c.text, 'text-halo-width': 2 } },
      // бары выше слоя ground, поэтому видны в цвете и там, где игрок ещё не был; открытые важнее закрытых. Где тесно, часть значков прячется до приближения
      { id: 'bars', type: 'symbol', source: 'bars', layout: { 'icon-image': ['concat', 'bar-', ['get', 'kind'], '-', ['get', 's']], 'icon-size': ['interpolate', ['linear'], ['zoom'], 14, 0.62, 17, 1, 19, 1.25], 'icon-anchor': 'bottom', 'icon-padding': 0,
        'symbol-sort-key': ['case', ['get', 'top'], -1, ['match', ['get', 's'], 'open', 0, 'none', 1, 2]], 'icon-allow-overlap': ['step', ['zoom'], false, 18, true], 'text-field': ['step', ['zoom'], '', 16, ['get', 'label']], 'text-font': ['Noto Sans Regular'], 'text-size': 12.5, 'text-anchor': 'top', 'text-offset': [0, 0.15], 'text-max-width': 9, 'text-optional': true },
        paint: { 'text-color': c.halo, 'text-halo-color': c.text, 'text-halo-width': 2 } },
    ] };
}
const fc = (...features) => ({ type: 'FeatureCollection', features });
const feat = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });

export class World {
  constructor(el, { onItem, onTap, onFollow, onLook, onBar }) {
    Object.assign(this, { onItem, onTap, onFollow, onLook, onBar });
    this.items = new Map(); this.others = new Map(); this.data = {}; this.follow = true; this.ground = new Ground();
    this.map = new ml.Map({ container: el, style: style(INK), center: [37.6176, 55.7558], zoom: 16.9, pitch: 58, maxPitch: 66, minZoom: 14, maxZoom: 19, pixelRatio: Math.min(2, devicePixelRatio || 1),
      attributionControl: { compact: true }, fadeDuration: 150, dragRotate: true });
    this.map.touchZoomRotate.enable(); this.map.setPadding({ top: innerHeight * 0.2 });
    // стиль загружается заново, если телефон отобрал у приложения видеопамять
    this.map.on('style.load', () => { for (const k in KIND) for (const s of ['open', 'closed', 'none']) if (!this.map.hasImage(`bar-${k}-${s}`)) this.map.addImage(`bar-${k}-${s}`, barIcon(k, s), { pixelRatio: 2 });
      for (const k in this.data) this.map.getSource(k)?.setData(this.data[k]); if (!this.map.getLayer('ground')) this.map.addLayer(this.ground, 'reach'); });
    this.map.on('moveend', () => { const c = this.map.getCenter(), a = this.eye; if (a && Math.hypot((c.lat - a.lat) * 111, (c.lng - a.lng) * 111 * Math.cos(c.lat * Math.PI / 180)) > 0.9) { this.eye = { lat: c.lat, lng: c.lng }; this.onLook(this.eye); } });
    this.map.on('dragstart', () => this.setFollow(false));
    this.map.on('click', (e) => { const { x, y } = e.point, b = this.map.getLayer('bars') && this.map.queryRenderedFeatures([[x - 6, y - 6], [x + 6, y + 6]], { layers: ['bars'] })[0]; if (b) this.onBar(b.properties.id); else this.onTap(e.lngLat); });
    this.map.on('render', () => this.#scale());
    this.map.on('error', (e) => { if (e.sourceId === 'osm' || /openfreemap/.test(e.error?.url ?? '')) this.onMapError?.(); });
    addEventListener('resize', () => this.map.setPadding({ top: innerHeight * 0.2 }));
  }
  set(k, data) { this.data[k] = data; this.map.getSource(k)?.setData(data); }
  setFollow(v) { if (this.follow !== v) { this.follow = v; this.onFollow(v); } if (v && this.at) this.map.easeTo({ center: [this.at.lng, this.at.lat], zoom: Math.max(16.6, this.map.getZoom()), pitch: 58, duration: 600 }); }

  hero(color, rank, wear) {
    if (!this.me) { const el = document.createElement('div'); el.className = 'mk hero'; el.append(document.createElement('div')); el.style.zIndex = 3; this.me = new ml.Marker({ element: el, anchor: 'bottom' }); }
    this.me.getElement().firstChild.innerHTML = hero(color, rank, wear);
  }
  /** Показать место, где игрок был в прошлый раз, пока ищем GPS. */
  jump(lat, lng) { if (!this.at) this.map.jumpTo({ center: [lng, lat] }); }
  moveHero(p) {
    const first = !this.at, from = this.at ?? p, el = this.me.getElement();
    this.at = { lat: p.lat, lng: p.lng };
    const far = Math.abs(from.lat - p.lat) > 0.003 || Math.abs(from.lng - p.lng) > 0.005;
    if (first) this.me.setLngLat([p.lng, p.lat]).addTo(this.map);
    const step = Math.hypot(p.lat - from.lat, (p.lng - from.lng) * Math.cos(p.lat * Math.PI / 180)) * 111320, t0 = performance.now();
    if (step > 0.6) { clearTimeout(this.still); el.classList.add('walking'); this.still = setTimeout(() => el.classList.remove('walking'), 2500);
      const dir = Math.atan2(p.lng - from.lng, p.lat - from.lat) * 180 / Math.PI - this.map.getBearing(); el.classList.toggle('left', Math.sin(dir * Math.PI / 180) < -0.15); }
    cancelAnimationFrame(this.raf);
    if (first || far || document.hidden) { this.me.setLngLat([p.lng, p.lat]); if (this.follow) this.map.jumpTo({ center: [p.lng, p.lat] }); this.#reach(p); return; }
    const s = this.shown ?? from, dur = 900;
    const go = (t) => { const k = Math.min(1, (t - t0) / dur), c = this.shown = { lat: s.lat + (p.lat - s.lat) * k, lng: s.lng + (p.lng - s.lng) * k };
      this.me.setLngLat([c.lng, c.lat]); this.#reach(c, k === 1); if (this.follow && !this.map.isMoving()) this.map.setCenter([c.lng, c.lat]); if (k < 1) this.raf = requestAnimationFrame(go); };
    this.raf = requestAnimationFrame(go);
  }
  #reach(c, last = true, r = 45) {
    if (!last && performance.now() - (this.reachT ?? 0) < 90) return; // кольцо пересобирается в воркере, каждый кадр не нужно
    this.reachT = performance.now();
    const ring = []; for (let i = 0; i <= 40; i++) { const a = i / 40 * Math.PI * 2; ring.push([c.lng + Math.cos(a) * r / (111320 * Math.cos(c.lat * Math.PI / 180)), c.lat + Math.sin(a) * r / 111320]); }
    this.set('reach', fc(feat('Polygon', [ring])));
  }
  setItems(list) {
    const ids = new Set(list.map((i) => i.id));
    for (const [id, m] of this.items) if (!ids.has(id)) { m.remove(); this.items.delete(id); }
    for (const i of list) {
      if (this.items.has(i.id)) continue;
      const el = document.createElement('div'), b = document.createElement('button'), r = ITEM[i.kind].rarity;
      el.className = `mk item pop ${r}`; setTimeout(() => el.classList.remove('pop'), 600); el.style.setProperty('--d', `-${(i.lat * 1e5 % 26) / 10}s`);
      b.setAttribute('aria-label', ITEM[i.kind].name); b.innerHTML = item(i.kind); b.onclick = (e) => { e.stopPropagation(); this.onItem(i); };
      el.append(b); this.items.set(i.id, Object.assign(new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([i.lng, i.lat]).addTo(this.map), { it: i }));
    }
  }
  setBars(list) { this.set('bars', fc(...list.map(({ id, kind, s, label, top, lng, lat }) => feat('Point', [lng, lat], { id, kind, s, label, top })))); }
  /** Показать место на карте, не двигая героя. */
  show(p) { this.setFollow(false); this.map.easeTo({ center: [p.lng, p.lat], zoom: Math.max(17.2, this.map.getZoom()), duration: 700 }); }
  markNear(ids) { for (const [id, m] of this.items) m.getElement().classList.toggle('near', ids.has(id)); }
  setOthers(list) {
    const ids = new Set(list.map((i) => i.id));
    for (const [id, m] of this.others) if (!ids.has(id)) { m.remove(); this.others.delete(id); }
    for (const o of list) {
      let m = this.others.get(o.id);
      if (!m) { const el = document.createElement('div'), box = document.createElement('div'), n = document.createElement('span'); el.className = 'mk other'; el.append(box, n); this.others.set(o.id, m = new ml.Marker({ element: el, anchor: 'bottom' })); m.setLngLat([o.lng, o.lat]).addTo(this.map); }
      m.setLngLat([o.lng, o.lat]); m.getElement().lastChild.textContent = o.name;
      const look = JSON.stringify([o.color, rankOf(o.dist), o.wear]); if (m.look !== look) { m.look = look; m.getElement().firstChild.innerHTML = hero(o.color, rankOf(o.dist), o.wear); }
    }
  }
  #scale() { // дальние значки меньше: сама карта наклонена, а картинки нет
    const h = innerHeight, z = 2 ** ((this.map.getZoom() - 16.9) * 0.5);
    for (const m of this.items.values()) { const y = this.map.project(m.getLngLat()).y; m.getElement().style.setProperty('--s', Math.max(0.3, Math.min(1.5, (0.32 + 1.05 * y / h) * z)).toFixed(2)); }
  }
}
