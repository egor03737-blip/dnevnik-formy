// Карта: свой игровой стиль поверх данных OpenStreetMap (OpenFreeMap), земля игроков, след, значки.
import * as ml from '../vendor/maplibre-gl.mjs';
import { item, traveler } from './art.js';
import { ITEM } from '../shared/items.js';

const DAY = { land: '#b5e18d', town: '#c4e6a0', wood: '#7cc46a', park: '#93d377', sand: '#f3e2a6', water: '#54bfe3', waterLine: '#54bfe3', path: '#f6efcf', road: '#ffffff', casing: '#93bf7c', rail: '#8fae86',
  house: '#f7ecd3', text: '#1f4d45', halo: '#ffffffcc', sky: '#7fd0ee', horizon: '#e6f7f4', fog: '#cdeed0' };
const NIGHT = { land: '#2b5a5c', town: '#306064', wood: '#1d4a48', park: '#24564e', sand: '#5c6a58', water: '#173a66', waterLine: '#173a66', path: '#5f8583', road: '#8fb0ac', casing: '#214a4c', rail: '#20484a',
  house: '#4b7a80', text: '#eafff8', halo: '#173c40cc', sky: '#12224a', horizon: '#3c5f86', fog: '#2f5a68' };

const line = (id, filter, color, w, extra = {}) => ({ id, type: 'line', source: 'osm', 'source-layer': 'transportation', filter, layout: { 'line-cap': 'round', 'line-join': 'round' },
  paint: { 'line-color': color, 'line-width': ['interpolate', ['exponential', 1.8], ['zoom'], 12, w * 0.12, 15, w * 0.7, 18, w * 4, 20, w * 12], ...extra } });
const cls = (...c) => ['match', ['get', 'class'], c, true, false];
function style(c) {
  const fill = (id, layer, filter, color) => ({ id, type: 'fill', source: 'osm', 'source-layer': layer, ...(filter && { filter }), paint: { 'fill-color': color } });
  const BIG = cls('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), SMALL = cls('minor', 'service', 'street', 'busway'), PATH = cls('path', 'track', 'pedestrian');
  const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } };
  return { version: 8, glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' }, lands: empty, reach: empty, trail: { ...empty, lineMetrics: true }, close: empty },
    sky: { 'sky-color': c.sky, 'horizon-color': c.horizon, 'fog-color': c.fog, 'sky-horizon-blend': 0.7, 'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.55 },
    light: { anchor: 'viewport', color: '#ffffff', intensity: 0.22 },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': c.land } },
      fill('town', 'landuse', cls('residential', 'commercial', 'industrial', 'retail'), c.town),
      fill('green', 'landcover', cls('grass', 'wetland', 'farmland'), c.park), fill('park', 'park', null, c.park), fill('wood', 'landcover', cls('wood'), c.wood),
      fill('sport', 'landuse', cls('pitch', 'playground', 'cemetery'), c.park), fill('sand', 'landcover', cls('sand'), c.sand), fill('water', 'water', null, c.water),
      { id: 'river', type: 'line', source: 'osm', 'source-layer': 'waterway', paint: { 'line-color': c.waterLine, 'line-width': ['interpolate', ['linear'], ['zoom'], 12, 1, 18, 9] } },
      { id: 'square', type: 'fill', source: 'osm', 'source-layer': 'transportation', filter: ['match', ['geometry-type'], ['Polygon', 'MultiPolygon'], true, false], paint: { 'fill-color': c.path } },
      line('rail', cls('rail', 'transit'), c.rail, 2.5), line('small-c', SMALL, c.casing, 5.4), line('big-c', BIG, c.casing, 9.4),
      line('path', PATH, c.path, 2), line('small', SMALL, c.road, 4.4), line('big', BIG, c.road, 8),
      { id: 'lands', type: 'fill', source: 'lands', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.34 } },
      { id: 'lands-l', type: 'line', source: 'lands', layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': ['case', ['get', 'mine'], 5, 3] } },
      { id: 'reach', type: 'fill', source: 'reach', paint: { 'fill-color': '#ffffff', 'fill-opacity': 0.28 } }, { id: 'reach-l', type: 'line', source: 'reach', paint: { 'line-color': '#ffffff', 'line-width': 3, 'line-opacity': 0.85 } },
      { id: 'close-f', type: 'fill', source: 'close', filter: ['==', ['geometry-type'], 'Polygon'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.16 } },
      { id: 'close', type: 'line', source: 'close', filter: ['==', ['geometry-type'], 'LineString'], paint: { 'line-color': ['get', 'color'], 'line-width': 4, 'line-dasharray': [1, 1.6] } },
      { id: 'trail-c', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 11 } },
      { id: 'trail', type: 'line', source: 'trail', layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 6 } },
      // дома занижены, чтобы не закрывали улицы
      { id: 'house', type: 'fill-extrusion', source: 'osm', 'source-layer': 'building', minzoom: 14, filter: ['!=', ['get', 'hide_3d'], true],
        paint: { 'fill-extrusion-color': c.house, 'fill-extrusion-opacity': 0.82, 'fill-extrusion-height': ['min', 22, ['*', 0.45, ['coalesce', ['get', 'render_height'], 8]]] } },
      { id: 'names', type: 'symbol', source: 'osm', 'source-layer': 'transportation_name', minzoom: 15, layout: { 'symbol-placement': 'line', 'text-field': ['coalesce', ['get', 'name:ru'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 13 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.6 } },
      { id: 'places', type: 'symbol', source: 'osm', 'source-layer': 'place', maxzoom: 15, layout: { 'text-field': ['coalesce', ['get', 'name:ru'], ['get', 'name']], 'text-font': ['Noto Sans Regular'], 'text-size': 15 }, paint: { 'text-color': c.text, 'text-halo-color': c.halo, 'text-halo-width': 1.8 } },
    ] };
}
const fc = (...features) => ({ type: 'FeatureCollection', features });
const feat = (type, coordinates, properties = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });
const isNight = () => { const h = new Date().getHours(); return h >= 21 || h < 6; };

