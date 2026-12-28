import { ITEMS, ITEM, RARITY, RANKS, COLORS, rankOf } from '../shared/items.js';
import { item, traveler, icon } from './art.js';
import { Net, store, serverUrl, cleanServer } from './net.js';
import { Gps, Pretend, isNative, openSettings } from './gps.js';
import { World } from './map.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const num = (v, n = 1) => v.toLocaleString('ru-RU', { maximumFractionDigits: n, minimumFractionDigits: n });
const km = (m) => (m < 1000 ? `${Math.round(m)} м` : `${num(m / 1000, m < 100_000 ? 1 : 0)} км`);
const land = (a) => (a < 10_000 ? `${Math.round(a).toLocaleString('ru-RU')} м²` : `${num(a / 10_000)} га`);
const plural = (n, a, b, c) => `${n} ${n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c}`;
const clock = (s) => { const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return `${h}:${String(m).padStart(2, '0')}`; };
const spent = (ms) => { const m = Math.floor(ms / 60_000), h = Math.floor(m / 60); return m < 1 ? 'меньше минуты' : `${h ? h + ' ч ' : ''}${m % 60} мин`; };
const regions = new Intl.DisplayNames(['ru'], { type: 'region' });
const country = (c) => { try { return regions.of(c); } catch { return c; } };
const metres = (a, b) => Math.hypot((a.lat - b.lat) * 111320, (a.lng - b.lng) * 111320 * Math.cos(a.lat * Math.PI / 180));
const buzz = (p) => { try { navigator.vibrate?.(p); } catch { /* не страшно */ } };

const pretend = !serverUrl() && store.get('pretend', false);
const url = serverUrl();
const S = { me: null, items: [], lands: new Map(), trail: [], pos: null, walk: null, target: null, near: new Set(), status: '', gps: 'wait' };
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
  $('meName').textContent = me.name; $('meSub').textContent = `${RANKS[rank].name}, ${me.score.toLocaleString('ru-RU')} очк.`;
  const look = me.color + rank;
  if (S.look !== look) { S.look = look; $('face').innerHTML = traveler(me.color, rank); world.hero(me.color, rank); drawTrail(); }
}
function drawState() {
  const t = S.status === 'replaced' ? 'Игра открыта на другом устройстве' : S.gps === 'denied' ? 'Нет доступа к GPS' : S.gps === 'insecure' ? 'GPS не работает без https'
    : S.gps === 'wait' ? 'Ищем GPS…' : S.gps === 'weak' ? 'Слабый сигнал GPS' : S.status === 'offline' ? 'Нет связи с сервером' : pretend ? 'Понарошку: нажмите на карту' : '';
  $('state').hidden = !t; $('state').textContent = t;
}
function drawWalk() {
  $('walk').classList.toggle('on', !!S.walk); $('walkI').innerHTML = S.walk ? icon.stop : icon.boots; $('walkT').textContent = S.walk ? 'Стоп' : 'В путь';
  $('stats').hidden = !S.walk; if (!S.walk || !S.me) return;
  $('sKm').textContent = km(Math.max(0, S.me.dist - S.walk.dist)); $('sTime').textContent = clock((Date.now() - S.walk.at) / 1000);
  const c = S.closing;
  $('sHint').textContent = c ? `До замыкания ${Math.round(c.d)} м. Будет ваша земля: ${land(c.area)}` : 'Обойдите квартал по кругу, и всё внутри станет вашим';
}
function drawTrail() {
  if (!world || !S.me) return;
  const tail = S.walk ? net.queue.filter((q) => q.w === S.walk.id) : [], pts = [...S.trail, ...tail];
  if (S.walk && S.pos && pts.length) pts.push(S.pos);
  S.closing = null;
  if (pts.length > 4) {
    const a = pts[0], k = Math.cos(a.lat * Math.PI / 180) * 111320; let s = 0;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) s += (pts[j].lng - a.lng) * k * (pts[i].lat - a.lat) * 111320 - (pts[i].lng - a.lng) * k * (pts[j].lat - a.lat) * 111320;
    const area = Math.abs(s / 2), d = metres(a, pts.at(-1)); if (area > 1500 && d > 20) S.closing = { d, area };
  }
  world.setTrail(pts, !!S.closing); drawWalk();
}
function drawNear() {
  const near = new Set(S.pos ? S.items.filter((i) => metres(i, S.pos) <= 45).map((i) => i.id) : []);
  if (S.walk) for (const id of near) if (!S.near.has(id)) { buzz(60); break; }
  S.near = near; world.markNear(near); drawTip();
}
function drawTip() {
  const t = S.target && S.items.find((i) => i.id === S.target);
  if (!t) { S.target = null; $('tip').hidden = true; return; }
  const m = Math.max(1, Math.round((t.until - net.now()) / 60_000)), d = S.pos ? metres(t, S.pos) : null, it = ITEM[t.kind];
  $('tip').innerHTML = `${item(t.kind)}<div><b>${it.name}${it.rarity === 'common' ? '' : `, ${RARITY[it.rarity].name.toLowerCase()}`}</b>${d == null ? '' : `Отсюда ${Math.round(d)} м. `}Уйдёт через ${m} мин.${RARITY[it.rarity].unique ? ' Достанется первому.' : ''}</div>`;
  $('tip').hidden = false;
}

