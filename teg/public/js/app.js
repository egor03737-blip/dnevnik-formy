import { ITEMS, ITEM, RARITY, SLOTS, RANKS, COLORS, PAINT, rankOf } from '../shared/items.js';
import { RULES } from '../shared/game.js';
import { item, hero, face, icon } from './art.js';
import { Net, store, serverUrl, cleanServer } from './net.js';
import { Gps, Pretend, isNative, openSettings } from './gps.js';
import { World } from './map.js';
import { Pad, STENCILS, drawTag } from './tag.js';
import { loadBars, barState, barSvg, today, groupOf, stars, KIND, GROUPS, GUIDE, DAY_NAMES } from './bars.js';
import { dayText } from '../shared/hours.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v, n = 1) => v.toLocaleString('ru-RU', { maximumFractionDigits: n, minimumFractionDigits: n });
const whole = (v) => v.toLocaleString('ru-RU');
const km = (m) => (m < 1000 ? `${Math.round(m)} м` : `${num(m / 1000, m < 100_000 ? 1 : 0)} км`);
const land = (a) => (a < 10_000 ? `${whole(Math.round(a))} м²` : `${num(a / 10_000)} га`);
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const spent = (ms) => { const m = Math.floor(ms / 60_000), h = Math.floor(m / 60); return m < 1 ? 'меньше минуты' : `${h ? h + ' ч ' : ''}${m % 60} мин`; };
const regions = new Intl.DisplayNames(['ru'], { type: 'region' });
const country = (c) => { try { return regions.of(c); } catch { return c; } };
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* не страшно */ } };

const url = serverUrl(), pretend = !url && store.get('pretend', false);
const S = { me: null, items: [], pos: null, walk: null, target: null, near: new Set(), status: '', gps: 'wait' };
let world, net, gps, lock;

// ——— сообщения
function toast(text, kind = '') {
  const t = document.createElement('div'); t.className = 'toast ' + kind; t.textContent = text; $('toasts').append(t);
  while ($('toasts').children.length > 3) $('toasts').firstChild.remove();
  setTimeout(() => t.remove(), 4200);
}
const queue = [];
function card(html) { queue.push(html); if (!$('found').open) nextCard(); }
function nextCard() {
  const h = queue.shift(); if (!h) return;
  $('found').innerHTML = h + '<button class="btn" data-ok>Дальше</button>'; $('found').showModal();
}
$('found').addEventListener('click', (e) => { if (e.target === $('found') || e.target.closest('[data-ok]')) $('found').close(); });
$('found').addEventListener('close', () => setTimeout(nextCard, 150));

function sheet(title, html, cls = '') {
  $('sheet').className = cls;
  $('sheet').innerHTML = `<header><h2>${title}</h2><button class="x" data-x aria-label="Закрыть">${icon.close}</button></header>${html}`;
  if (!$('sheet').open) $('sheet').showModal(); $('sheet').scrollTop = 0;
}
$('sheet').addEventListener('click', (e) => { if (e.target === $('sheet') || e.target.closest('[data-x]')) $('sheet').close(); });
$('sheet').addEventListener('close', () => { S.sheet = null; });

// ——— верхняя и нижняя части экрана
function drawMe() {
  const { me } = S, rank = rankOf(me.dist);
  $('hud').hidden = false; $('intro').hidden = true;
  $('meName').textContent = me.name; $('meSub').textContent = `${RANKS[rank].name}, ${whole(me.score)} очк.`; $('aNum').textContent = land(me.area);
  world.ground.setMe(me.id, me.color);
  const look = JSON.stringify([me.color, rank, me.wear]);
  if (S.look !== look) { S.look = look; $('face').innerHTML = face(me.color, me.wear); world.hero(me.color, rank, me.wear); }
}
function drawState() {
  const t = S.status === 'replaced' ? 'Игра открыта на другом устройстве' : S.gps === 'denied' ? 'Нет доступа к GPS' : S.gps === 'insecure' ? 'GPS не работает без https'
    : S.gps === 'wait' ? 'Ищем GPS…' : S.gps === 'weak' ? 'Слабый сигнал GPS' : S.status === 'offline' ? (S.walk ? 'Нет связи. Прогулка записывается, город откроется позже' : 'Нет связи с сервером') : pretend && !store.get('tapped') ? 'Нажми на карту, и герой пойдёт туда' : '';
  $('state').hidden = !t; $('state').textContent = t;
}
function drawWalk() {
  $('walk').classList.toggle('on', !!S.walk); $('walkI').innerHTML = S.walk ? icon.stop : icon.play; $('walkT').textContent = S.walk ? 'Стоп' : 'Гулять';
  $('stats').hidden = !S.walk; if (!S.walk || !S.me) return;
  $('sKm').textContent = km(Math.max(0, S.me.dist - S.walk.dist)); $('sArea').textContent = land(Math.max(0, S.me.seen - S.walk.seen)); $('sTime').textContent = spent(Date.now() - S.walk.at).replace('меньше минуты', '0 мин');
}
function drawNear() {
  const near = new Set(S.pos ? S.items.filter((i) => metres(i, S.pos) <= RULES.reach).map((i) => i.id) : []);
  for (const id of near) if (!S.near.has(id)) { buzz(60); break; }
  S.near = near; world.markNear(near); drawTip();
}
function drawTip() {
  const t = S.target && S.items.find((i) => i.id === S.target);
  if (!t) { S.target = null; $('tip').hidden = true; return; }
  const m = Math.max(1, Math.round((t.until - net.now()) / 60_000)), it = ITEM[t.kind];
  $('tip').innerHTML = `${item(t.kind)}<div><b>${it.name}, ${RARITY[it.rarity].name.toLowerCase()}</b>${S.pos ? `Отсюда ${Math.round(metres(t, S.pos))} м, подойди поближе. ` : ''}Исчезнет через ${m} мин.</div>`;
  $('tip').hidden = false;
}

