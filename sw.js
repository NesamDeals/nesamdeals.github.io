const V='truepick-v3';
const SHELL=['./','./index.html','./manifest.webmanifest','./icon-192.png','./icon-512.png','./logo.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
const r=e.request; if(r.method!=='GET') return;
const u=new URL(r.url);
if(u.origin===location.origin&&r.mode==='navigate'&&(u.pathname==='/'||u.pathname==='/index.html')){
/* the app page opens at once from the phone; a fresh copy is fetched behind it for the next open */
const fresh=fetch('./index.html',{cache:'no-cache'}).then(res=>{if(res.ok){const c=res.clone();return caches.open(V).then(x=>x.put('./index.html',c)).then(()=>res)}return res});
e.respondWith(caches.match('./index.html').then(m=>m||fresh));
e.waitUntil(fresh.catch(()=>{}));
} else if(u.origin===location.origin){
/* app pages: network first so updates arrive, cache as backup when offline */
e.respondWith(fetch(r).then(res=>{const c=res.clone();caches.open(V).then(x=>x.put(r,c));return res}).catch(()=>caches.match(r).then(m=>m||caches.match('./index.html'))));
} else if(u.hostname==='www.gstatic.com'||u.hostname==='fonts.googleapis.com'||u.hostname==='fonts.gstatic.com'){
e.respondWith(caches.match(r).then(m=>{const n=fetch(r).then(res=>{const c=res.clone();caches.open(V).then(x=>x.put(r,c));return res}).catch(()=>m);return m||n}));
}
});

/* daily top-3 push (sent from the server through Firebase Cloud Messaging) */
self.addEventListener('push',e=>{
let p={};try{p=e.data?e.data.json():{}}catch(_){}
const d=p.data||{},n=p.notification||{};
const title=d.title||n.title||'TruePick',body=d.body||n.body||'';
e.waitUntil(self.registration.showNotification(title,{body:body,icon:'logo.png',badge:'icon-192.png',tag:'top3',renotify:true,data:{url:d.url||'./'}}));
});

self.addEventListener('notificationclick',e=>{e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'./';e.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c) return c.focus()} return self.clients.openWindow(url)}))});
