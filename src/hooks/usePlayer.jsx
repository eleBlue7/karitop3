import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { API } from "../lib/config";

// Reproductor compartido del mini sistema. Lo usan la lista del Descargador y la app Reproductor.
// Cada canción se baja completa a la memoria antes de sonar (con porcentaje) y se reproduce
// desde ahí: el servidor pasa por Tailscale Funnel y cada pedido tarda más de un segundo,
// así que transmitirla por pedazos la dejaba pegada. Mientras suena una, se precarga la siguiente.
// El audio pasa por un AnalyserNode de la Web Audio API para los visualizadores.
// Además de la tanda del Descargador puede tocar una cola de "Mi música" (canciones del
// propio aparato: cada una trae getUrl() y no pasa por el servidor).
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
const KEEP = 3; // canciones guardadas en memoria a la vez (anterior, actual y siguiente)

// 0,1 s de silencio en WAV. Se reproduce dentro del clic para "desbloquear" el audio en
// Safari/iPhone, porque la canción real empieza después, cuando termina de bajarse.
function silentWav() {
  const n = 800;
  const v = new DataView(new ArrayBuffer(44 + n));
  const str = (o, t) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF"); v.setUint32(4, 36 + n, true); str(8, "WAVE"); str(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, "data"); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([v], { type: "audio/wav" }));
}