// ——— что пришло от игры
function onMessage(m) {
  const g = world.ground;
  switch (m.m) {
    case 'need-join': if (m.badKey && S.tryKey) { S.tryKey = false; net.key = null; intro('Такого кода нет. Проверь, нет ли опечатки.'); } else { net.key = null; intro(); } break;
    case 'join-error': intro('Слишком много новых игроков с этого адреса. Попробуй через час.'); break;
    case 'welcome': S.tryKey = false; S.me = m.me; g.setTags([], [...g.tags.keys()]); world.eye = null; drawMe(); drawWalk(); if (!gps) startGps(); break;
    case 'at': world.jump(m.lat, m.lng); break;
    case 'me': S.me = m.me; drawMe(); drawWalk(); if (S.sheet === 'pass') passport(true); if (S.sheet === 'bag') bag(true); break;
    case 'eye': g.setEye(m.x, m.y); if (!world.eye) { const c = world.map.getCenter(); world.eye = { lat: c.lat, lng: c.lng }; } break;
    case 'who': g.setWho(m.list); break;
    case 'land': if (m.who.length) g.setWho(m.who); g.setLand(m.list); break;
    case 'open': g.setOpen(m.list); break;
    case 'tags': if (m.who.length) g.setWho(m.who); g.setTags(m.list, m.gone); break;
    case 'items': S.items = m.items; world.setItems(m.items); drawNear(); break;
    case 'near': world.setOthers(m.list); break;
    case 'collected': collected(m); break;
    case 'painted': painted(m); break;
    case 'top': S.top = m; if (S.sheet === 'top') players(); break;
    case 'ev': m.list.forEach(event); break;
  }
}
const NOT_HERE = { nogps: 'Ждём точное место от GPS', fast: 'Сбавь шаг: играть можно только пешком' };
function collected(m) {
  if (!m.ok) return toast({ ...NOT_HERE, far: 'Подойди ближе, чтобы вещь подсветилась', gone: 'Уже исчезла. Появится другая', mine: 'Эта уже у тебя' }[m.why] ?? 'Не получилось', 'good');
  buzz([40, 40, 90]); if (S.walk) { S.walk.found++; store.set('walk', S.walk); }
  const f = m.item, it = ITEM[f.kind];
  card(`${item(f.kind)}<h2>${it.name}</h2><div class="pts r-${it.rarity}">${RARITY[it.rarity].name}, +${f.points}</div><p>${it.text}${f.put ? ' Уже на тебе.' : f.first ? ' Новая вещь, примерь в «Луте».' : ''}</p>`);
}
function painted(m) {
  if (m.ok) { buzz([30, 30, 30, 30, 80]); world.setFollow(true); return toast('Готово. Его увидит каждый, кто сюда дойдёт', 'good'); }
  toast({ ...NOT_HERE, busy: 'Тут уже есть граффити. Отойди на пару шагов', limit: 'На сегодня хватит: краска кончилась', empty: 'Сначала нарисуй что-нибудь' }[m.why] ?? 'Не получилось', 'bad');
}
function event(e) {
  if (e.type === 'guest') toast(`Ты на территории: ${e.name}. Находки тут всё равно твои`, 'good');
  else if (e.type === 'visit') toast(`${e.name ?? 'Кто-то'} гуляет по твоей территории`, 'good');
  else if (e.type === 'share') toast(`${e.name ?? 'Гость'} на твоей территории, находка: ${ITEM[e.kind].name.toLowerCase()}. Тебе +${e.points}`, 'good');
  else if (e.type === 'away') card(`<h2>Пока тебя не было</h2><p>${e.visits ? `По твоей территории гуляли: ${plural(e.visits, 'раз', 'раза', 'раз')}.` : ''}${e.points ? ` За находки гостей тебе +${e.points}.` : ''}</p>`);
  else if (e.type === 'fast') toast('Слишком быстро. Из машины город не открывается', 'bad');
  else if (e.type === 'country') card(`<div class="big-stamp">${stamp(e.code, null, -8)}</div><h2>${esc(country(e.code))}</h2><p>Новая страна в твоём паспорте.</p>`);
  else if (e.type === 'rank') card(`${hero(S.me.color, e.rank, S.me.wear, 'it')}<h2>${RANKS[e.rank].name}</h2><p>Новый уровень за ${plural(RANKS[e.rank].km, 'километр', 'километра', 'километров')}. Кольцо под героем сменило цвет, его видят все.</p>`);
}

