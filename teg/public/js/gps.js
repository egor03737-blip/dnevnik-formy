// Координаты: встроенный GPS приложения (работает и с выключенным экраном), GPS браузера или прогулка понарошку.
const cap = window.capacitorExports?.Capacitor;
export const isNative = !!cap?.isNativePlatform?.();
const Bg = isNative ? capacitorExports.registerPlugin('BackgroundGeolocation') : null;
export const openSettings = () => Bg?.openSettings();

export class Gps {
  constructor(onPos, onError) { this.onPos = onPos; this.onError = onError; }
  async start(walking) {
    await this.stop();
    const run = this.run = {};
    const got = (lat, lng, acc, t, heading) => { if (this.run === run) this.onPos({ lat, lng, acc, t, heading: Number.isFinite(heading) ? heading : null }); };
    if (Bg) {
      const id = await Bg.addWatcher({ requestPermissions: true, stale: false, distanceFilter: 0,
        ...(walking && { backgroundTitle: 'ТЕГ: идёт прогулка', backgroundMessage: 'Город открывается, пока вы идёте. Остановить можно в приложении.' }) },
      (l, e) => { if (e) { if (this.run === run) this.onError(e.code === 'NOT_AUTHORIZED' ? 'denied' : 'lost'); } else got(l.latitude, l.longitude, l.accuracy, l.time, l.bearing); });
      if (this.run === run) this.id = id; else Bg.removeWatcher({ id });
      return;
    }
    if (!navigator.geolocation || !isSecureContext) return this.onError('insecure');
    this.watch = navigator.geolocation.watchPosition((p) => got(p.coords.latitude, p.coords.longitude, p.coords.accuracy, p.timestamp, p.coords.heading),
      (e) => this.run === run && this.onError(e.code === 1 ? 'denied' : 'lost'), { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 });
  }
  async stop() {
    this.run = null;
    if (this.id) { const id = this.id; this.id = null; await Bg.removeWatcher({ id }); }
    if (this.watch != null) { navigator.geolocation.clearWatch(this.watch); this.watch = null; }
  }
}

/** Прогулка понарошку: герой идёт туда, куда нажали на карте. */
export class Pretend {
  constructor(onPos, at) { this.onPos = onPos; this.at = at; this.goals = []; }
  async start() { await this.stop(); this.timer = setInterval(() => this.#step(), 500); this.#step(); }
  async stop() { clearInterval(this.timer); }
  go(lat, lng) { this.goals.push({ lat, lng }); }
  #step() {
    const g = this.goals[0], a = this.at; let heading = null;
    if (g) {
      const kx = 111320 * Math.cos(a.lat * Math.PI / 180), dx = (g.lng - a.lng) * kx, dy = (g.lat - a.lat) * 111320, d = Math.hypot(dx, dy), s = 2.1;
      heading = Math.atan2(dx, dy) * 180 / Math.PI;
      if (d <= s) { this.at = g; this.goals.shift(); } else this.at = { lat: a.lat + dy / d * s / 111320, lng: a.lng + dx / d * s / kx };
    }
    this.onPos({ ...this.at, acc: 5, t: Date.now(), heading });
  }
}