// ——— что пришло от игры
function onMessage(m) {
  switch (m.m) {
    case 'need-join': if (m.badKey && S.tryKey) { S.tryKey = false; net.key = null; intro('Такого кода нет. Проверьте, нет ли опечатки.'); } else { net.key = null; intro(); } break;
    case 'join-error': intro('Слишком много новых игроков с этого адреса. Попробуйте через час.'); break;
    case 'welcome':
      S.tryKey = false; S.me = m.me; S.trail = m.trail;
      if (S.walk && m.walk && m.walk !== S.walk.id && !net.queue.length) S.trail = [];
      if (!S.walk) S.trail = [];
      drawMe(); drawTrail(); if (!gps) startGps(); break;
    case 'me': S.me = m.me; drawMe(); drawWalk(); if (S.sheet === 'pass') passport(true); break;
    case 'items': S.items = m.items; world.setItems(m.items); drawNear(); break;
    case 'lands': if (m.full) S.lands.clear(); for (const l of m.list) S.lands.set(l.id, l); world.setLands(S.lands, S.me.id); break;
    case 'near': world.setOthers(m.list.map((o) => ({ ...o, rank: rankOf(o.dist) }))); break;
    case 'ack': if (m.trail) { S.trail = m.trail.full ? m.trail.pts : [...S.trail, ...m.trail.pts]; } if (!S.walk) S.trail = []; drawTrail(); break;
    case 'collected': collected(m); break;
    case 'top': S.top = m; if (S.sheet === 'top') players(); break;
    case 'ev': m.list.forEach(event); break;
  }
}
function collected(m) {
  if (m.ok) { buzz([40, 40, 90]); found(m.item); if (S.walk) S.walk.found++; return; }
  toast({ far: 'Подойдите ближе, чтобы жёлтый круг загорелся', gone: 'Уже ушла. Появится другая', taken: 'Её только что нашёл другой путник', mine: 'Эта уже у вас',
    nogps: 'Ждём точное место от GPS', fast: 'Сначала сбавьте шаг: собирать можно только пешком' }[m.why] ?? 'Не получилось', 'good');
}
const found = (f) => { const it = ITEM[f.kind]; card(`${item(f.kind)}<h2>${it.name}</h2><div class="pts">+${f.points}</div><p>${f.first ? 'Новая в коллекции! ' : ''}${it.text}</p>`); };
function event(e) {
  if (e.type === 'loop') {
    buzz([80, 60, 80, 60, 160]); if (S.walk) { S.walk.found += e.items.length; S.walk.land += e.gained; store.set('walk', S.walk); }
    const sum = e.items.reduce((s, i) => s + i.points, 0);
    card(`${traveler(S.me.color, rankOf(S.me.dist), 'it')}<h2>Круг замкнут</h2>${e.gained ? `<div class="pts">+${land(e.gained)}</div>` : ''}${e.items.length ? `<div class="row">${e.items.slice(0, 12).map((i) => item(i.kind)).join('')}</div><p>${plural(e.items.length, 'потеряшка', 'потеряшки', 'потеряшек')} внутри круга теперь ваши: +${sum} очков</p>` : '<p>Земля внутри теперь ваша.</p>'}`);
  } else if (e.type === 'stolen') toast(`${e.name} теряет ${land(e.area)}`, 'good');
  else if (e.type === 'lost') { buzz(200); toast(`${e.by} забирает у вас ${land(e.area)}`, 'bad'); }
  else if (e.type === 'fast') toast('Слишком быстро для пешего. След начат заново', 'bad');
  else if (e.type === 'country') card(`<div style="width:150px;margin:6px auto 18px;color:#0f6b74">${stamp(e.code, null, -8)}</div><h2>${esc(country(e.code))}</h2><p>Новая отметка в паспорте путника.</p>`);
  else if (e.type === 'rank') card(`${traveler(S.me.color, e.rank, 'it')}<h2>${RANKS[e.rank].name}</h2><p>Новое звание за ${plural(RANKS[e.rank].km, 'километр', 'километра', 'километров')}. В снаряжении прибавилось: ${RANKS[e.rank].gear}.</p>`);
}

