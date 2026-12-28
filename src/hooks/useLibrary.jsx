import { useCallback, useEffect, useRef, useState } from "react";
import * as db from "../lib/musicdb";
import { readRemoteTags, readTags, shrinkCover } from "../lib/id3";

// Biblioteca de "Mi música": canciones del propio aparato, sin pasar por el servidor.
// Dos formas de sumar música, según lo que permita el navegador:
//  - Guardar canciones: se copian dentro del navegador (IndexedDB). Funciona en todos,
//    también en iPad/iPhone/Android, y quedan ahí entre visitas sin pedir nada.
//  - Conectar una carpeta (solo Chrome/Edge de computador): no copia nada, lee la carpeta
//    directo y el navegador recuerda el permiso (al volver basta un clic en "Permitir").
const AUDIO_EXT = /\.(mp3|m4a|aac|wav|ogg|oga|opus|flac|webm|weba)$/i;
const MAX_DEPTH = 6;

export const supportsFolder = typeof window !== "undefined" && "showDirectoryPicker" in window;

export function isAudio(file) {
  return (file.type || "").startsWith("audio/") || AUDIO_EXT.test(file.name || "");
}

const now = () => Date.now();
const newId = (prefix) =>
  `${prefix}:${crypto.randomUUID?.() || `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`}`;

// Recorre la carpeta (y sus subcarpetas) buscando canciones.
async function walk(dir, path = "", depth = 0, out = []) {
  for await (const [name, handle] of dir.entries()) {
    if (name.startsWith(".")) continue;
    const p = path ? `${path}/${name}` : name;
    if (handle.kind === "directory") {
      if (depth < MAX_DEPTH) await walk(handle, p, depth + 1, out);
    } else if (AUDIO_EXT.test(name)) {
      out.push({ path: p, handle });
    }
  }
  return out;
}