// ——— граффити
function paintPad() {
  let color = 0; S.sheet = 'pad'; const mine = store.get('tag');
  sheet('Граффити', `<canvas id="pad" aria-label="Поле для рисования"></canvas>
    <div class="paints">${PAINT.map((c, i) => `<button data-p="${i}" style="--c:${c}" aria-label="Краска ${i + 1}" aria-pressed="${!i}"></button>`).join('')}</div>
    <div class="tools"><button data-w="10" aria-label="Тонко" aria-pressed="false"><i style="--s:7px"></i></button><button data-w="20" aria-label="Средне" aria-pressed="true"><i style="--s:14px"></i></button><button data-w="34" aria-label="Толсто" aria-pressed="false"><i style="--s:22px"></i></button><button id="pUndo" aria-label="Отменить линию">${icon.undo}</button><button id="pClear">Стереть</button></div>
    <div class="stencils">${mine ? '<button data-s="mine"><canvas width="112" height="112"></canvas>Мой тег</button>' : ''}${Object.entries(STENCILS).map(([k, [n]]) => `<button data-s="${k}"><canvas width="112" height="112"></canvas>${n}</button>`).join('')}</div>
    <button class="btn" id="pPut" disabled>Оставить здесь</button><p class="note">Граффити ляжет на асфальт у ног героя и останется там. Его увидит каждый, кто дойдёт до этого места.</p>`, 'pad');
  const box = $('sheet'), pad = new Pad($('pad')), get = (k) => (k === 'mine' ? mine : STENCILS[k][1](color));
  const previews = () => { for (const b of box.querySelectorAll('[data-s]')) { const x = b.firstChild.getContext('2d'); x.clearRect(0, 0, 112, 112); drawTag(x, 112, get(b.dataset.s)); } }; previews();
  const press = (b) => { for (const o of b.parentNode.children) if (o.ariaPressed) o.setAttribute('aria-pressed', o === b); };
  pad.onChange = (n) => { $('pPut').disabled = !n; };
  box.querySelector('.paints').onclick = (e) => { const b = e.target.closest('[data-p]'); if (b) { press(b); color = pad.color = +b.dataset.p; previews(); } };
  box.querySelector('.tools').onclick = (e) => { const b = e.target.closest('[data-w]'); if (b) { press(b); pad.width = +b.dataset.w; } };
  $('pUndo').onclick = () => pad.undo(); $('pClear').onclick = () => pad.set([]);
  box.querySelector('.stencils').onclick = (e) => { const b = e.target.closest('[data-s]'); if (b) { pad.set(get(b.dataset.s)); $('pad').scrollIntoView({ block: 'center' }); } };
  $('pPut').onclick = () => {
    store.set('tag', pad.lines); net.flush(); box.close();
    if (!net.send({ m: 'paint', rot: Math.round(world.map.getBearing()), s: pad.lines })) toast('Нет связи с сервером. Рисунок сохранён в «Мой тег»', 'bad');
  };
}
function tagCard(t) {
  const own = t.by === S.me.id, w = world.ground.who.get(t.by); S.sheet = 'tag';
  sheet(own ? 'Твоё граффити' : esc(w?.name ?? 'Граффити'), `<canvas id="tView" width="640" height="640" aria-label="Граффити"></canvas><p class="note">Оставлено ${new Date(t.t).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' })}</p>
    ${own ? '<button class="btn alt" id="tDel">Стереть</button>' : '<button class="btn alt" id="tRep">Пожаловаться и скрыть</button><button class="btn alt" id="tMute">Скрыть все рисунки этого игрока</button>'}`);
  drawTag($('tView').getContext('2d'), 640, t.s);
  const go = (id, msg, text) => { if ($(id)) $(id).onclick = () => { $('sheet').close(); toast(net.send(msg) ? text : 'Нет связи с сервером'); }; };
  go('tDel', { m: 'erase', id: t.id }, 'Стёрто'); go('tRep', { m: 'report', id: t.id }, 'Скрыто. Если пожалуются ещё двое, его не увидит никто'); go('tMute', { m: 'mute', id: t.by }, 'Рисунки этого игрока скрыты. Вернуть можно в паспорте');
}