// ——— экраны
function bag() {
  const b = S.me.bag, n = ITEMS.filter((i) => b[i.id]).length; S.sheet = 'bag';
  sheet('Находки', `<p class="note" style="margin:0 0 12px">Собрано видов: ${n} из ${ITEMS.length}. Потеряшки появляются на карте и минут через двадцать уходят. Редкая достаётся тому, кто дошёл первым.</p>
    <div class="grid">${ITEMS.map((i) => `<button class="cell ${b[i.id] ? 'r-' + i.rarity : 'no'}" data-i="${i.id}">${item(i.id)}${b[i.id] ? `<i>${b[i.id]}</i>${i.name}` : RARITY[i.rarity].name}</button>`).join('')}</div>`);
  $('sheet').querySelector('.grid').onclick = (e) => { const c = e.target.closest('[data-i]'); if (!c) return; const i = ITEM[c.dataset.i];
    card(b[i.id] ? `${item(i.id)}<h2>${i.name}</h2><div class="pts">${plural(b[i.id], 'штука', 'штуки', 'штук')}</div><p>${i.text}</p>` : `<h2>${RARITY[i.rarity].name} потеряшка</h2><p>Вы её ещё не встречали. За неё дадут ${i.points} очков.</p>`); };
}
const flag = (c) => String.fromCodePoint(...[...c].map((l) => 127397 + l.charCodeAt(0)));
const INKS = ['#0f6b74', '#a8323e', '#3d4fa3', '#7a4a12', '#2d7a41'];
const stamp = (c, d, r) => `<div class="stamp" style="--r:${r}deg"><b>${flag(c)}</b>${esc(country(c))}${d == null ? '' : `<br>${km(d)}`}</div>`;
function passport(keep) {
  const { me } = S, r = rankOf(me.dist), next = RANKS[r + 1], from = RANKS[r].km * 1000, y = $('sheet').scrollTop; S.sheet = 'pass';
  if (keep && document.activeElement?.tagName === 'INPUT') return;
  const list = Object.entries(me.countries).sort((a, b) => b[1] - a[1]);
  sheet('Паспорт путника', `<div class="cover">${traveler(me.color, r)}<div><small>${esc(me.name)}, ${RANKS[r].name.toLowerCase()}</small><div class="big">${km(me.dist)}</div>
      ${next ? `<div class="bar"><i style="width:${Math.max(3, (me.dist - from) / (next.km * 1000 - from) * 100)}%"></i></div><small>${next.name} через ${km(next.km * 1000 - me.dist)}</small>` : '<small>Высшее звание</small>'}</div></div>
    <div class="nums"><div><b>${me.score.toLocaleString('ru-RU')}</b><small>очков</small></div><div><b>${land(me.area)}</b><small>своей земли</small></div><div><b>${me.loops}</b><small>замкнутых кругов</small></div></div>
    <h3>${list.length ? `Побывал в странах: ${list.length}` : 'Страны'}</h3>
    <div class="stamps">${list.map(([c, d], i) => `<div style="color:${INKS[i % 5]}">${stamp(c, d, (i * 37 % 19) - 9)}</div>`).join('')}<div class="stamp empty" style="--r:4deg">${list.length ? 'следующая страна' : 'пройдитесь, и здесь появится отметка'}</div></div>
    <h3>Снаряжение за километры</h3><div class="gear">${RANKS.map((k, i) => `<div class="${i > r ? 'no' : ''}">${traveler(me.color, i)}<b>${k.name}</b>${k.km ? `${k.km} км` : k.gear}</div>`).join('')}</div>
    <h3>Настройки</h3><label for="pName" style="margin-top:0">Имя</label><input id="pName" type="text" maxlength="18" value="${esc(me.name)}" autocomplete="off">
    <label>Цвет куртки и земли</label>${colors(me.color)}
    ${url ? `<button class="toggle" role="switch" id="pVis" aria-checked="${me.visible}"><span>Показывать меня на карте<small>Другие видят только район, около 250 м</small></span><u></u></button>
      <h3>Перенос на другой телефон</h3><p class="note">Этот код открывает вашего путника. Не показывайте его другим.</p><button class="btn alt" id="pKey">Показать код</button>`
    : `<button class="toggle" role="switch" id="pPre" aria-checked="${pretend}"><span>Прогулка понарошку<small>Путник идёт туда, куда нажали на карте. Прогресс отдельный</small></span><u></u></button>`}`, 'pass');
  if (keep) $('sheet').scrollTop = y;
  const box = $('sheet');
  box.querySelector('#pName').onchange = (e) => net.send({ m: 'profile', name: e.target.value });
  pick(box, (c) => net.send({ m: 'profile', color: c }));
  if (url) { box.querySelector('#pVis').onclick = () => net.send({ m: 'profile', visible: !S.me.visible });
    box.querySelector('#pKey').onclick = (e) => { const c = document.createElement('code'); c.textContent = net.key.replace(/(.{4})(?=.)/g, '$1-'); e.target.replaceWith(c); }; }
  else box.querySelector('#pPre').onclick = () => { store.set('pretend', !pretend); store.set('walk', null); net.save?.(); location.reload(); };
}
const colors = (cur) => `<div class="colors">${COLORS.map((c, i) => `<button type="button" data-c="${c}" style="--c:${c}" aria-label="Цвет ${i + 1}" aria-pressed="${c === cur}"></button>`).join('')}</div>`;
const pick = (el, f) => { el.querySelector('.colors').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b) return; for (const o of b.parentNode.children) o.setAttribute('aria-pressed', o === b); f(b.dataset.c); }; };

