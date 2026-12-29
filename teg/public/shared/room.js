// Общение игроков с игрой. На сервере send отправляет в WebSocket, в одиночном режиме прямо в приложение.
import { dist, toXY, toLatLng } from './geo.js';
import { cellOf } from './grid.js';

const NEAR_KM = 3, BLUR = 250;
export const EYE = 8; // сколько кусков карты видно в каждую сторону от середины экрана

export class Room {
  /** auth(key) -> игрок или null; create(name, color) -> { player, key } или { error }; onLand, onOpen, onTag сохраняют изменения */
  constructor(game, { auth, create, solo = false, now = Date.now, onLand = () => {}, onOpen = () => {}, onTag = () => {} }) {
    Object.assign(this, { game, auth, create, solo, now, onLand, onOpen, onTag });
    this.sessions = new Map(); // id игрока -> сессия
  }

  open(send, ctx) {
    const s = { send, ctx, p: null };
    return { receive: (m) => this.#receive(s, m), close: () => { if (this.sessions.get(s.p?.id) === s) this.sessions.delete(s.p.id); s.p = null; } };
  }

  #enter(s, p, key) {
    const old = this.sessions.get(p.id);
    if (old && old !== s) { old.p = null; old.send({ m: 'replaced' }); }
    Object.assign(s, { p, eye: null, items: '', near: '[]', who: new Map(), tags: new Set() });
    this.sessions.set(p.id, s);
    const me = this.game.me(p); s.me = JSON.stringify(me);
    s.send({ m: 'welcome', now: this.now(), solo: this.solo, key, me, ack: p.lastT });
    if (p.away) { s.send({ m: 'ev', list: [{ type: 'away', ...p.away }] }); p.away = null; this.game.onDirty(p); }
    if (p.fix) { const { lat, lng } = toLatLng(p.fix.x, p.fix.y); s.send({ m: 'at', lat, lng }); this.#look(s, p.fix); this.#items(s); }
  }

  #receive(s, m) {
    if (!m || typeof m !== 'object') return;
    const g = this.game, now = this.now();
    if (m.m === 'hello') {
      const p = typeof m.key === 'string' && this.auth(m.key);
      return p ? this.#enter(s, p) : s.send({ m: 'need-join', badKey: !!m.key });
    }
    if (m.m === 'join') {
      if (s.p) return;
      const r = this.create(m.name, m.color, s.ctx);
      return r.error ? s.send({ m: 'join-error', why: r.error }) : this.#enter(s, r.player, r.key);
    }
    const p = s.p;
    if (!p) return;
    switch (m.m) {
      case 'track': {
        if (!Array.isArray(m.pts) || m.pts.length > 500) return;
        const { ev, land, open } = g.track(p, m.pts, now);
        s.send({ m: 'ack', t: m.pts.reduce((t, q) => Math.max(t, Number(q?.t) || 0), 0) });
        for (const k of land) this.onLand(k);
        for (const k of open) this.onOpen(p, k);
        if (!s.eye && p.fix) this.#look(s, p.fix);
        else { const mine = [...open].filter((k) => this.#sees(s, k)); if (mine.length) s.send({ m: 'open', list: mine.map((k) => [k, p.open.save(k)]) }); }
        if (land.size) for (const o of this.sessions.values()) this.#land(o, land);
        for (const e of ev) if (e.type === 'guest') { e.name = g.players.get(e.host)?.name; this.#tell(e.host, { type: 'visit', name: p.visible ? p.name : null }); }
        if (ev.length) s.send({ m: 'ev', list: ev });
        if (open.size) this.#tags(s);
        this.#sendMe(s); this.#items(s);
        return;
      }
      case 'look': {
        if (![m.lat, m.lng].every(Number.isFinite) || Math.abs(m.lat) > 84 || Math.abs(m.lng) > 180) return;
        this.#look(s, toXY(m.lat, m.lng)); return;
      }
      case 'collect': {
        const { share, ...r } = g.collect(p, String(m.id), now);
        s.send({ m: 'collected', id: String(m.id), ...r });
        if (share) this.#tell(share.host, { type: 'share', name: p.visible ? p.name : null, points: share.points, kind: share.kind });
        this.#sendMe(s); this.#items(s); return;
      }
      case 'paint': {
        const r = g.paint(p, m, now);
        s.send({ m: 'painted', ok: r.ok, why: r.why });
        if (r.ok) { this.onTag(r.tag); this.#allTags(); }
        return;
      }
      case 'erase': { const t = g.erase(p, String(m.id)); if (t) { this.onTag(t, true); this.#allTags(); } return; }
      case 'report': { const t = g.report(p, String(m.id)); if (t) { this.onTag(t); this.#allTags(); } return; }
      case 'mute': g.mute(p, String(m.id)); this.#sendMe(s); this.#tags(s); return;
      case 'unmute': g.unmute(p); this.#sendMe(s); this.#tags(s); return;
      case 'wear': g.wear(p, String(m.id)); this.#sendMe(s); return;
      case 'profile':
        g.edit(p, m); this.#sendMe(s);
        for (const o of this.sessions.values()) if (o.who.has(p.id)) o.send({ m: 'who', list: this.#who(o, [p.id]) });
        return;
      case 'top': s.send({ m: 'top', score: g.top('score'), area: g.top('area'), dist: g.top('dist') }); return;
    }
  }

  /** Новость хозяину территории: сразу или при следующем входе. */
  #tell(id, e) {
    const o = this.sessions.get(id), p = this.game.players.get(id);
    if (o) { o.send({ m: 'ev', list: [e] }); this.#sendMe(o); return; }
    if (!p) return;
    p.away ??= { visits: 0, points: 0 }; if (e.type === 'visit') p.away.visits++; else p.away.points += e.points;
    this.game.onDirty(p);
  }
  #sendMe(s) {
    const me = this.game.me(s.p), j = JSON.stringify(me);
    if (j !== s.me) { s.me = j; s.send({ m: 'me', me }); }
  }
  #items(s) {
    const items = this.game.itemsNear(s.p, this.now()), j = items.map((i) => i.id).join();
    if (j !== s.items) { s.items = j; s.send({ m: 'items', items }); }
  }

  // ——— карта вокруг того места, куда смотрит игрок
  #look(s, c) {
    s.eye = cellOf(c).map((v) => v >> 5);
    const keys = [];
    for (let y = -EYE; y < EYE; y++) for (let x = -EYE; x < EYE; x++) keys.push(`${s.eye[0] + x}.${s.eye[1] + y}`);
    const open = keys.filter((k) => s.p.open.map.has(k)).map((k) => [k, s.p.open.save(k)]);
    s.send({ m: 'eye', x: s.eye[0], y: s.eye[1] });
    if (open.length) s.send({ m: 'open', list: open });
    this.#land(s, keys); this.#tags(s);
  }
  #sees(s, k) {
    if (!s.eye) return false;
    const [x, y] = k.split('.').map(Number), dx = x - s.eye[0], dy = y - s.eye[1];
    return dx >= -EYE && dx < EYE && dy >= -EYE && dy < EYE;
  }
  #land(s, keys) {
    const list = [], ids = new Set();
    for (const k of keys) if (this.game.land.map.has(k) && this.#sees(s, k)) { const c = this.game.land.save(k); list.push([k, c]); c.o.forEach((id) => ids.add(id)); }
    if (list.length) s.send({ m: 'land', list, who: this.#who(s, ids) });
  }
  /** Имена и цвета тех, кого этот телефон ещё не знает. */
  #who(s, ids) {
    const out = [];
    for (const id of ids) { const p = this.game.players.get(id), j = p && p.name + p.color; if (p && s.who.get(id) !== j) { s.who.set(id, j); out.push([id, p.name, p.color]); } }
    return out;
  }
  #allTags() { for (const s of this.sessions.values()) this.#tags(s); }
  #tags(s) {
    if (!s.eye) return;
    const g = this.game, now = new Set(), list = [];
    for (let y = -EYE; y < EYE; y++) for (let x = -EYE; x < EYE; x++) for (const id of g.tagsAt.get(`${s.eye[0] + x}.${s.eye[1] + y}`) ?? []) {
      const t = g.tags.get(id); if (!g.seesTag(s.p, t)) continue;
      now.add(id); if (!s.tags.has(id)) { const { rep, ...pub } = t; list.push(pub); }
    }
    const gone = [...s.tags].filter((id) => !now.has(id)); s.tags = now;
    if (list.length || gone.length) s.send({ m: 'tags', list, gone, who: this.#who(s, new Set(list.map((t) => t.by))) });
  }

  /** Раз в несколько секунд: появились и исчезли находки, кто гуляет рядом. */
  tick() {
    const now = this.now(), here = [];
    for (const { p } of this.sessions.values()) {
      if (!p.fix || !p.visible || now - p.lastT > 120_000) continue;
      here.push({ p, pub: { id: p.id, name: p.name, color: p.color, dist: Math.round(p.dist), wear: p.wear, ...blur(p) } });
    }
    for (const s of this.sessions.values()) {
      if (!s.p.fix) continue;
      this.#items(s);
      const list = here.filter((h) => h.p !== s.p && dist(h.p.fix, s.p.fix) < NEAR_KM * 1000).map((h) => h.pub), j = JSON.stringify(list);
      if (j !== s.near) { s.near = j; s.send({ m: 'near', list }); }
    }
    this.game.prune(now);
  }
}

/** Точное место другого игрока не раскрываем: только центр квадрата со стороной около 250 м. */
function blur(p) {
  const { lat, lng } = toLatLng(p.fix.x, p.fix.y);
  const dy = BLUR / 111320, la = (Math.floor(lat / dy) + 0.5) * dy, dx = dy / Math.cos(la * Math.PI / 180);
  let h = 0; for (const c of p.id) h = (h * 31 + c.charCodeAt(0)) >>> 0; // чтобы значки соседей не слипались
  const lo = (Math.floor(lng / dx) + 0.5) * dx;
  return { lat: +(la + ((h % 100) / 100 - 0.5) * dy * 0.7).toFixed(5), lng: +(lo + (((h >> 8) % 100) / 100 - 0.5) * dx * 0.7).toFixed(5) };
}
