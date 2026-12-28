// Base de datos de "Mi música" en IndexedDB, dentro del navegador de cada aparato.
// Nada se sube a internet: las canciones guardadas quedan solo en esa tablet o PC.
//   tracks     datos de cada canción (título, artista, portada…), guardadas y de carpeta
//   audio      el archivo de cada canción guardada (id -> Blob)
//   playlists  listas de reproducción { id, name, trackIds }
//   meta       otras cosas, como el permiso de la carpeta conectada ("folder")
//   history    todo lo que se ha bajado con el Descargador (sección "Descargadas")
const NAME = "karitop3-musica";
const VERSION = 2;
let dbPromise = null;

function req(r) {
  return new Promise((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}

export function openDb() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      if (!("indexedDB" in window)) return reject(new Error("Este navegador no permite guardar canciones."));
      const r = indexedDB.open(NAME, VERSION);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains("tracks")) db.createObjectStore("tracks", { keyPath: "id" });
        if (!db.objectStoreNames.contains("audio")) db.createObjectStore("audio");
        if (!db.objectStoreNames.contains("playlists")) db.createObjectStore("playlists", { keyPath: "id" });
        if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta");
        if (!db.objectStoreNames.contains("history")) db.createObjectStore("history", { keyPath: "id" });
      };
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    dbPromise.catch(() => { dbPromise = null; });
  }
  return dbPromise;
}

async function store(name, mode = "readonly") {
  const db = await openDb();
  return db.transaction(name, mode).objectStore(name);
}

export const getAll = async (name) => req((await store(name)).getAll());
export const get = async (name, key) => req((await store(name)).get(key));
export const put = async (name, value, key) => req((await store(name, "readwrite")).put(value, key));
export const del = async (name, key) => req((await store(name, "readwrite")).delete(key));

// Guarda una canción y su archivo en una sola transacción (o se guardan ambos o ninguno).
export async function saveTrack(track, blob) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["tracks", "audio"], "readwrite");
    tx.objectStore("tracks").put(track);
    tx.objectStore("audio").put(blob, track.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("No se pudo guardar."));
  });
}

export async function deleteTrack(id) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(["tracks", "audio"], "readwrite");
    tx.objectStore("tracks").delete(id);
    tx.objectStore("audio").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

// Reemplaza de una vez las canciones de la carpeta conectada.
export async function replaceFolderTracks(tracks) {
  const db = await openDb();
  const old = await getAll("tracks");
  return new Promise((resolve, reject) => {
    const tx = db.transaction("tracks", "readwrite");
    const s = tx.objectStore("tracks");
    const keep = new Set(tracks.map((t) => t.id));
    for (const t of old) if (t.kind === "folder" && !keep.has(t.id)) s.delete(t.id);
    for (const t of tracks) s.put(t);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