let tab = 'score';
function players(err) {
  S.sheet = 'top'; const own = store.get('server');
  if (!url) {
    sheet('Игроки', `<p>Сейчас вы играете в одиночку. Чтобы видеть землю и находки других, подключитесь к общему серверу: все игроки вводят один и тот же адрес.</p>
      <label for="srv">Адрес сервера</label><input id="srv" type="text" inputmode="url" autocapitalize="off" autocomplete="off" placeholder="igra.example.ru"><p class="err" id="srvE" role="alert">${err ?? ''}</p><button class="btn" id="srvGo">Подключиться</button>
      <p class="note">В общем мире у вас будет новый путник. Одиночный сохранится.</p>`);
    $('srvGo').onclick = connect; return;
  }
  const f = { score: (p) => p.score.toLocaleString('ru-RU'), area: (p) => land(p.area), dist: (p) => km(p.dist) }, list = S.top?.[tab];
  sheet('Игроки', `<div class="tabs">${[['score', 'Находки'], ['area', 'Земля'], ['dist', 'Километры']].map(([k, n]) => `<button data-t="${k}" aria-pressed="${k === tab}">${n}</button>`).join('')}</div>
    ${!list ? '<p>Загружаем…</p>' : list.length ? `<ol>${list.map((p, i) => `<li class="${p.id === S.me.id ? 'me' : ''}"><b>${i + 1}</b><i style="background:${p.color}"></i><span>${esc(p.name)}</span><span>${f[tab](p)}</span></li>`).join('')}</ol>` : '<p>Пока никого. Станьте первым.</p>'}
    ${own ? `<button class="link" id="srvOut">Отключиться от ${esc(new URL(url).host)}</button>` : ''}`);
  $('sheet').querySelector('.tabs').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { tab = b.dataset.t; players(); } };
  if (own) $('srvOut').onclick = () => { store.set('server', null); store.set('walk', null); location.reload(); };
}
async function connect() {
  const u = cleanServer($('srv').value), e = $('srvE'); if (!u) { e.textContent = 'Введите адрес, например igra.example.ru'; return; }
  e.textContent = 'Проверяем…';
  const ok = await new Promise((r) => { let w; try { w = new WebSocket(u.replace(/^http/, 'ws') + '/ws'); } catch { return r(false); } const t = setTimeout(() => { w.close(); r(false); }, 8000); w.onopen = () => { clearTimeout(t); w.close(); r(true); }; w.onerror = () => { clearTimeout(t); r(false); }; });
  if (!ok) { if ($('srvE')) $('srvE').textContent = 'Сервер не отвечает. Проверьте адрес и интернет.'; return; }
  net.save?.(); store.set('pretend', null); store.set('walk', null); store.set('server', u); location.reload();
}