export function usePlayer(files = []) {
  const audioRef = useRef(null);
  const graph = useRef(null); // { ctx, analyser }
  const filesRef = useRef(files); // la tanda del Descargador
  const [queue, setQueueState] = useState(null); // cola de Mi música (null = se toca la tanda)
  const queueRef = useRef(null);
  const [shuffle, setShuffleState] = useState(false);
  const [repeat, setRepeatState] = useState("off"); // "off" | "all" | "one"
  const modes = useRef({ shuffle: false, repeat: "off" });
  const history = useRef([]); // canciones ya tocadas en aleatorio (para "anterior")
  const upNext = useRef(null); // la siguiente elegida al azar (así se precarga la correcta)
  const api = useRef({}); // funciones al día para los controles de la pantalla bloqueada
  const [current, setCurrent] = useState(null); // id de la canción cargada
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.9);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0); // % bajado de la canción que se está cargando
  const cache = useRef(new Map()); // id -> { promise, url, controller, listeners }
  const loadToken = useRef(0); // invalida cargas viejas si se elige otra canción
  const unlocked = useRef(false);

  useLayoutEffect(() => { filesRef.current = files; }, [files]);
  const list = () => queueRef.current || filesRef.current;
  const activeFiles = queue || files;

  function setQueue(q) {
    queueRef.current = q;
    setQueueState(q);
    history.current = [];
    upNext.current = null;
  }

  function audio() {
    if (!audioRef.current) {
      const a = new Audio();
      // Pide el MP3 con CORS para poder analizarlo (el servidor ya lo permite).
      a.crossOrigin = "anonymous";
      a.preload = "auto";
      a.volume = volume;
      // Los eventos del silencio de desbloqueo no cuentan.
      const real = () => !a.dataset.silent;
      a.addEventListener("timeupdate", () => real() && setTime(a.currentTime));
      a.addEventListener("durationchange", () => real() && setDuration(Number.isFinite(a.duration) ? a.duration : 0));
      a.addEventListener("playing", () => { if (real()) { setPlaying(true); setLoading(false); } });
      a.addEventListener("pause", () => real() && setPlaying(false));
      a.addEventListener("error", () => {
        if (!a.getAttribute("src") || !real()) return;
        setPlaying(false);
        setLoading(false);
        setError(queueRef.current
          ? "No pude reproducir esa canción. Puede que el navegador no entienda ese formato."
          : "No pude reproducir esa canción. Puede que ya haya expirado.");
      });
      a.addEventListener("ended", () => {
        if (!real()) return;
        if (!step(1, true)) { setPlaying(false); setTime(0); a.currentTime = 0; }
      });
      audioRef.current = a;
      setupMediaSession(a);
    }
    return audioRef.current;
  }

  // Conecta el audio al analizador. Se llama desde un clic (el navegador lo exige).
  function connect() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!graph.current) {
      try {
        const ctx = new Ctx();
        const source = ctx.createMediaElementSource(audio());
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048;
        analyser.smoothingTimeConstant = 0.78;
        source.connect(analyser);
        analyser.connect(ctx.destination);
        graph.current = { ctx, analyser };
      } catch {
        return;
      }
    }
    if (graph.current.ctx.state === "suspended") graph.current.ctx.resume().catch(() => {});
  }

  // Baja una canción completa a la memoria. Si ya está (o se está bajando), reusa esa descarga.
  function fetchTrack(file, onProgress) {
    const c = cache.current;
    let entry = c.get(file.id);
    if (entry) {
      if (onProgress) entry.listeners.add(onProgress);
      return entry.promise;
    }
    const controller = new AbortController();
    entry = { url: null, controller, listeners: new Set(onProgress ? [onProgress] : []) };
    entry.promise = (async () => {
      if (file.getUrl) {
        // Canción del aparato: se abre al tiro, sin descarga.
        entry.url = await file.getUrl();
        return entry.url;
      }
      const res = await fetch(`${API}${file.downloadPath}`, { signal: controller.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const total = Number(res.headers.get("content-length")) || file.size || 0;
      let blob;
      const reader = res.body?.getReader?.();
      if (!reader) {
        blob = await res.blob();
      } else {
        const chunks = [];
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          received += value.length;
          if (total) entry.listeners.forEach((fn) => fn(Math.min(1, received / total)));
        }
        blob = new Blob(chunks, { type: "audio/mpeg" });
      }
      entry.url = URL.createObjectURL(blob);
      return entry.url;
    })();
    entry.promise.catch(() => {
      if (c.get(file.id) === entry) c.delete(file.id); // así se puede reintentar
    });
    c.set(file.id, entry);
    return entry.promise;
  }

  // Deja en memoria solo la anterior, la actual y la siguiente.
  function prune(keepIds) {
    for (const [id, entry] of cache.current) {
      if (keepIds.includes(id) || cache.current.size <= KEEP) continue;
      entry.controller.abort();
      if (entry.url) URL.revokeObjectURL(entry.url);
      cache.current.delete(id);
    }
  }

  function clearCache() {
    for (const entry of cache.current.values()) {
      entry.controller.abort();
      if (entry.url) URL.revokeObjectURL(entry.url);
    }
    cache.current.clear();
  }

  // Cuál viene después de la posición i (según aleatorio y repetir). No cambia nada.
  function pickNext(i) {
    const l = list();
    if (!l.length) return null;
    if (modes.current.shuffle) {
      if (upNext.current && l.some((f) => f.id === upNext.current.id) && upNext.current.id !== l[i]?.id) return upNext.current;
      if (l.length === 1) return modes.current.repeat === "off" ? null : l[0];
      const played = new Set([...history.current, l[i]?.id]);
      let pool = l.filter((f) => !played.has(f.id));
      if (!pool.length) {
        if (modes.current.repeat === "off") return null;
        pool = l.filter((f) => f.id !== l[i]?.id); // vuelta nueva
      }
      upNext.current = pick(pool);
      return upNext.current;
    }
    return l[i + 1] || (modes.current.repeat === "all" ? l[0] : null);
  }

  function prefetchAround(file) {
    const l = list();
    const i = l.findIndex((f) => f.id === file.id);
    const next = pickNext(i);
    prune([l[i - 1]?.id, file.id, next?.id].filter(Boolean));
    if (next && !next.getUrl) fetchTrack(next).catch(() => {});
  }

  function load(file) {
    const a = audio();
    connect();
    // Primer clic: desbloquea el audio con un silencio mientras baja la canción.
    if (!unlocked.current) {
      unlocked.current = true;
      a.dataset.silent = "1";
      a.src = silentWav();
      a.play().catch(() => {});
    } else {
      a.pause();
    }
    const token = ++loadToken.current;
    a.dataset.id = file.id;
    setCurrent(file.id);
    setTime(0);
    setDuration(0);
    setError("");
    setLoading(true);
    setPlaying(false);
    setProgress(0);
    fetchTrack(file, (p) => token === loadToken.current && setProgress(Math.round(p * 100)))
      .then((url) => {
        if (token !== loadToken.current) return;
        delete a.dataset.silent;
        a.src = url;
        setProgress(100);
        a.play().catch(() => setLoading(false));
        prefetchAround(file);
      })
      .catch((err) => {
        if (token !== loadToken.current || err?.name === "AbortError") return;
        setLoading(false);
        setError(file.getUrl
          ? "No pude abrir esa canción. Puede que se haya borrado o movido de la carpeta."
          : "No pude cargar esa canción. Puede que ya haya expirado o que el servidor esté lento.");
      });
  }

  // Salta a la canción siguiente (dir 1) o anterior (dir -1). Devuelve false si no hay.
  // "auto": terminó sola (ahí cuenta "repetir una").
  function step(dir, auto = false) {
    const l = list();
    const a = audioRef.current;
    const id = a?.dataset.id;
    const i = l.findIndex((f) => f.id === id);
    if (i < 0) return false;
    if (auto && modes.current.repeat === "one") {
      a.currentTime = 0;
      a.play().catch(() => {});
      return true;
    }
    let next;
    if (dir > 0) {
      next = pickNext(i);
      if (next && modes.current.shuffle) history.current.push(id);
    } else if (modes.current.shuffle && history.current.length) {
      const backId = history.current.pop();
      next = l.find((f) => f.id === backId);
    } else {
      next = l[i - 1] || (modes.current.repeat === "all" ? l[l.length - 1] : null);
    }
    upNext.current = null;
    if (!next) return false;
    load(next);
    return true;
  }

  // Play/pausa de una canción; si es otra, cambia a esa.
  function toggle(file) {
    const a = audio();
    // Una canción de la tanda (desde el Descargador) vuelve a tocar la tanda.
    if (file && !file.local && queueRef.current) setQueue(null);
    if (!file) file = list().find((f) => f.id === current) || list()[0];
    if (!file) return;
    if (current !== file.id) return load(file);
    if (loading) return; // todavía se está bajando
    connect();
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  }

  function next() { step(1); }

  // Toca una lista de Mi música desde "file" (o desde una al azar si está en aleatorio).
  function playList(items, file) {
    if (!items?.length) return;
    setQueue(items);
    let start = file || items[0];
    if (!file && modes.current.shuffle) start = pick(items);
    if (start.id === current && audioRef.current?.dataset.id === start.id && !loading) {
      connect();
      audioRef.current.play().catch(() => {});
      return;
    }
    load(start);
  }

  function setShuffle(on) {
    modes.current.shuffle = on;
    upNext.current = null;
    history.current = [];
    setShuffleState(on);
  }

  function cycleRepeat() {
    const r = { off: "all", all: "one", one: "off" }[modes.current.repeat];
    modes.current.repeat = r;
    upNext.current = null;
    setRepeatState(r);
  }

  // Como en Winamp: si ya avanzó unos segundos, vuelve al inicio de la canción.
  function prev() {
    const a = audioRef.current;
    if (a && a.currentTime > 3) a.currentTime = 0;
    else if (!step(-1) && a) a.currentTime = 0;
  }

  function seek(seconds) {
    const a = audioRef.current;
    if (a && Number.isFinite(seconds)) a.currentTime = seconds;
  }

  function setVolume(v) {
    setVolumeState(v);
    if (audioRef.current) audioRef.current.volume = v;
  }

  // Detener: pausa y vuelve al inicio, pero deja la canción cargada.
  function halt() {
    const a = audioRef.current;
    if (!a) return;
    a.pause();
    a.currentTime = 0;
  }

  function unload() {
    const a = audioRef.current;
    if (!a) return;
    loadToken.current++;
    a.pause();
    a.removeAttribute("src");
    a.load();
    clearCache();
    setCurrent(null);
    setPlaying(false);
    setLoading(false);
    setTime(0);
    setDuration(0);
  }

  // Si la canción cargada ya no está en la lista (tanda nueva o borrada), se detiene.
  const currentMissing = current && !activeFiles.some((f) => f.id === current);
  useEffect(() => {
    if (currentMissing) unload();
  }, [currentMissing]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    const a = audioRef.current;
    if (a) { a.pause(); a.removeAttribute("src"); }
    clearCache();
    graph.current?.ctx.close().catch(() => {});
  }, []);

  const currentFile = activeFiles.find((f) => f.id === current) || null;

  // Controles del sistema (pantalla bloqueada, auriculares, teclas multimedia).
  function setupMediaSession(a) {
    const ms = navigator.mediaSession;
    if (!ms) return;
    const on = (action, fn) => { try { ms.setActionHandler(action, fn); } catch { /* no soportado */ } };
    on("play", () => { connect(); a.play().catch(() => {}); });
    on("pause", () => a.pause());
    on("previoustrack", () => api.current.prev?.());
    on("nexttrack", () => api.current.next?.());
    on("seekto", (d) => { if (Number.isFinite(d.seekTime)) a.currentTime = d.seekTime; });
    on("seekbackward", (d) => { a.currentTime = Math.max(0, a.currentTime - (d.seekOffset || 10)); });
    on("seekforward", (d) => { a.currentTime = Math.min(a.duration || 0, a.currentTime + (d.seekOffset || 10)); });
  }
  useEffect(() => { api.current = { next, prev }; });

  const msTitle = currentFile?.title || "";
  const msArtist = currentFile?.artist || "";
  const msAlbum = currentFile?.album || "";
  const msCover = currentFile?.cover || "";
  useEffect(() => {
    const ms = navigator.mediaSession;
    if (!ms || typeof window.MediaMetadata !== "function") return;
    if (!msTitle) { ms.metadata = null; return; }
    const fallback = new URL(`${import.meta.env.BASE_URL}apple-touch-icon.png`, location.href).href;
    ms.metadata = new window.MediaMetadata({
      title: msTitle,
      artist: msArtist || "karitop3",
      album: msAlbum,
      artwork: [{ src: msCover || fallback, sizes: "240x240", type: msCover ? "image/jpeg" : "image/png" }],
    });
  }, [msTitle, msArtist, msAlbum, msCover]);

  useEffect(() => {
    if (navigator.mediaSession) navigator.mediaSession.playbackState = playing ? "playing" : current ? "paused" : "none";
  }, [playing, current]);
  // Estable entre renders: el visualizador no reinicia su animación.
  const getAnalyser = useCallback(() => graph.current?.analyser || null, []);

  return {
    files: activeFiles, source: queue ? "local" : "tanda", current, currentFile, playing, loading, progress,
    time, duration, volume, error, shuffle, repeat,
    toggle, next, prev, seek, halt, setVolume, getAnalyser, playList, setShuffle, cycleRepeat,
  };
}

export function formatTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