// ——— бары, рестораны, фастфуд
let bars = [], barDates = {}, barsKey = '', barTop = null, onlyOpen = true, group = 'bars';
const day = (s) => new Date(s).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(/\s*г\.$/, '');
const eye = () => { const c = world.map.getCenter(); return S.pos ?? { lat: c.lat, lng: c.lng }; };
const hidden = () => store.get('hidePlaces', []);
function drawBars() { // раз в минуту: кто-то открылся, кто-то закрылся
  if (!bars.length) return;
  for (const b of bars) b.now = barState(b);
  const hide = hidden(), key = hide.join() + barTop + bars.map((b) => b.now.short).join();
  if (key !== barsKey) { barsKey = key; world.setBars(bars.filter((b) => !hide.includes(groupOf(b.kind))).map((b) => ({ ...b, s: b.now.s, top: b.id === barTop, label: [b.name, [b.rating && stars(b.rating), b.now.short].filter(Boolean).join(' · ')].filter(Boolean).join('\n') }))); }
  barButton();
}
/** Кнопка нужна только в Белграде: рядом с игроком или там, куда он листает карту. */
function barButton() { const c = world.map.getCenter(), near = (p) => p && bars.some((b) => metres(b, p) < 5000); $('bBars').hidden = !near(S.pos) && !near({ lat: c.lat, lng: c.lng }); }
function barList() {
  S.sheet = 'bars'; drawBars();
  const at = eye(), off = hidden().includes(group), list = bars.filter((b) => groupOf(b.kind) === group && (!onlyOpen || b.now.s === 'open')).map((b) => ({ b, m: metres(b, at) })).sort((x, y) => x.m - y.m).slice(0, 60);
  sheet('Бары и еда', `<div class="tabs">${Object.entries(GROUPS).map(([k, [n]]) => `<button data-g="${k}" aria-pressed="${k === group}">${n}</button>`).join('')}</div>
    <button class="toggle" role="switch" id="bOpen" aria-checked="${onlyOpen}"><span>Только открытые сейчас</span><u></u></button>
    ${today().holiday ? '<p class="note">Сегодня в Сербии праздник, часы могут отличаться.</p>' : ''}
    <div id="bRows">${list.length ? list.map(({ b, m }) => `<button class="barrow" data-b="${b.id}">${barSvg(b.kind, b.now.s)}<span><b>${esc(b.name)}</b>${b.rating || b.guide ? `<small>${[b.rating && `★ ${stars(b.rating)} (${whole(b.votes)})`, b.guide && GUIDE[b.guide]].filter(Boolean).join(', ')}</small>` : ''}<small class="s-${b.now.s}">${esc(b.now.text)}</small></span><i>${km(m)}</i></button>`).join('') : '<p>По нашим данным, сейчас всё закрыто.</p>'}</div>
    <button class="toggle" role="switch" id="bShow" aria-checked="${!off}"><span>${GROUPS[group][0]} на карте</span><u></u></button>
    <p class="note">Сначала ближайшие, расстояние по прямой${S.pos ? '' : ' от центра карты'}. ${group === 'bars' ? `Данные OpenStreetMap на ${day(barDates.bars)}.` : `Здесь только места с высокой оценкой: ${group === 'rest' ? 'от 4,7 в Google или отмеченные гидом Мишлен 2026' : 'от 4,6 в Google'}, не меньше 300 отзывов. Оценки по данным Wanderlog на ${day(barDates.food)}.`}</p>`);
  $('sheet').querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-g]'); if (b) { group = b.dataset.g; barList(); } };
  $('bOpen').onclick = () => { onlyOpen = !onlyOpen; barList(); };
  $('bRows').onclick = (e) => { const b = e.target.closest('[data-b]'); if (b) barCard(b.dataset.b, true); };
  $('bShow').onclick = () => { store.set('hidePlaces', off ? hidden().filter((g) => g !== group) : [...hidden(), group]); const y = $('sheet').scrollTop; barList(); $('sheet').scrollTop = y; };
}
function barCard(id, fromList) {
  const b = bars.find((x) => x.id === id); if (!b) return; S.sheet = 'bar'; b.now = barState(b);
  const { dow, holiday } = today(), ll = `${b.lat},${b.lng}`, maps = 'https://www.google.com/maps/', q = encodeURIComponent(`${b.name}, Beograd`), gid = b.rating ? b.id.slice(1) : '', food = b.kind === 'rest' || b.kind === 'fast';
  const link = (href, text, alt = ' alt') => `<a class="btn${alt}" href="${esc(href)}" target="_blank" rel="noopener">${text}</a>`;
  sheet(esc(b.name), `<div class="barhead">${barSvg(b.kind, b.now.s)}<div><b class="s-${b.now.s}">${esc(b.now.text)}</b><small>${[KIND[b.kind], b.about, b.addr && esc(b.addr), S.pos && `${km(metres(b, S.pos))} от тебя`].filter(Boolean).join(', ')}</small></div></div>
    ${b.rating || b.guide ? `<div class="rate">${b.rating ? `<div><b>★ ${stars(b.rating)}</b><small>${plural(b.votes, 'отзыв', 'отзыва', 'отзывов').replace(/^\d+/, whole(b.votes))} в Google</small></div>` : ''}${b.guide ? `<div><b>2026</b><small>${GUIDE[b.guide]}</small></div>` : ''}</div>` : ''}
    ${b.plan ? `<dl class="week">${b.plan.week.map((l, i) => `<dt class="${i === dow ? 'now' : ''}">${DAY_NAMES[i]}</dt><dd class="${i === dow ? 'now' : ''}">${dayText(l)}</dd>`).join('')}</dl>` : ''}
    ${b.plan?.ph === 'off' ? '<p class="note">В праздники закрыто.</p>' : holiday && b.plan ? '<p class="note">Сегодня в Сербии праздник, часы могут отличаться.</p>' : ''}
    ${link(`${maps}dir/?api=1&destination=${ll}${gid && `&destination_place_id=${gid}`}&travelmode=walking`, 'Как дойти', '')}${fromList ? '<button class="btn alt" id="bGo">Показать на карте</button>' : ''}${link(`${maps}search/?api=1&query=${q}${gid && `&query_place_id=${gid}`}`, food ? 'Отзывы и часы в Google' : b.plan ? 'Проверить часы в Google' : 'Поискать часы в Google')}${b.web ? link(b.web, /instagram\.com/.test(b.web) ? 'Инстаграм' : 'Сайт') : ''}
    <p class="note">${gid ? `${b.osmHours ? 'Оценка' : 'Оценка и часы'}: Google, по данным Wanderlog на ${day(b.checked ?? barDates.food)}.${b.osmHours ? ' Часы: OpenStreetMap.' : ''}` : `Данные OpenStreetMap${b.checked && !isNaN(new Date(b.checked)) ? `, место проверяли ${day(b.checked)}` : ''}.`} Часы могли измениться.</p>`);
  if ($('bGo')) $('bGo').onclick = () => { $('sheet').close(); store.set('hidePlaces', hidden().filter((g) => g !== groupOf(b.kind))); barTop = b.id; drawBars(); world.show(b); };
}

