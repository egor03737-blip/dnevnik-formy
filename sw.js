const C='dnevnik-v4',SH='dnevnik-share';
const A=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(A)));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C&&k!==SH).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
// Скрин, отправленный через меню «Поделиться», кладём в кэш и открываем экран «Пробежка со скрина»
async function shareIn(r){
  try{const f=await r.formData(),img=f.getAll('img').find(x=>x&&typeof x!=='string'&&x.size);
    if(img){const c=await caches.open(SH);await c.put('./shared-img',new Response(img,{headers:{'content-type':img.type||'image/jpeg','x-name':encodeURIComponent(img.name||'screenshot.jpg')}}))}}catch(e){}
  return Response.redirect(new URL('./#runshot',self.registration.scope).href,303)}
self.addEventListener('fetch',e=>{
  const r=e.request;
  if(r.method==='POST'&&new URL(r.url).pathname.endsWith('/share-target')){e.respondWith(shareIn(r));return}
  if(r.method!=='GET')return;
  if(r.mode==='navigate'){
    e.respondWith(fetch(r).then(res=>{const cp=res.clone();caches.open(C).then(c=>c.put('./index.html',cp));return res}).catch(()=>caches.match('./index.html')));
    return}
  e.respondWith(caches.match(r).then(m=>m||fetch(r).then(res=>{
    const u=new URL(r.url);
    if(res.ok&&(u.origin===location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname))){const cp=res.clone();caches.open(C).then(c=>c.put(r,cp))}
    return res})))
});
