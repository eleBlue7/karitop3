import { useCallback, useEffect, useRef, useState } from "react";
import { API } from "../lib/config";

// Reproductor compartido del mini sistema. Lo usan la lista del Descargador y la app Reproductor.
// Cada canción se baja completa a la memoria antes de sonar (con porcentaje) y se reproduce
// desde ahí: el servidor pasa por Tailscale Funnel y cada pedido tarda más de un segundo,
// así que transmitirla por pedazos la dejaba pegada. Mientras suena una, se precarga la siguiente.
// El audio pasa por un AnalyserNode de la Web Audio API para los visualizadores.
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
  const filesRef = useRef(files);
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

  filesRef.current = files;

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
        setError("No pude reproducir esa canción. Puede que ya haya expirado.");
      });
      a.addEventListener("ended", () => {
        if (!real()) return;
        if (!step(1)) { setPlaying(false); setTime(0); a.currentTime = 0; }
      });
      audioRef.current = a;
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

  function prefetchAround(file) {
    const list = filesRef.current;
    const i = list.findIndex((f) => f.id === file.id);
    const next = list[i + 1];
    prune([list[i - 1]?.id, file.id, next?.id].filter(Boolean));
    if (next) fetchTrack(next).catch(() => {});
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
        setError("No pude cargar esa canción. Puede que ya haya expirado o que el servidor esté lento.");
      });
  }

  // Salta a la canción siguiente (dir 1) o anterior (dir -1). Devuelve false si no hay.
  function step(dir) {
    const list = filesRef.current;
    const id = audioRef.current?.dataset.id;
    const i = list.findIndex((f) => f.id === id);
    const next = list[i + dir];
    if (i < 0 || !next) return false;
    load(next);
    return true;
  }

  // Play/pausa de una canción; si es otra, cambia a esa.
  function toggle(file) {
    const a = audio();
    if (!file) file = filesRef.current.find((f) => f.id === current) || filesRef.current[0];
    if (!file) return;
    if (current !== file.id) return load(file);
    if (loading) return; // todavía se está bajando
    connect();
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  }

  function next() { step(1); }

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
  const currentMissing = current && !files.some((f) => f.id === current);
  useEffect(() => {
    if (currentMissing) unload();
  }, [currentMissing]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => {
    const a = audioRef.current;
    if (a) { a.pause(); a.removeAttribute("src"); }
    clearCache();
    graph.current?.ctx.close().catch(() => {});
  }, []);

  const currentFile = files.find((f) => f.id === current) || null;
  // Estable entre renders: el visualizador no reinicia su animación.
  const getAnalyser = useCallback(() => graph.current?.analyser || null, []);

  return {
    files, current, currentFile, playing, loading, progress, time, duration, volume, error,
    toggle, next, prev, seek, halt, setVolume, getAnalyser,
  };
}

export function formatTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