// ——— экраны
function bag(keep) {
  const { bag: b, wear, color, dist } = S.me, n = ITEMS.filter((i) => b[i.id]).length, y = $('sheet').scrollTop; S.sheet = 'bag';
  sheet('Лут', `<div class="look">${hero(color, rankOf(dist), wear)}<div><div class="big">${n} из ${ITEMS.length}</div><small>Нажми на вещь, чтобы надеть или снять. Другие игроки видят, в чём ты.</small></div></div>
    <div class="grid">${ITEMS.map((i) => `<button class="cell ${b[i.id] ? 'r-' + i.rarity : 'no'}" data-i="${i.id}" ${b[i.id] ? `aria-pressed="${wear[i.slot] === i.id}"` : ''}>${item(i.id)}${b[i.id] ? `${b[i.id] > 1 ? `<i>${b[i.id]}</i>` : ''}${i.name}<small>${wear[i.slot] === i.id ? 'надето' : SLOTS[i.slot]}</small>` : `${RARITY[i.rarity].name}<small>не найдено</small>`}</button>`).join('')}</div>
    <p class="note">Вещи появляются на открытых улицах и минут через двадцать исчезают. У каждого игрока они свои.</p>`);
  if (keep) $('sheet').scrollTop = y;
  $('sheet').querySelector('.grid').onclick = (e) => { const c = e.target.closest('[data-i]'); if (c && b[c.dataset.i]) net.send({ m: 'wear', id: c.dataset.i }); };
}
const flag = (c) => String.fromCodePoint(...[...c].map((l) => 127397 + l.charCodeAt(0)));
const INKS = ['#c8ff2e', '#ff5fa2', '#5fb4ff', '#ffb02e', '#b98cff'];
const stamp = (c, d, r) => `<div class="stamp" style="--r:${r}deg"><b>${flag(c)}</b>${esc(country(c))}${d == null ? '' : `<br>${km(d)}`}</div>`;
function passport(keep) {
  const { me } = S, r = rankOf(me.dist), next = RANKS[r + 1], from = RANKS[r].km * 1000, y = $('sheet').scrollTop; S.sheet = 'pass';
  if (keep && document.activeElement?.tagName === 'INPUT') return;
  const list = Object.entries(me.countries).sort((a, b) => b[1] - a[1]);
  sheet(esc(me.name), `<div class="look">${hero(me.color, r, me.wear)}<div><div class="big">${km(me.dist)}</div><small>${RANKS[r].name}${next ? `. ${next.name} через ${km(next.km * 1000 - me.dist)}` : ', высший уровень'}</small>
      ${next ? `<div class="bar"><i style="width:${Math.max(3, (me.dist - from) / (next.km * 1000 - from) * 100)}%"></i></div>` : ''}</div></div>
    <div class="nums"><div><b>${land(me.area)}</b><small>мой район</small></div><div><b>${land(me.seen)}</b><small>открыто всего</small></div><div><b>${whole(me.score)}</b><small>очков</small></div></div>
    <h3>${list.length ? `Страны: ${list.length}` : 'Страны'}</h3>
    <div class="stamps">${list.map(([c, d], i) => `<div style="color:${INKS[i % 5]}">${stamp(c, d, (i * 37 % 19) - 9)}</div>`).join('')}<div class="stamp empty" style="--r:4deg">${list.length ? 'следующая страна' : 'пройдись, и здесь появится первая'}</div></div>
    <h3>Настройки</h3><label for="pName" style="margin-top:0">Имя</label><input id="pName" type="text" maxlength="18" value="${esc(me.name)}" autocomplete="off">
    <label>Цвет худи и границ района</label>${colors(me.color)}
    ${me.muted ? `<button class="btn alt" id="pUn" style="margin-top:16px">Показать скрытых игроков: ${me.muted}</button>` : ''}
    ${url ? `<button class="toggle" role="switch" id="pVis" aria-checked="${me.visible}"><span>Показывать меня на карте<small>Другие видят только квартал, около 250 м</small></span><u></u></button>
      <h3>Перенос на другой телефон</h3><p class="note">Этот код открывает твоего героя. Не показывай его другим.</p><button class="btn alt" id="pKey">Показать код</button>`
    : `<button class="toggle" role="switch" id="pPre" aria-checked="${pretend}"><span>Гулять понарошку<small>Герой идёт туда, куда нажали на карте. Прогресс отдельный</small></span><u></u></button>`}`);
  if (keep) $('sheet').scrollTop = y;
  const box = $('sheet');
  $('pName').onchange = (e) => net.send({ m: 'profile', name: e.target.value });
  pick(box, (c) => net.send({ m: 'profile', color: c }));
  if ($('pUn')) $('pUn').onclick = () => net.send({ m: 'unmute' });
  if (url) { $('pVis').onclick = () => net.send({ m: 'profile', visible: !S.me.visible });
    $('pKey').onclick = (e) => { const c = document.createElement('code'); c.textContent = net.key.replace(/(.{4})(?=.)/g, '$1-'); e.target.replaceWith(c); }; }
  else $('pPre').onclick = () => { store.set('pretend', !pretend); store.set('walk', null); net.save?.(); location.reload(); };
}
const colors = (cur) => `<div class="colors">${COLORS.map((c, i) => `<button type="button" data-c="${c}" style="--c:${c}" aria-label="Цвет ${i + 1}" aria-pressed="${c === cur}"></button>`).join('')}</div>`;
const pick = (el, f) => { el.querySelector('.colors').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; for (const o of b.parentNode.children) o.setAttribute('aria-pressed', o === b); f(b.dataset.c); }; };

