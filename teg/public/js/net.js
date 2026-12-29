// Связь с игрой: общий сервер по WebSocket или одиночный мир прямо в телефоне.
import { Game } from '../shared/game.js';
import { Room } from '../shared/room.js';
import { makeCountries } from '../shared/countries.js';

export const store = {
  get(k, d = null) { try { return JSON.parse(localStorage.getItem('teg.' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { v == null ? localStorage.removeItem('teg.' + k) : localStorage.setItem('teg.' + k, JSON.stringify(v)); } catch { /* память полна или закрыта */ } },
};
/** Приводит введённый адрес к виду https://host, либо null. */
export function cleanServer(s) {
  s = String(s ?? '').trim(); if (!s) return null;
  if (!/^https?:\/\//i.test(s)) s = (/^(localhost|\d+\.\d+\.\d+\.\d+)/.test(s) ? 'http://' : 'https://') + s;
  try { return new URL(s).origin; } catch { return null; }
}
export function serverUrl() {
  const own = store.get('server');
  if (own === 'solo') return null;
  if (own) return own;
  return window.GAME_SERVER === 'same' ? location.origin : cleanServer(window.GAME_SERVER);
}

export class Net {
  constructor({ url, world = 'solo', onMessage, onStatus }) {
    Object.assign(this, { url, world, onMessage, onStatus });
    this.keyName = url ? 'key@' + url : 'key#' + world;
    this.queueName = 'queue@' + (url ?? world);
    this.queue = store.get(this.queueName, []); // точки, которые сервер ещё не подтвердил
    this.offset = 0; this.ready = false; this.busy = 0; this.tries = 0;
  }
  get key() { return store.get(this.keyName); }
  set key(v) { store.set(this.keyName, v); }

  async start() {
    this.timer = setInterval(() => this.flush(), 2000);
    if (this.url) return this.#dial();
    const res = await fetch('vendor/countries.json');
    const dbName = 'world#' + this.world, saved = store.get(dbName);
    const game = new Game({ seed: saved?.seed ?? Math.random().toString(36).slice(2), countryAt: makeCountries(await res.json()), onDirty: () => { this.dirty = true; } });
    if (saved?.player) {
      const p = game.loadPlayer(saved.player);
      for (const [k, s] of Object.entries(saved.open)) { p.open.load(k, s); const [x, y] = k.split('.').map(Number); for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++) if (p.open.has(x * 32 + i, y * 32 + j)) game.land.claim(x * 32 + i, y * 32 + j, p.id); }
      for (const t of saved.tags) game.loadTag(t);
    }
    const only = () => [...game.players.values()][0];
    const room = new Room(game, { solo: true, onTag: () => { this.dirty = true; }, auth: () => only(), create: (name, color) => ({ player: only() ?? game.addPlayer({ id: 'me', name, color }), key: 'solo' }) });
    // в одиночном мире вся открытая земля и есть своя, поэтому храним её один раз
    this.save = () => { const p = only(); if (!this.dirty || !p) return; this.dirty = false;
      store.set(dbName, { seed: game.seed, player: Game.dump(p), open: Object.fromEntries([...p.open.map.keys()].map((k) => [k, p.open.save(k)])), tags: [...game.tags.values()] }); };
    const link = room.open((m) => queueMicrotask(() => this.#got(m)));
    this.link = { send: (m) => link.receive(m) };
    this.roomTimer = setInterval(() => { room.tick(); this.save(); }, 4000);
    addEventListener('pagehide', this.save); document.addEventListener('visibilitychange', this.save);
    this.onStatus('solo'); this.#hello();
  }
  #dial() {
    if (this.dead) return;
    const ws = this.ws = new WebSocket(this.url.replace(/^http/, 'ws') + '/ws');
    ws.onopen = () => { this.link = { send: (m) => ws.send(JSON.stringify(m)) }; this.#hello(); };
    ws.onmessage = (e) => this.#got(JSON.parse(e.data));
    ws.onclose = (e) => {
      this.ready = false; this.link = null; this.busy = 0;
      if (this.dead) return;
      if (e.code === 4001) return this.onStatus('replaced');
      this.onStatus('offline');
      this.redial = setTimeout(() => this.#dial(), Math.min(15_000, 1000 * 2 ** this.tries++));
    };
  }
  #hello() { this.link.send({ m: 'hello', key: this.key ?? undefined }); }
  #got(m) {
    if (m.m === 'welcome') {
      if (m.key) this.key = m.key;
      this.offset = m.now - Date.now(); this.ready = true; this.tries = 0; this.busy = 0;
      this.queue = this.queue.filter((q) => q.t > m.ack);
      if (this.url) this.onStatus('online');
    }
    if (m.m === 'ack') { this.busy = 0; this.queue = this.queue.filter((q) => q.t > m.t); store.set(this.queueName, this.queue.length ? this.queue : null); }
    this.onMessage(m);
    if (m.m === 'ack' && this.queue.length > 5) this.flush();
  }
  send(m) { if (this.link && (this.ready || m.m === 'join' || m.m === 'hello')) { this.link.send(m); return true; } return false; }

  /** walking: идёт записанная прогулка. Без связи копим только её. */
  track(p, walking) {
    const last = this.queue.at(-1);
    const q = { lat: +p.lat.toFixed(6), lng: +p.lng.toFixed(6), acc: Math.round(p.acc), t: Math.round(p.t + this.offset) };
    if ((last && q.t <= last.t) || (!this.ready && !walking)) return;
    this.queue.push(q);
    if (this.queue.length > 20_000) this.queue.splice(0, 1000);
    if (!this.ready && this.queue.length % 10 === 0) store.set(this.queueName, this.queue);
  }
  flush() {
    if (!this.ready || !this.queue.length || Date.now() - this.busy < 8000) return;
    this.busy = Date.now(); this.send({ m: 'track', pts: this.queue.slice(0, 300) });
  }
  now() { return Date.now() + this.offset; }
}