export class World {
  constructor(el, { onItem, onTap, onFollow }) {
    Object.assign(this, { onItem, onTap, onFollow });
    this.items = new Map(); this.others = new Map(); this.data = {}; this.follow = true; this.night = isNight();
    this.map = new ml.Map({ container: el, style: style(this.night ? NIGHT : DAY), center: [37.6176, 55.7558], zoom: 16.9, pitch: 58, maxPitch: 68, minZoom: 11, maxZoom: 19,
      attributionControl: { compact: true }, fadeDuration: 150, dragRotate: true });
    this.map.touchZoomRotate.enable(); this.map.setPadding({ top: innerHeight * 0.2 });
    this.map.on('style.load', () => { for (const k in this.data) this.map.getSource(k)?.setData(this.data[k]); });
    this.map.on('dragstart', () => this.setFollow(false));
    this.map.on('click', (e) => this.onTap(e.lngLat));
    this.map.on('render', () => this.#scale());
    this.map.on('error', (e) => { if (e.sourceId === 'osm' || /openfreemap/.test(e.error?.url ?? '')) this.onMapError?.(); });
    addEventListener('resize', () => this.map.setPadding({ top: innerHeight * 0.2 }));
    setInterval(() => { if (isNight() !== this.night) { this.night = !this.night; this.map.setStyle(style(this.night ? NIGHT : DAY)); } }, 60_000);
  }
  set(k, data) { this.data[k] = data; this.map.getSource(k)?.setData(data); }
  setFollow(v) { if (this.follow !== v) { this.follow = v; this.onFollow(v); } if (v && this.at) this.map.easeTo({ center: [this.at.lng, this.at.lat], zoom: Math.max(16.4, this.map.getZoom()), pitch: 58, duration: 600 }); }

  hero(color, rank) {
    if (!this.me) { const el = document.createElement('div'); el.className = 'mk hero'; el.append(document.createElement('div')); el.style.zIndex = 3; this.me = new ml.Marker({ element: el, anchor: 'bottom' }); }
    this.me.getElement().firstChild.innerHTML = traveler(color, rank); this.color = color;
  }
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
      el.className = `mk item ${r}`; el.style.setProperty('--d', `-${(i.lat * 1e5 % 26) / 10}s`);
      b.setAttribute('aria-label', ITEM[i.kind].name); b.innerHTML = item(i.kind); b.onclick = (e) => { e.stopPropagation(); this.onItem(i); };
      el.append(b); this.items.set(i.id, Object.assign(new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([i.lng, i.lat]).addTo(this.map), { it: i }));
    }
  }
  markNear(ids) { for (const [id, m] of this.items) m.getElement().classList.toggle('near', ids.has(id)); }
  setOthers(list) {
    const ids = new Set(list.map((i) => i.id));
    for (const [id, m] of this.others) if (!ids.has(id)) { m.remove(); this.others.delete(id); }
    for (const o of list) {
      let m = this.others.get(o.id);
      if (!m) { const el = document.createElement('div'), box = document.createElement('div'), n = document.createElement('span'); el.className = 'mk other'; box.innerHTML = traveler(o.color, o.rank); el.append(box, n); this.others.set(o.id, m = new ml.Marker({ element: el, anchor: 'bottom' })); m.setLngLat([o.lng, o.lat]).addTo(this.map); }
      m.setLngLat([o.lng, o.lat]); m.getElement().lastChild.textContent = o.name;
    }
  }
  #scale() { // дальние значки меньше: сама карта наклонена, а картинки нет
    const h = innerHeight, z = 2 ** ((this.map.getZoom() - 16.9) * 0.5);
    for (const m of this.items.values()) { const y = this.map.project(m.getLngLat()).y; m.getElement().style.setProperty('--s', Math.max(0.3, Math.min(1.5, (0.32 + 1.05 * y / h) * z)).toFixed(2)); }
  }
  setLands(lands, myId) { this.set('lands', fc(...[...lands.values()].filter((l) => l.coords.length).map((l) => feat('MultiPolygon', l.coords, { color: l.color, mine: l.id === myId })))); }
  setTrail(pts, close) {
    const c = pts.map((p) => [p.lng, p.lat]), color = this.color;
    this.set('trail', fc(...(c.length > 1 ? [feat('LineString', c, { color })] : [])));
    this.set('close', fc(...(close ? [feat('Polygon', [[...c, c[0]]], { color }), feat('LineString', [c.at(-1), c[0]], { color })] : [])));
  }
}
