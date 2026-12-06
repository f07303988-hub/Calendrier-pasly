/* Calendriers Pasly — fonctionnement hors connexion */
const STATIC = "cal-static-v1";
const TILES = "cal-tiles-v1";
const MAX_TILES = 4000;
const LIBS = [
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
  "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(STATIC);
    await Promise.all(["./"].concat(LIBS).map(u => c.add(u).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const keep = [STATIC, TILES];
    for(const k of await caches.keys()) if(!keep.includes(k)) await caches.delete(k);
    await self.clients.claim();
  })());
});

// une même tuile peut venir de a., b. ou c.tile… : on la range sous une seule adresse
function tileKey(url){ return url.replace(/^https:\/\/[abc]\.tile\./, "https://a.tile."); }
let puts = 0;
async function trimTiles(c){
  const keys = await c.keys();
  for(let i = 0; i < keys.length - MAX_TILES; i++) await c.delete(keys[i]);
}

async function tile(req){
  const c = await caches.open(TILES), key = tileKey(req.url);
  const hit = await c.match(key);
  if(hit) return hit;
  const r = await fetch(req);
  if(r && (r.ok || r.type === "opaque")){
    c.put(key, r.clone()).catch(() => {});
    if(++puts % 100 === 0) trimTiles(c);
  }
  return r;
}

// la page : réseau d'abord (pour les mises à jour), copie gardée si pas de réseau
async function page(req){
  const c = await caches.open(STATIC);
  try{
    const r = await Promise.race([
      fetch(req),
      new Promise((_, rej) => setTimeout(() => rej(new Error("lent")), 6000))
    ]);
    if(r && r.ok) c.put("./", r.clone()).catch(() => {});
    return r;
  }catch(e){
    const hit = await c.match("./");
    if(hit) return hit;
    throw e;
  }
}

async function lib(req){
  const c = await caches.open(STATIC);
  const hit = await c.match(req.url);
  if(hit) return hit;
  const r = await fetch(req);
  if(r && (r.ok || r.type === "opaque")) c.put(req.url, r.clone()).catch(() => {});
  return r;
}

self.addEventListener("fetch", e => {
  const req = e.request;
  if(req.method !== "GET") return;
  const u = new URL(req.url);
  if(/\.tile\.openstreetmap\.fr$/.test(u.hostname)) { e.respondWith(tile(req)); return; }
  if(req.mode === "navigate") { e.respondWith(page(req)); return; }
  if(/leaflet/.test(u.pathname) && /unpkg\.com|jsdelivr\.net|cdnjs\.cloudflare\.com/.test(u.hostname)) { e.respondWith(lib(req)); return; }
  // le reste (vérification de version, adresses officielles…) passe directement par le réseau
});