function intro(err = '') {
  let color = COLORS[0]; const el = $('intro'); el.hidden = false; $('hud').hidden = true;
  el.innerHTML = `<div class="art"><svg viewBox="0 0 400 420" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 0h400v420H0z" fill="#8ed6e8"/><circle cx="318" cy="150" r="34" fill="#fff3b8"/><path d="M36 122c4-20 34-22 40-5 14-8 30 2 27 16H28c-8-1-4-12 8-11z" fill="#fff" opacity=".85"/>
    <path d="M0 262c60-50 110-30 160-4 60-60 150-70 240 0v160H0z" fill="#79bfa8"/><path d="M238 226h16v-34h12v34h10v-52h18v52h12v-24h16v44h-84z" fill="#5fa592"/><path d="M0 310c90-56 190-34 260-6 50-18 100-18 140 2v120H0z" fill="#7fca6e"/><path d="M0 356c120-40 280-40 400 0v70H0z" fill="#a4dc7f"/>
    <path d="M120 426c30-26 66-40 74-62 6-18-20-24-10-40 6-9 20-13 34-15-10 7-16 11-15 18 3 14 34 18 36 42 2 22-12 36-14 57z" fill="#fff4cf"/><path d="M52 330v-22M346 326v-22" stroke="#7a5230" stroke-width="7"/><circle cx="52" cy="292" r="25" fill="#3f9c58"/><circle cx="44" cy="284" r="14" fill="#5bb56a"/><circle cx="346" cy="288" r="25" fill="#3f9c58"/><circle cx="338" cy="280" r="14" fill="#5bb56a"/></svg>
    <h1>Потеряшки</h1>${item('teapot', 'a')}${item('mitten', 'b')}${item('umbrella', 'c')}<div id="iMan">${traveler(color, 0)}</div></div>
    <form><p>По городу разбежались потерянные вещи. Вы путник: ходите пешком, находите их и обводите землю кругами.</p>
    <label for="iName">Как вас зовут?</label><input id="iName" type="text" maxlength="18" placeholder="Имя путника" autocomplete="off"><label>Цвет куртки</label>${colors(color)}
    <p class="err" role="alert">${err}</p><button class="btn">Начать путь</button><p class="note" style="margin-top:12px">Игре нужен GPS, чтобы знать, где вы. На ходу смотрите на дорогу, а не в экран.</p>
    ${url ? '<button type="button" class="link" id="iKey">У меня уже есть путник</button>' : pretend ? '' : '<button type="button" class="link" id="iPre">Попробовать понарошку, не выходя из дома</button>'}</form>`;
  for (const [k, l, b] of [['a', 12, 34], ['b', 70, 22], ['c', 79, 92]]) { const i = el.querySelector('.it.' + k); i.style.left = l + '%'; i.style.bottom = b + 'px'; }
  pick(el, (c) => { color = c; $('iMan').innerHTML = traveler(c, 0); });
  el.querySelector('form').onsubmit = (e) => { e.preventDefault(); const name = $('iName').value.trim(), er = el.querySelector('.err'); if (!name) { er.textContent = 'Напишите имя, его увидят на карте.'; $('iName').focus(); return; }
    if (!net.send({ m: 'join', name, color })) er.textContent = 'Нет связи с сервером. Попробуйте ещё раз через минуту.'; };
  if ($('iPre')) $('iPre').onclick = () => { store.set('pretend', true); location.reload(); };
  if ($('iKey')) $('iKey').onclick = () => { sheet('Ваш путник', '<label for="kIn">Код с другого телефона</label><input id="kIn" type="text" autocomplete="off" autocapitalize="off" placeholder="0000-0000-0000-0000-0000-0000"><button class="btn" id="kGo" style="margin-top:14px">Открыть</button><p class="note">Код лежит в паспорте путника, внизу.</p>');
    $('kGo').onclick = () => { const k = $('kIn').value.replace(/[^0-9a-f]/gi, '').toLowerCase(); $('sheet').close(); S.tryKey = true; net.key = k; net.send({ m: 'hello', key: k || '-' }); }; };
}