let tab = 'area';
function players(err) {
  S.sheet = 'top'; const own = store.get('server');
  if (!url) {
    sheet('Игроки', `<p>Сейчас ты играешь один. Чтобы видеть чужие районы и граффити, подключись к общему серверу: все игроки вводят один и тот же адрес.</p>
      <label for="srv">Адрес сервера</label><input id="srv" type="text" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="igra.example.ru"><p class="err" id="srvE" role="alert">${err ?? ''}</p><button class="btn" id="srvGo">Подключиться</button>
      <p class="note">В общем мире у тебя будет новый герой. Одиночный сохранится.</p>`);
    $('srvGo').onclick = connect; return;
  }
  const f = { score: (p) => whole(p.score), area: (p) => land(p.area), dist: (p) => km(p.dist) }, list = S.top?.[tab];
  sheet('Топ', `<div class="tabs">${[['area', 'Район'], ['score', 'Очки'], ['dist', 'Километры']].map(([k, n]) => `<button data-t="${k}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>
    ${!list ? '<p>Загружаем…</p>' : list.length ? `<ol>${list.map((p, i) => `<li class="${p.id === S.me.id ? 'me' : ''}"><b>${i + 1}</b><i style="background:${p.color}"></i><span>${esc(p.name)}</span><span>${f[tab](p)}</span></li>`).join('')}</ol>` : '<p>Пока никого. Будь первым.</p>'}
    ${own ? `<button class="link" id="srvOut">Отключиться от ${esc(new URL(url).host)}</button>` : ''}`);
  $('sheet').querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; players(); } };
  if (own) $('srvOut').onclick = () => { store.set('server', null); store.set('walk', null); location.reload(); };
}
async function connect() {
  const u = cleanServer($('srv').value), e = $('srvE'); if (!u) { e.textContent = 'Введи адрес, например igra.example.ru'; return; }
  e.textContent = 'Проверяем…';
  const ok = await new Promise((r) => { let w; try { w = new WebSocket(u.replace(/^http/, 'ws') + '/ws'); } catch { return r(false); } const t = setTimeout(() => { w.close(); r(false); }, 8000); w.onopen = () => { clearTimeout(t); w.close(); r(true); }; w.onerror = () => { clearTimeout(t); r(false); }; });
  if (!ok) { if ($('srvE')) $('srvE').textContent = 'Сервер не отвечает. Проверь адрес и интернет.'; return; }
  net.save?.(); store.set('pretend', null); store.set('walk', null); store.set('server', u); location.reload();
}

function intro(err = '') {
  let color = COLORS[0]; const el = $('intro'), start = { head: 'beanie', feet: 'keds' }; el.hidden = false; $('hud').hidden = true;
  el.innerHTML = `<div class="art"><h1>ТЕГ</h1><canvas width="360" height="360"></canvas>${item('boombox', 'a')}<div id="iMan">${hero(color, 1, start)}</div></div>
    <form><p>Город серый, пока ты по нему не прошёл. Ходи пешком: улицы оживают, становятся твоим районом, и на них появляются вещи. На асфальте можно оставить граффити.</p>
    <label for="iName">Как тебя зовут?</label><input id="iName" type="text" maxlength="18" placeholder="Имя или кличка" autocomplete="off"><label>Цвет худи и границ района</label>${colors(color)}
    <p class="err" role="alert">${err}</p><button class="btn">Поехали</button><p class="note">Игре нужен GPS, чтобы знать, где ты. На ходу смотри на дорогу, а не в экран.</p>
    ${url ? '<button type="button" class="link" id="iKey">У меня уже есть герой</button>' : pretend ? '' : '<button type="button" class="link" id="iPre">Попробовать понарошку, не выходя из дома</button>'}</form>`;
  drawTag(el.querySelector('canvas').getContext('2d'), 360, STENCILS.crown[1](0));
  pick(el, (c) => { color = c; $('iMan').innerHTML = hero(c, 1, start); });
  el.querySelector('form').onsubmit = (e) => { e.preventDefault(); const name = $('iName').value.trim(), er = el.querySelector('.err'); if (!name) { er.textContent = 'Напиши имя, его увидят на карте.'; $('iName').focus(); return; }
    if (!net.send({ m: 'join', name, color })) er.textContent = 'Нет связи с сервером. Попробуй ещё раз через минуту.'; };
  if ($('iPre')) $('iPre').onclick = () => { store.set('pretend', true); location.reload(); };
  if ($('iKey')) $('iKey').onclick = () => { sheet('Твой герой', '<label for="kIn">Код с другого телефона</label><input id="kIn" type="text" autocomplete="off" autocapitalize="off" placeholder="0000-0000-0000-0000-0000-0000"><button class="btn" id="kGo" style="margin-top:14px">Открыть</button><p class="note">Код лежит в паспорте героя, внизу.</p>');
    $('kGo').onclick = () => { const k = $('kIn').value.replace(/[^0-9a-f]/gi, '').toLowerCase(); $('sheet').close(); S.tryKey = true; net.key = k; net.send({ m: 'hello', key: k || '-' }); }; };
}

// ——— GPS и прогулка
function onPos(p) {
  const weak = p.acc > RULES.maxAcc; S.gps = weak ? 'weak' : 'ok';
  if (weak && S.pos) return drawState();
  const first = !S.pos; S.pos = p; world.moveHero(p); if (!weak) net.track(p, !!S.walk);
  if (first) net.flush();
  if (pretend) store.set('last', { lat: p.lat, lng: p.lng });
  drawState(); drawNear();
}
function onGpsError(e) {
  S.gps = e === 'lost' ? 'wait' : e; drawState();
  if (e === 'denied') card(`<h2>Игре нужен GPS</h2><p>${isNative ? 'Разреши доступ к местоположению в настройках телефона: Приложения, ТЕГ, Разрешения.' : 'Разреши сайту доступ к местоположению: значок слева от адреса, Разрешения. Потом обнови страницу.'}</p>${isNative ? '<button class="btn alt" id="gSet">Открыть настройки</button>' : ''}`);
  $('gSet')?.addEventListener('click', openSettings);
}
function startGps() {
  gps ??= pretend ? new Pretend(onPos, store.get('last', { lat: 55.7637, lng: 37.5925 })) : new Gps(onPos, onGpsError);
  drawState(); gps.start(!!S.walk).catch(() => onGpsError('lost'));
  wake();
}
async function wake() { try { if (S.walk && !document.hidden) lock = await navigator.wakeLock?.request('screen'); else { await lock?.release(); lock = null; } } catch { /* экран просто погаснет */ } }
document.addEventListener('visibilitychange', wake);
function toggleWalk() {
  if (S.walk) {
    const w = S.walk; net.flush(); S.walk = null; store.set('walk', null);
    card(`${hero(S.me.color, rankOf(S.me.dist), S.me.wear, 'it')}<h2>Прогулка окончена</h2><div class="pts">${km(Math.max(0, S.me.dist - w.dist))}</div><p>В пути ${spent(Date.now() - w.at)}. Открыто ${land(Math.max(0, S.me.seen - w.seen))}, находок ${w.found}.</p>`);
  } else {
    S.walk = { at: Date.now(), dist: S.me.dist, seen: S.me.seen, found: 0 }; store.set('walk', S.walk);
    if (!pretend) toast(isNative ? 'Телефон можно убрать в карман: город откроется и с погашенным экраном' : 'Не гаси экран: в браузере GPS работает только с открытой страницей', 'good');
  }
  world.setFollow(true); drawWalk(); startGps();
}

// ——— запуск
$('bBag').firstElementChild.innerHTML = icon.bag; $('bTop').firstElementChild.innerHTML = icon.people; $('center').innerHTML = icon.target; $('spray').innerHTML = icon.spray; $('bBars').innerHTML = icon.dine;
$('me').onclick = () => passport(); $('bBag').onclick = () => bag(); $('bTop').onclick = () => { S.top = null; players(); net.send({ m: 'top' }); };
$('walk').onclick = toggleWalk; $('center').onclick = () => world.setFollow(true); $('spray').onclick = paintPad; $('bBars').onclick = barList;
S.walk = store.get('walk'); if (S.walk && Date.now() - S.walk.at > 12 * 3600_000) S.walk = null;
let mapWarned = false;
world = new World('map', {
  onBar: (id) => barCard(id),
  onItem: (i) => { if (S.near.has(i.id)) { S.target = null; net.flush(); if (!net.send({ m: 'collect', id: i.id })) toast('Нет связи с сервером', 'bad'); } else S.target = i.id; drawTip(); },
  onTap: (p) => {
    S.target = null; drawTip(); const t = world.ground.tagAt(p.lat, p.lng); if (t) return tagCard(t);
    if (pretend && gps) { gps.go(p.lat, p.lng); store.set('tapped', true); drawState(); }
  },
  onFollow: (v) => { $('center').hidden = v; }, onLook: (c) => net.send({ m: 'look', ...c }),
});
world.onMapError = () => { if (!mapWarned) { mapWarned = true; toast('Карта не загружается. Проверь интернет', 'bad'); setTimeout(() => { mapWarned = false; }, 60_000); } };
net = new Net({ url, world: pretend ? 'pretend' : 'solo', onMessage, onStatus: (s) => { S.status = s; drawState(); if (s === 'offline' && !S.me && !net.key && $('intro').hidden) intro('Сервер пока не отвечает, пробуем ещё раз…'); } });
net.start();
loadBars().then((r) => { bars = r.list; barDates = r.dates; drawBars(); world.map.on('moveend', barButton); setInterval(drawBars, 60_000); }).catch(() => { /* без баров игра работает */ });
document.addEventListener('visibilitychange', () => { if (!document.hidden) drawBars(); });
setInterval(() => { if (S.walk) drawWalk(); if (S.target) drawTip(); }, 5000);
if (!isNative && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (location.hostname === 'localhost' && !isNative) window.game = { S, world, net };
