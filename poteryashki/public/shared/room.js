// Общение игроков с игрой. На сервере send отправляет в WebSocket, в одиночном режиме прямо в приложение.
import { dist, toXY, toLatLng } from './geo.js';

const LANDS_KM = 8, NEAR_KM = 3, BLUR = 250;

export class Room {
  /** auth(key) -> игрок или null; create(name, color) -> { player, key } или { error } */
  constructor(game, { auth, create, solo = false, now = Date.now }) {
    Object.assign(this, { game, auth, create, solo, now });
    this.sessions = new Map(); // id игрока -> сессия
  }

  open(send, ctx) {
    const s = { send, ctx, p: null, landsAt: null, items: '', me: '', sentT: 0 };
    return { receive: (m) => this.#receive(s, m), close: () => { if (this.sessions.get(s.p?.id) === s) this.sessions.delete(s.p.id); s.p = null; } };
  }

  #enter(s, p, key) {
    const old = this.sessions.get(p.id);
    if (old && old !== s) { old.p = null; old.send({ m: 'replaced' }); }
    s.p = p; s.landsAt = null; s.items = ''; this.sessions.set(p.id, s);
    s.me = JSON.stringify(this.game.me(p));
    s.sentT = p.trail.at(-1)?.t ?? 0;
    s.send({ m: 'welcome', now: this.now(), solo: this.solo, key, me: this.game.me(p), walk: p.walk, trail: this.game.trailOf(p), ack: p.lastT });
    this.#world(s);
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
        const ev = g.track(p, m.walk, m.pts, now);
        const cut = ev.some((e) => e.type === 'cut') || !p.trail.some((c) => c.t === s.sentT);
        const trail = g.trailOf(p), fresh = cut ? trail : trail.filter((c) => c.t > s.sentT);
        s.sentT = p.trail.at(-1)?.t ?? 0;
        const last = m.pts.reduce((t, q) => Math.max(t, Number(q?.t) || 0), 0);
        s.send({ m: 'ack', t: last, trail: cut || fresh.length ? { full: cut, pts: fresh } : undefined });
        const mine = ev.filter((e) => e.type !== 'cut').map((e) => (e.type === 'stolen' ? { ...e, name: g.players.get(e.from).name } : e));
        if (mine.length) s.send({ m: 'ev', list: mine });
        const changed = ev.filter((e) => e.type === 'stolen').map((e) => g.players.get(e.from));
        for (const e of ev) if (e.type === 'stolen') {
          const v = this.sessions.get(e.from);
          if (v) { v.send({ m: 'ev', list: [{ type: 'lost', by: p.name, area: e.area }] }); this.#sendMe(v); }
        }
        if (ev.some((e) => e.type === 'loop' && e.gained)) this.#lands([p, ...changed]);
        this.#sendMe(s); this.#world(s);
        return;
      }
      case 'collect': {
        const r = g.collect(p, String(m.id), now);
        s.send({ m: 'collected', id: String(m.id), ...r });
        this.#sendMe(s); this.#items(s);
        if (r.unique) for (const o of this.sessions.values()) if (o !== s) this.#items(o);
        return;
      }
      case 'profile': g.rename(p, m); this.#sendMe(s); this.#lands([p]); return;
      case 'top': s.send({ m: 'top', score: g.top('score'), area: g.top('area'), dist: g.top('dist') }); return;
    }
  }

  #sendMe(s) {
    const me = this.game.me(s.p), j = JSON.stringify(me);
    if (j !== s.me) { s.me = j; s.send({ m: 'me', me }); }
  }
  #items(s) {
    const items = this.game.itemsNear(s.p, this.now()), j = items.map((i) => i.id).join();
    if (j !== s.items) { s.items = j; s.send({ m: 'items', items }); }
  }
  #world(s) {
    const { fix } = s.p;
    if (!fix) return;
    this.#items(s);
    if (!s.landsAt || dist(s.landsAt, fix) > 3000) {
      s.landsAt = fix;
      const list = [...this.game.players.values()].filter((p) => this.#sees(s, p)).slice(0, 500);
      s.send({ m: 'lands', full: true, list: list.map((p) => this.game.landOf(p)) });
    }
  }
  #sees(s, p) {
    const b = p.box, c = s.landsAt;
    if (!b || !c) return false;
    return dist(c, { x: Math.max(b.x0, Math.min(b.x1, c.x)), y: Math.max(b.y0, Math.min(b.y1, c.y)) }) < LANDS_KM * 1000;
  }
  #lands(players) {
    const out = players.map((p) => [p, this.game.landOf(p)]);
    for (const s of this.sessions.values()) {
      const list = out.filter(([p]) => s.p === p || !p.box || this.#sees(s, p)).map((o) => o[1]);
      if (list.length) s.send({ m: 'lands', list });
    }
  }

  /** Раз в несколько секунд: появились и исчезли потеряшки, кто гуляет рядом. */
  tick() {
    const now = this.now(), here = [];
    for (const { p } of this.sessions.values()) {
      if (!p.fix || !p.visible || now - p.lastT > 120_000) continue;
      here.push({ p, pub: { id: p.id, name: p.name, color: p.color, dist: Math.round(p.dist), ...blur(p) } });
    }
    for (const s of this.sessions.values()) {
      if (!s.p.fix) continue;
      this.#items(s);
      const list = here.filter((h) => h.p !== s.p && dist(h.p.fix, s.p.fix) < NEAR_KM * 1000).map((h) => h.pub), j = JSON.stringify(list);
      if (j !== (s.near ?? '[]')) { s.near = j; s.send({ m: 'near', list }); }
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