// ——— GPS и прогулка
function onPos(p) {
  const weak = p.acc > 40; S.gps = weak ? 'weak' : 'ok';
  if (weak && S.pos) return drawState();
  S.pos = p; world.moveHero(p); if (!weak) net.track(S.walk?.id ?? null, p);
  if (pretend) store.set('last', { lat: p.lat, lng: p.lng });
  drawState(); drawNear(); if (S.walk) drawTrail();
}
function onGpsError(e) {
  S.gps = e === 'lost' ? 'wait' : e; drawState();
  if (e === 'denied') card(`<h2>Игре нужен GPS</h2><p>${isNative ? 'Разрешите доступ к местоположению в настройках телефона: Приложения, Потеряшки, Разрешения.' : 'Разрешите сайту доступ к местоположению: значок слева от адреса, Разрешения. Потом обновите страницу.'}</p>${isNative ? '<button class="btn alt" id="gSet">Открыть настройки</button>' : ''}`);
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
    const w = S.walk, d = Math.max(0, S.me.dist - w.dist); net.flush(); S.walk = null; S.trail = []; store.set('walk', null);
    card(`${traveler(S.me.color, rankOf(S.me.dist), 'it')}<h2>Прогулка окончена</h2><div class="pts">${km(d)}</div><p>В пути ${spent(Date.now() - w.at)}. Находок: ${w.found}. Новая земля: ${land(w.land)}.</p>`);
  } else { S.walk = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), at: Date.now(), dist: S.me.dist, found: 0, land: 0 }; S.trail = []; store.set('walk', S.walk);
    if (!isNative && !pretend) toast('Не гасите экран: в браузере GPS работает только с открытой страницей', 'good'); }
  world.setFollow(true); drawTrail(); drawWalk(); startGps();
}

// ——— запуск
$('bBag').firstElementChild.innerHTML = icon.bag; $('bTop').firstElementChild.innerHTML = icon.people; $('center').innerHTML = icon.target;
$('me').onclick = () => passport(); $('bBag').onclick = bag; $('bTop').onclick = () => { S.top = null; players(); net.send({ m: 'top' }); };
$('walk').onclick = toggleWalk; $('center').onclick = () => world.setFollow(true);
S.walk = store.get('walk'); if (S.walk && Date.now() - S.walk.at > 12 * 3600_000) S.walk = null;
let mapWarned = false;
world = new World('map', {
  onItem: (i) => { if (S.near.has(i.id)) { S.target = null; net.flush(); if (!net.send({ m: 'collect', id: i.id })) toast('Нет связи с сервером', 'bad'); } else S.target = i.id; drawTip(); },
  onTap: (p) => { S.target = null; drawTip(); if (pretend && gps) gps.go(p.lat, p.lng); },
  onFollow: (v) => { $('center').hidden = v; },
});
world.onMapError = () => { if (!mapWarned) { mapWarned = true; toast('Карта не загружается. Проверьте интернет', 'bad'); setTimeout(() => { mapWarned = false; }, 60_000); } };
net = new Net({ url, world: pretend ? 'pretend' : 'solo', onMessage, onStatus: (s) => { S.status = s; drawState(); if (s === 'offline' && !S.me && !net.key && $('intro').hidden) intro('Сервер пока не отвечает, пробуем ещё раз…'); } });
drawWalk(); net.start();
setInterval(() => { if (S.walk) drawWalk(); if (S.target) drawTip(); }, 5000);
if (!isNative && 'serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
if (location.hostname === 'localhost' && !isNative) window.game = { S, world, net };
