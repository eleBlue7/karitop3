// Service worker de karitop3: permite instalar la página como app y abrirla sin internet.
// - La página (HTML): primero la red (así cada deploy de Netlify llega al tiro); sin red, la guardada.
// - Archivos con hash de /assets/: se guardan para siempre (nunca cambian).
// - Imágenes, gifs y demás del sitio: se muestran desde la copia y se actualizan por detrás.
// - "Compartir → Karito XP" en Android (share target): los audios compartidos se dejan en la
//   bandeja "karitop3-inbox" y la app los guarda en Mi música; un enlace abre el Descargador.
// El servidor de música (otro dominio) y los audios no pasan por aquí.
const CACHE = "karitop3-v1";
const INBOX = "karitop3-inbox";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key !== CACHE && key !== INBOX) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(request);
    if (res.ok) cache.put("/", res.clone());
    return res;
  } catch {
    return (await cache.match("/")) || Response.error();
  }
}

async function cacheFirst(request) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  if (res.ok) cache.put(request, res.clone());
  return res;
}

async function staleWhileRevalidate(request, event) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(request);
  const update = fetch(request)
    .then((res) => {
      if (res.ok) cache.put(request, res.clone());
      return res;
    })
    .catch(() => hit || Response.error());
  if (hit) {
    event.waitUntil(update);
    return hit;
  }
  return update;
}

// Lo que llega desde "Compartir": audios a la bandeja; un enlace de YouTube, al Descargador.
async function receiveShare(request) {
  const form = await request.formData();
  const files = form.getAll("audio").filter((f) => f && typeof f !== "string" && f.size);
  if (files.length) {
    const inbox = await caches.open(INBOX);
    const stamp = Date.now();
    await Promise.all(
      files.map((f, i) =>
        inbox.put(
          `/inbox/${stamp}-${i}`,
          new Response(f, { headers: { "content-type": f.type || "audio/mpeg", "x-name": encodeURIComponent(f.name || `cancion-${i + 1}.mp3`) } }),
        ),
      ),
    );
    return Response.redirect("/?compartido=1", 303);
  }
  const text = [form.get("url"), form.get("text"), form.get("title")].filter(Boolean).join(" ");
  const link = text.match(/https?:\/\/\S+/)?.[0];
  return Response.redirect(link ? `/?enlace=${encodeURIComponent(link)}` : "/", 303);
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method === "POST" && url.origin === location.origin && url.pathname === "/compartir") {
    return event.respondWith(receiveShare(request).catch(() => Response.redirect("/", 303)));
  }
  if (request.method !== "GET" || url.origin !== location.origin) return;
  if (request.cache === "no-store") return; // la revisión de versión nueva va directo a la red
  if (request.headers.has("range") || /\.(mp3|m4a|wav|ogg)$/i.test(url.pathname)) return;
  if (request.mode === "navigate") return event.respondWith(networkFirst(request));
  if (url.pathname.startsWith("/assets/") && /-[\w-]{8,}\.\w+$/.test(url.pathname)) {
    return event.respondWith(cacheFirst(request));
  }
  event.respondWith(staleWhileRevalidate(request, event));
});