export function useLibrary() {
  const [tracks, setTracks] = useState([]);
  const [playlists, setPlaylists] = useState([]);
  const [history, setHistory] = useState([]); // lo bajado con el Descargador, más nuevo primero
  const [ready, setReady] = useState(false);
  // Carpeta conectada: status "none" | "granted" | "prompt" | "scanning"
  const [folder, setFolder] = useState({ name: "", status: "none" });
  const [busy, setBusy] = useState(null); // { label, done, total }
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [usage, setUsage] = useState(null); // { used, quota }
  const covers = useRef(new Map()); // id -> object URL de la portada
  const handles = useRef(new Map()); // id -> FileSystemFileHandle (canciones de la carpeta)
  const folderHandle = useRef(null);
  const lock = useRef(false);
  const known = useRef(null); // ids del historial ya anotados
  const tagQueue = useRef({ list: [], running: false });

  // Le pone a cada canción la URL de su portada (se crean una vez y se reusan).
  const withCover = useCallback((t) => {
    let coverUrl = covers.current.get(t.id);
    if (!coverUrl && t.cover) {
      coverUrl = URL.createObjectURL(t.cover);
      covers.current.set(t.id, coverUrl);
    }
    return { ...t, coverUrl: coverUrl || "" };
  }, []);

  const refreshUsage = useCallback(async () => {
    try {
      const e = await navigator.storage?.estimate?.();
      if (e) setUsage({ used: e.usage || 0, quota: e.quota || 0 });
    } catch { /* opcional */ }
  }, []);

  const reload = useCallback(async () => {
    const [all, lists, hist] = await Promise.all([db.getAll("tracks"), db.getAll("playlists"), db.getAll("history")]);
    // Las de carpeta sin permiso no se muestran (no se pueden abrir).
    const visible = all.filter((t) => t.kind === "saved" || handles.current.has(t.id));
    const ids = new Set([...all, ...hist].map((t) => t.id));
    known.current = new Set(hist.map((h) => h.id));
    for (const [id, url] of covers.current) {
      if (!ids.has(id)) { URL.revokeObjectURL(url); covers.current.delete(id); }
    }
    setTracks(visible.map(withCover));
    setPlaylists(lists.sort((a, b) => a.created - b.created));
    setHistory(hist.sort((a, b) => b.added - a.added).map(withCover));
    refreshUsage();
  }, [withCover, refreshUsage]);

  function flash(msg) {
    setError("");
    setNotice(msg);
  }

  // Lee la carpeta conectada y actualiza sus canciones (reusa las etiquetas ya leídas).
  const scan = useCallback(async (dir) => {
    setFolder({ name: dir.name, status: "scanning" });
    setBusy({ label: `Buscando canciones en «${dir.name}»…`, done: 0, total: 0 });
    try {
      const found = await walk(dir);
      const old = new Map((await db.getAll("tracks")).filter((t) => t.kind === "folder").map((t) => [t.id, t]));
      const next = [];
      handles.current.clear();
      for (let i = 0; i < found.length; i++) {
        const { path, handle } = found[i];
        const id = `f:${path}`;
        setBusy({ label: "Leyendo la carpeta…", done: i, total: found.length });
        try {
          const file = await handle.getFile();
          const prev = old.get(id);
          let t;
          if (prev && prev.size === file.size && prev.lastModified === file.lastModified) {
            t = prev;
          } else {
            const tags = await readTags(file);
            t = {
              id, kind: "folder", path, name: file.name, size: file.size, lastModified: file.lastModified,
              title: tags.title, artist: tags.artist, album: tags.album, cover: await shrinkCover(tags.cover),
              added: prev?.added || Date.now(), fav: prev?.fav || false,
            };
          }
          handles.current.set(id, handle);
          next.push(t);
        } catch { /* archivo que no se pudo abrir */ }
      }
      await db.replaceFolderTracks(next);
      setFolder({ name: dir.name, status: "granted" });
      await reload();
      return next.length;
    } finally {
      setBusy(null);
    }
  }, [reload]);

  // Al abrir: carga la biblioteca y revisa si la carpeta sigue con permiso.
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await reload();
        const dir = supportsFolder ? await db.get("meta", "folder") : null;
        if (dir && alive) {
          folderHandle.current = dir;
          const perm = await dir.queryPermission?.({ mode: "read" });
          if (perm === "granted") await scan(dir);
          else setFolder({ name: dir.name, status: "prompt" });
        }
      } catch (err) {
        if (alive) setError(err?.message || "No pude abrir la biblioteca.");
      } finally {
        if (alive) setReady(true);
      }
    })();
    const urls = covers.current;
    return () => {
      alive = false;
      for (const url of urls.values()) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, [reload, scan]);

  // Pide que el navegador no borre las canciones si falta espacio (sobre todo en Safari).
  async function persist() {
    try {
      if (navigator.storage?.persist && !(await navigator.storage.persisted?.())) await navigator.storage.persist();
    } catch { /* opcional */ }
  }

  // Copia canciones al navegador. Cada item es { file } (un archivo elegido) o
  // { name, size, title, load } (una del Descargador: load() la baja del servidor).
  async function saveItems(items, label = "Guardando") {
    if (lock.current) return 0;
    lock.current = true;
    setError("");
    setNotice("");
    await persist();
    const existing = await db.getAll("tracks");
    const seen = new Map(existing.filter((t) => t.kind === "saved").map((t) => [`${t.name}|${t.size}`, t.id]));
    const ids = []; // las canciones pedidas (nuevas o que ya estaban), en orden
    let saved = 0;
    let skipped = 0;
    let failed = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const name = item.file?.name || item.name;
        const size = item.file?.size ?? item.size;
        const title = item.title;
        setBusy({ label: `${label} ${i + 1} de ${items.length}: ${title || name}`, done: i, total: items.length });
        if (seen.has(`${name}|${size}`)) { skipped++; ids.push(seen.get(`${name}|${size}`)); continue; }
        try {
          const file = item.file || new File([await item.load()], name, { type: "audio/mpeg" });
          const tags = await readTags(file);
          const track = {
            id: newId("s"), kind: "saved", name, size: item.file ? file.size : size, type: file.type || "",
            title: tags.title === "Sin título" && title ? title : tags.title,
            artist: tags.artist, album: tags.album, cover: await shrinkCover(tags.cover),
            added: Date.now() + i, fav: false,
          };
          // Se guarda como Blob simple (un File de un <input> puede dejar de leerse en Safari).
          const blob = new Blob([await file.arrayBuffer()], { type: file.type || "audio/mpeg" });
          await db.saveTrack(track, blob);
          seen.set(`${name}|${size}`, track.id);
          seen.set(`${file.name}|${file.size}`, track.id);
          ids.push(track.id);
          saved++;
        } catch (err) {
          failed++;
          if (err?.name === "QuotaExceededError") {
            setError("Se llenó el espacio que el navegador le da a la página. Borra algunas canciones o conecta una carpeta.");
            break;
          }
        }
      }
    } finally {
      setBusy(null);
      lock.current = false;
      await reload();
    }
    const parts = [];
    if (saved) parts.push(`${saved} canción(es) guardada(s) en este aparato ♪`);
    if (skipped) parts.push(`${skipped} ya estaba(n)`);
    if (failed) parts.push(`${failed} no se pudo/pudieron leer`);
    if (parts.length) flash(parts.join(" · "));
    return ids;
  }

  function importFiles(fileList) {
    const files = [...(fileList || [])].filter(isAudio);
    if (!files.length) {
      setError("No encontré canciones ahí (MP3, M4A, WAV, OGG, FLAC…).");
      return Promise.resolve([]);
    }
    return saveItems(files.map((file) => ({ file })));
  }

  async function connectFolder() {
    setError("");
    try {
      const dir = await window.showDirectoryPicker({ id: "karitop3-musica", mode: "read", startIn: "music" });
      folderHandle.current = dir;
      await db.put("meta", dir, "folder");
      const n = await scan(dir);
      flash(`Carpeta «${dir.name}» conectada: ${n} canción(es) ♪`);
    } catch (err) {
      if (err?.name !== "AbortError") setError("No pude abrir esa carpeta.");
    }
  }

  // Al volver a la página el navegador pide confirmar el permiso (necesita un clic).
  async function reconnectFolder() {
    const dir = folderHandle.current;
    if (!dir) return connectFolder();
    try {
      const perm = await dir.requestPermission({ mode: "read" });
      if (perm === "granted") await scan(dir);
    } catch {
      setError("No pude volver a abrir la carpeta. Prueba conectándola otra vez.");
    }
  }

  async function rescan() {
    if (folderHandle.current && folder.status === "granted") {
      const n = await scan(folderHandle.current);
      flash(`Carpeta actualizada: ${n} canción(es).`);
    }
  }

  async function forgetFolder() {
    await db.del("meta", "folder");
    await db.replaceFolderTracks([]);
    folderHandle.current = null;
    handles.current.clear();
    setFolder({ name: "", status: "none" });
    await reload();
  }

  async function removeTrack(id) {
    await db.deleteTrack(id);
    const lists = await db.getAll("playlists");
    for (const l of lists) {
      if (l.trackIds.includes(id)) await db.put("playlists", { ...l, trackIds: l.trackIds.filter((x) => x !== id) });
    }
    await reload();
  }

  async function toggleFavorite(id) {
    const t = await db.get("tracks", id);
    if (!t) return;
    await db.put("tracks", { ...t, fav: !t.fav });
    setTracks((list) => list.map((x) => (x.id === id ? { ...x, fav: !t.fav } : x)));
  }

  async function createPlaylist(name, trackIds = []) {
    const list = { id: newId("l"), name: name.trim() || "Lista nueva", trackIds, created: Date.now() };
    await db.put("playlists", list);
    await reload();
    return list.id;
  }

  async function updatePlaylist(id, change) {
    const l = await db.get("playlists", id);
    if (!l) return;
    await db.put("playlists", { ...l, ...change(l) });
    await reload();
  }

  const renamePlaylist = (id, name) => updatePlaylist(id, () => ({ name: name.trim() || "Lista" }));
  const addToPlaylist = (id, trackIds) =>
    updatePlaylist(id, (l) => ({ trackIds: [...l.trackIds, ...trackIds.filter((t) => !l.trackIds.includes(t))] }));
  const removeFromPlaylist = (id, trackId) =>
    updatePlaylist(id, (l) => ({ trackIds: l.trackIds.filter((t) => t !== trackId) }));

  async function deletePlaylist(id) {
    await db.del("playlists", id);
    await reload();
  }

  // ── Descargadas: anota cada canción que entrega el Descargador (solo en este aparato). ──
  // job: la tanda del servidor; link: el enlace que se pegó; urlFor(file): dónde bajarla.
  async function recordJob(job, link, urlFor) {
    if (!job?.files?.length || !known.current) return;
    const fresh = [];
    const updates = [];
    for (const f of job.files) {
      const id = `${job.id}:${f.id}`;
      if (known.current.has(id)) {
        if (job.expiresAt) updates.push(id);
        continue;
      }
      known.current.add(id);
      if (await db.get("history", id)) continue; // ya estaba (otra pestaña o carrera)
      fresh.push({
        id, jobId: job.id, fileId: f.id, title: f.title, artist: "", album: "", cover: null,
        filename: f.filename, size: f.size, downloadPath: f.downloadPath, link: link || "",
        added: now(), expiresAt: job.expiresAt || null,
        tagged: false,
      });
    }
    for (const h of fresh) await db.put("history", h);
    // Cuando la tanda termina llega su hora de expiración.
    for (const id of updates) {
      const h = await db.get("history", id);
      if (h && h.expiresAt !== job.expiresAt) await db.put("history", { ...h, expiresAt: job.expiresAt });
    }
    if (fresh.length || updates.length) await reload();
    // Portada y artista: se leen del comienzo de cada MP3, de a una, sin apuro.
    for (const h of fresh) tagQueue.current.list.push({ id: h.id, url: urlFor(job.files.find((f) => f.id === h.fileId)), name: h.filename });
    runTagQueue();
  }

  async function runTagQueue() {
    const q = tagQueue.current;
    if (q.running) return;
    q.running = true;
    try {
      while (q.list.length) {
        const { id, url, name } = q.list.shift();
        try {
          const tags = await readRemoteTags(url, name);
          const h = await db.get("history", id);
          if (!h) continue;
          await db.put("history", {
            ...h, tagged: true, artist: tags.artist, album: tags.album, cover: tags.cover,
            title: tags.title && tags.title !== "Sin título" ? tags.title : h.title,
          });
          await reload();
        } catch { /* sin portada: queda con el título del servidor */ }
      }
    } finally {
      q.running = false;
    }
  }

  async function removeHistory(id) {
    await db.del("history", id);
    await reload();
  }

  async function clearHistory() {
    for (const h of await db.getAll("history")) await db.del("history", h.id);
    await reload();
  }

  // ── Copia de seguridad: un solo archivo .karitop3 con canciones, listas, favoritas e historial. ──
  // Formato: "KTP3BAK1" + largo del encabezado (4 bytes) + encabezado JSON + los archivos seguidos.
  // Se arma con trozos de Blob, así no hay que cargar todas las canciones en la memoria.
  async function exportBackup() {
    if (lock.current) return;
    lock.current = true;
    setError("");
    setBusy({ label: "Preparando la copia…", done: 0, total: 0 });
    try {
      const [all, lists, hist] = await Promise.all([db.getAll("tracks"), db.getAll("playlists"), db.getAll("history")]);
      const parts = [];
      let offset = 0;
      const add = (blob) => {
        if (!blob) return null;
        parts.push(blob);
        const ref = { at: offset, size: blob.size, type: blob.type || "" };
        offset += blob.size;
        return ref;
      };
      const tracksOut = [];
      for (let i = 0; i < all.length; i++) {
        const { cover, ...t } = all[i];
        setBusy({ label: `Preparando la copia: ${t.title}`, done: i, total: all.length });
        const audio = t.kind === "saved" ? await db.get("audio", t.id) : null;
        if (t.kind === "saved" && !audio) continue;
        tracksOut.push({ ...t, coverRef: add(cover), audioRef: add(audio) });
      }
      const histOut = hist.map(({ cover, ...h }) => ({ ...h, coverRef: add(cover) }));
      const header = new TextEncoder().encode(JSON.stringify({
        app: "karitop3", version: 1, created: now(), tracks: tracksOut, playlists: lists, history: histOut,
      }));
      const len = new Uint8Array(4);
      new DataView(len.buffer).setUint32(0, header.length);
      const blob = new Blob([new TextEncoder().encode("KTP3BAK1"), len, header, ...parts], { type: "application/octet-stream" });
      const date = new Date().toISOString().slice(0, 10);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `karito-musica-${date}.karitop3`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      const songs = tracksOut.filter((t) => t.kind === "saved").length;
      flash(`Copia lista: ${songs} canción(es), ${lists.length} lista(s) y ${hist.length} descarga(s) del historial. Quedó en Descargas.`);
    } catch {
      setError("No pude armar la copia de seguridad.");
    } finally {
      setBusy(null);
      lock.current = false;
    }
  }

  async function importBackup(file) {
    if (!file || lock.current) return;
    lock.current = true;
    setError("");
    setNotice("");
    await persist();
    try {
      const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      if (new TextDecoder().decode(head.subarray(0, 8)) !== "KTP3BAK1") throw new Error("format");
      const len = new DataView(head.buffer).getUint32(8);
      const meta = JSON.parse(new TextDecoder().decode(await file.slice(12, 12 + len).arrayBuffer()));
      const base = 12 + len;
      const piece = async (ref) => (ref ? new Blob([await file.slice(base + ref.at, base + ref.at + ref.size).arrayBuffer()], { type: ref.type }) : null);

      const existing = await db.getAll("tracks");
      const byId = new Set(existing.map((t) => t.id));
      const byKey = new Map(existing.filter((t) => t.kind === "saved").map((t) => [`${t.name}|${t.size}`, t.id]));
      const remap = new Map(); // id en la copia -> id en este aparato (si ya estaba con otro id)
      let added = 0;
      for (let i = 0; i < meta.tracks.length; i++) {
        const { coverRef, audioRef, ...t } = meta.tracks[i];
        setBusy({ label: `Restaurando ${i + 1} de ${meta.tracks.length}: ${t.title}`, done: i, total: meta.tracks.length });
        if (byId.has(t.id)) continue;
        if (t.kind === "saved" && byKey.has(`${t.name}|${t.size}`)) { remap.set(t.id, byKey.get(`${t.name}|${t.size}`)); continue; }
        const track = { ...t, cover: await piece(coverRef) };
        if (t.kind === "saved") {
          await db.saveTrack(track, await piece(audioRef));
          added++;
        } else {
          await db.put("tracks", track); // de carpeta: aparece al conectar la misma carpeta
        }
      }
      const fix = (ids) => [...new Set(ids.map((id) => remap.get(id) || id))];
      for (const l of meta.playlists || []) {
        const mine = await db.get("playlists", l.id);
        await db.put("playlists", mine ? { ...mine, trackIds: fix([...mine.trackIds, ...l.trackIds]) } : { ...l, trackIds: fix(l.trackIds) });
      }
      for (const { coverRef, ...h } of meta.history || []) {
        if (!(await db.get("history", h.id))) await db.put("history", { ...h, cover: await piece(coverRef) });
      }
      await reload();
      flash(`Copia restaurada: ${added} canción(es) nueva(s), ${(meta.playlists || []).length} lista(s) ♪`);
    } catch (err) {
      setError(err?.message === "format"
        ? "Ese archivo no es una copia de Mi música (.karitop3)."
        : err?.name === "QuotaExceededError"
          ? "No alcanzó el espacio para restaurar todo. Se guardó lo que cupo."
          : "No pude leer la copia de seguridad.");
      await reload();
    } finally {
      setBusy(null);
      lock.current = false;
    }
  }

  // Canciones listas para el reproductor a partir de sus ids (p. ej. recién compartidas).
  async function playablesFor(ids) {
    const out = [];
    for (const id of ids) {
      const t = await db.get("tracks", id);
      if (t) out.push(playable(withCover(t)));
    }
    return out;
  }

  // Lo que necesita el reproductor para tocar una canción de la biblioteca.
  function playable(t) {
    return {
      id: t.id,
      local: true,
      title: t.title,
      artist: t.artist,
      album: t.album,
      cover: t.coverUrl,
      getUrl: async () => {
        if (t.kind === "saved") {
          const blob = await db.get("audio", t.id);
          if (!blob) throw new Error("missing");
          return URL.createObjectURL(blob);
        }
        const h = handles.current.get(t.id);
        if (!h) throw new Error("missing");
        return URL.createObjectURL(await h.getFile());
      },
    };
  }

  return {
    ready, tracks, playlists, history, folder, busy, notice, error, usage,
    recordJob, removeHistory, clearHistory, exportBackup, importBackup, playablesFor,
    importFiles, saveItems, connectFolder, reconnectFolder, rescan, forgetFolder,
    removeTrack, toggleFavorite, createPlaylist, renamePlaylist, addToPlaylist, removeFromPlaylist, deletePlaylist,
    playable, clearNotice: () => { setNotice(""); setError(""); },
  };
}
