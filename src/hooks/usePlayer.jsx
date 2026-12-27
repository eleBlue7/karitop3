import { useCallback, useEffect, useRef, useState } from "react";
import { API } from "../lib/config";

// Reproductor compartido del mini sistema.
// Reproduce los MP3 de la tanda directo desde el servidor (que permite adelantar),
// sin descargarlos. Lo usan la lista del Descargador y la app Reproductor.
// El audio pasa por un AnalyserNode de la Web Audio API para los visualizadores.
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

  filesRef.current = files;

  function audio() {
    if (!audioRef.current) {
      const a = new Audio();
      // Pide el MP3 con CORS para poder analizarlo (el servidor ya lo permite).
      a.crossOrigin = "anonymous";
      a.preload = "metadata";
      a.volume = volume;
      a.addEventListener("timeupdate", () => setTime(a.currentTime));
      a.addEventListener("durationchange", () => setDuration(Number.isFinite(a.duration) ? a.duration : 0));
      a.addEventListener("playing", () => { setPlaying(true); setLoading(false); });
      a.addEventListener("pause", () => setPlaying(false));
      a.addEventListener("waiting", () => setLoading(true));
      a.addEventListener("error", () => {
        if (!a.getAttribute("src")) return;
        setPlaying(false);
        setLoading(false);
        setError("No pude reproducir esa canción. Puede que ya haya expirado.");
      });
      a.addEventListener("ended", () => {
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

  function load(file) {
    const a = audio();
    connect();
    a.dataset.id = file.id;
    a.src = `${API}${file.downloadPath}`;
    setCurrent(file.id);
    setTime(0);
    setDuration(0);
    setError("");
    setLoading(true);
    a.play().catch(() => setLoading(false));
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
    a.pause();
    a.removeAttribute("src");
    a.load();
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
    graph.current?.ctx.close().catch(() => {});
  }, []);

  const currentFile = files.find((f) => f.id === current) || null;
  // Estable entre renders: el visualizador no reinicia su animación.
  const getAnalyser = useCallback(() => graph.current?.analyser || null, []);

  return {
    files, current, currentFile, playing, loading, time, duration, volume, error,
    toggle, next, prev, seek, halt, setVolume, getAnalyser,
  };
}

export function formatTime(s) {
  if (!Number.isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
}
