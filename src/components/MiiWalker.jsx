import { useEffect, useRef, useState } from "react";
import MiiFace from "./mii/MiiFace";
import { FACES } from "./mii/faces";
import { BOX, LAYERS, layer, origin } from "./mii/rig";

// El Mii de Jaz (su Mii original de Tomodachi Life) paseando por la cima de la colina.
// Está armado por partes (piernas, brazos, cabeza y manzana, ver mii/rig.js) y la cara se
// dibuja aparte, así que puede caminar de verdad y cambiar de expresión.
// Tiene su rutina: camina, se detiene a mirar, piensa, tararea, suspira, se queda dormida...
// Sigue el cursor con la mirada y reacciona a lo que pasa en el sistema:
//  - con música baila (varios pasos) y le salen notas al ritmo del bajo de la canción;
//  - al empezar una descarga se emociona y espera; con cada canción que llega salta de alegría;
//  - si algo falla se pone triste; si le hacen clic se pone contenta (o se enoja si es mucho).

const SPEED = 26; // px por segundo
const TASKBAR = 30;
const CANCEL = Symbol("cancel");
const NOTES = ["♪", "♫", "♬", "♩"];
const NOTE_COLORS = ["#ff3b8d", "#8b5cf6", "#f59e0b", "#e11d48", "#0ea5e9"];
const DANCES = ["dance", "dance-sway", "dance-hop", "dance-disco", "dance-shimmy", "dance-spin", "groove"];
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// Margen del lienzo, en unidades del Mii (1068 de alto).
const PAD = { top: 360, side: 150, bottom: 12 };
const CANVAS = { w: BOX.w + PAD.side * 2, h: BOX.h + PAD.top + PAD.bottom };
const isDance = (a) => a.startsWith("dance") || a === "groove";

// Altura del suelo en la pantalla para una x, según el fondo (cubre la pantalla como "cover").
function groundY(x, W, H, ground) {
  const floor = H - TASKBAR - 6;
  if (!ground) return floor - H * 0.08;
  const [iw, ih] = ground.size;
  const s = Math.max(W / iw, H / ih);
  const dw = iw * s;
  const dh = ih * s;
  const ox = (W - dw) / 2;
  const oy = (H - dh) / 2;
  const p = ground.points;
  const f = clamp((x - ox) / dw, 0, 1) * (p.length - 1);
  const i = Math.min(Math.floor(f), p.length - 2);
  const v = p[i] + (p[i + 1] - p[i]) * (f - i);
  return Math.min(oy + (v + ground.depth) * dh, floor);
}

// activity: { processing, files, status, error, saved, playing, loading, track }
export default function MiiWalker({ ground, activity = {}, getAnalyser }) {
  const ref = useRef(null);
  const fxRef = useRef(null);
  const [act, setAct] = useState("idle");
  const [face, setFace] = useState(FACES.neutral);
  const [emote, setEmote] = useState(null);
  const [blink, setBlink] = useState(false);
  const groundRef = useRef(ground);
  const actRef = useRef(activity);
  const analyserRef = useRef(getAnalyser);
  const brain = useRef(null);

  useEffect(() => {
    groundRef.current = ground;
    analyserRef.current = getAnalyser;
  }, [ground, getAnalyser]);

  // ── Reacciona a lo que pasa (descargas, reproductor). No reacciona al estado inicial. ──
  const prev = useRef(null);
  const { processing, files = 0, status = "", error = "", saved = "", playing, loading, track } = activity;
  useEffect(() => {
    actRef.current = { processing, playing, loading };
    const p = prev.current;
    prev.current = { processing, files, status, error, saved, playing, loading, track };
    const b = brain.current;
    if (!p || !b) return;
    if (status !== p.status && status === "done" && files > 0) b.react("done");
    else if (status !== p.status && status === "error") b.react("oops");
    else if (status !== p.status && status === "cancelled") b.react("sigh");
    else if (files > p.files) b.react("song");
    else if (processing && !p.processing) b.react("start");
    else if (error && error !== p.error) b.react("oops");
    else if (saved && saved !== p.saved) b.react("saved");
    else if (playing && !p.playing) b.react(p.track && track !== p.track ? "next" : "play");
    else if (!playing && p.playing) {
      b.hold(); // deja de bailar al tiro y se queda quieta un momento
      b.later("pause", 700); // si es solo un cambio de canción, no cuenta
    }
    else if (loading !== p.loading) b.interrupt();
  }, [processing, files, status, error, saved, playing, loading, track]);

  // Parpadeo, a su ritmo y a veces doble.
  useEffect(() => {
    let id;
    const loop = () => {
      id = setTimeout(() => {
        setBlink(true);
        const twice = Math.random() < 0.2;
        id = setTimeout(() => {
          setBlink(false);
          if (twice) id = setTimeout(() => { setBlink(true); id = setTimeout(() => { setBlink(false); loop(); }, 120); }, 160);
          else loop();
        }, 130);
      }, rand(2200, 5200));
    };
    loop();
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const el = ref.current;
    const fx = fxRef.current;
    const parent = el.parentElement;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const st = {
      x: 0, dir: 1, walking: false, speed: 1, look: null, pointer: null, lx: 0, ly: 0, tilt: 0,
      W: 0, H: 0, w: 0, h: 0, target: null, dancing: false, beat: 0, avg: 0, lastNote: 0, freq: null,
    };
    let alive = true;
    let emoteTimer;
    let laterTimer;
    let emoteN = 0;

    // ── Esperas que se pueden cortar (clic, música, descargas) ──
    const pending = new Set();
    const wait = (ms) =>
      new Promise((resolve, reject) => {
        const p = {};
        const id = setTimeout(() => { pending.delete(p); resolve(); }, ms);
        p.cancel = () => { clearTimeout(id); reject(CANCEL); };
        pending.add(p);
      });
    const interrupt = () => {
      for (const p of pending) p.cancel();
      pending.clear();
    };

    function show({ act: a, face: f, emote: e, look }) {
      if (a) { setAct(a); st.dancing = isDance(a); }
      if (f) setFace(FACES[f]);
      if (look !== undefined) st.look = look;
      if (e !== undefined) {
        clearTimeout(emoteTimer);
        setEmote(e ? { glyph: e, id: ++emoteN } : null);
        if (e) emoteTimer = setTimeout(() => setEmote(null), 1900);
      }
    }

    // Notitas (y estrellas) que salen flotando de la cabeza.
    function spawn(glyph = pick(NOTES), spread = 1) {
      if (still || !fx || fx.childElementCount > 16) return;
      const n = document.createElement("span");
      n.className = "mii-note";
      n.textContent = glyph;
      const side = Math.random() < 0.5 ? -1 : 1;
      n.style.setProperty("--dx", `${(side * rand(18, 46) * spread).toFixed(0)}px`);
      n.style.setProperty("--dy", `${(-rand(36, 70) * spread).toFixed(0)}px`);
      n.style.setProperty("--r", `${(side * rand(8, 25)).toFixed(0)}deg`);
      n.style.color = pick(NOTE_COLORS);
      n.style.fontSize = `${rand(14, 21).toFixed(0)}px`;
      n.addEventListener("animationend", () => n.remove());
      fx.appendChild(n);
    }
    function burst(glyphs, count = 8) {
      for (let i = 0; i < count; i++) setTimeout(() => spawn(pick(glyphs), 1.3), i * 70);
    }

    const minX = () => (st.W > 600 ? 130 : 96) + st.w / 2;
    const maxX = () => st.W - 20 - st.w / 2;
    const inward = () => (st.x <= minX() + 40 ? 1 : st.x >= maxX() - 40 ? -1 : Math.random() < 0.5 ? -1 : 1);

    // ── Que se vea: si una ventana la tapa, corre a un lugar libre de la colina ──
    function windows() {
      return [...document.querySelectorAll(".xp-window:not(.is-minimized)")].map((w) => w.getBoundingClientRect());
    }
    function covered(x, rects) {
      const y = groundY(x, st.W, st.H, groundRef.current);
      const l = x - st.w / 2, r = x + st.w / 2, t = y - st.h;
      const area = st.w * st.h;
      return rects.some((w) => Math.max(0, Math.min(r, w.right) - Math.max(l, w.left)) * Math.max(0, Math.min(y, w.bottom) - Math.max(t, w.top)) > area * 0.3);
    }
    async function comeOut() {
      const rects = windows();
      if (!rects.length || !covered(st.x, rects)) return;
      let best = null;
      for (let x = minX(); x <= maxX(); x += 8) {
        if (!covered(x, rects) && (best == null || Math.abs(x - st.x) < Math.abs(best - st.x))) best = x;
      }
      if (best == null) return; // no hay hueco (pantalla chica): se queda
      // Un poco más allá del borde de la ventana, para que se vea entera.
      best = clamp(best + Math.sign(best - st.x) * st.w * 0.6, minX(), maxX());
      show({ act: "walk", face: "surprised", look: { x: Math.sign(best - st.x), y: 0 } });
      st.target = best;
      try {
        for (let i = 0; i < 80 && st.target != null; i++) await wait(100);
      } finally {
        st.target = null;
      }
      show({ act: "idle", face: "smile", look: null });
    }

    // ── Lo que puede hacer cuando no camina ──
    const ACTIONS = [
      [3, async function lookAround() {
        show({ act: "idle", face: "neutral" });
        show({ look: { x: -1, y: 0.1 } }); await wait(rand(700, 1100));
        show({ look: { x: 1, y: 0.1 } }); await wait(rand(700, 1100));
        show({ look: null, face: Math.random() < 0.4 ? "smile" : "neutral" }); await wait(800);
      }],
      [2, async function think() {
        show({ act: "think", face: "think", emote: "?", look: { x: 0.7, y: -1 } }); await wait(rand(2000, 3000));
        if (Math.random() < 0.5) { show({ face: "surprised", emote: "!", look: { x: 0, y: 0 } }); await wait(700); show({ act: "jump", face: "happy" }); await wait(1200); }
        show({ look: null });
      }],
      [2, async function hum() {
        show({ act: "hum", face: "hum", emote: "♪", look: null }); spawn(); await wait(1800);
        show({ emote: "♫" }); spawn(); await wait(1800);
      }],
      [1.5, async function sigh() {
        show({ act: "sigh", face: "sigh", emote: "…", look: { x: 0, y: 0.6 } }); await wait(2400);
        show({ look: null });
      }],
      [1.5, async function jump() {
        show({ act: "jump", face: "happy", emote: pick(["✿", "♪", "★"]), look: null }); await wait(1800);
      }],
      [1.2, async function giggle() {
        show({ act: "giggle", face: "happy", look: null }); await wait(1500);
      }],
      [1, async function wave() {
        show({ act: "wave", face: "smile", look: { x: 0, y: 0 } }); await wait(2200);
        show({ look: null });
      }],
      [0.8, async function grumpy() {
        show({ act: "stomp", face: "grumpy", emote: "💢", look: { x: 0, y: 0.3 } }); await wait(1600);
        show({ act: "idle", face: "neutral", look: null }); await wait(600);
      }],
      [0.7, async function nap() {
        show({ act: "sleep", face: "sleepy", emote: "z", look: { x: 0, y: 0.5 } });
        for (let i = 0; i < 4; i++) { await wait(2000); show({ emote: i % 2 ? "z" : "Z" }); }
        show({ act: "jump", face: "surprised", emote: "!", look: { x: 0, y: 0 } }); await wait(700);
        show({ act: "idle", face: "neutral", look: null }); await wait(600);
      }],
    ];
    const totalWeight = ACTIONS.reduce((s, [w]) => s + w, 0);
    function pickAction() {
      let r = Math.random() * totalWeight;
      for (const [w, fn] of ACTIONS) if ((r -= w) <= 0) return fn;
      return ACTIONS[0][1];
    }

    async function walk(ms = rand(3500, 9000), speed = 1) {
      st.dir = st.x <= minX() + 40 || st.x >= maxX() - 40 || Math.random() < 0.4 ? inward() : st.dir;
      show({ act: "walk", face: Math.random() < 0.35 ? "smile" : "neutral", look: { x: st.dir * 0.6, y: 0.1 } });
      if (Math.random() < 0.2) show({ emote: "♪" });
      st.walking = !still;
      st.speed = speed;
      try {
        await wait(ms);
      } finally {
        st.walking = false;
        st.speed = 1;
      }
      show({ act: "idle", look: null });
      await wait(rand(500, 1400));
    }

    // Con música: se detiene a bailar, cambia de paso cada tanto y a ratos avanza bailando.
    async function dance() {
      let move = "dance";
      show({ act: "dance", face: "sing", emote: "♪", look: { x: 0, y: -0.2 } });
      await wait(rand(3000, 4500));
      while (actRef.current.playing) {
        await comeOut(); // si se metió detrás de una ventana bailando, vuelve a salir
        let next = pick(DANCES);
        while (next === move) next = pick(DANCES);
        move = next;
        if (move === "groove") {
          st.dir = inward();
          show({ act: "groove", face: "happy", look: { x: st.dir * 0.6, y: -0.1 } });
          st.walking = !still;
          st.speed = 0.7;
          try { await wait(rand(1800, 3000)); } finally { st.walking = false; st.speed = 1; }
        } else if (move === "dance-spin") {
          show({ act: move, face: "happy", emote: Math.random() < 0.5 ? "★" : undefined, look: { x: 0, y: 0 } });
          await wait(1600);
        } else {
          show({
            act: move,
            face: pick(["sing", "happy", "hum", "sing", "smile"]),
            emote: Math.random() < 0.35 ? pick(["♪", "♫"]) : undefined,
            look: Math.random() < 0.5 ? { x: 0, y: -0.2 } : null,
          });
          await wait(rand(3000, 5200));
        }
      }
      show({ act: "idle", face: "smile", look: null });
      await wait(800);
    }

    // Mientras baja una tanda o carga una canción: espera inquieta.
    async function waitForIt() {
      const r = Math.random();
      if (r < 0.4) { show({ act: "tap", face: "neutral", emote: "⏳", look: { x: -0.6, y: 0.2 } }); await wait(rand(2200, 3200)); }
      else if (r < 0.65) { show({ act: "think", face: "think", emote: "…", look: { x: -0.4, y: -0.8 } }); await wait(2200); }
      else if (r < 0.85) { show({ act: "hum", face: "hum", emote: "♪" }); spawn(); await wait(2200); }
      else await walk(rand(2000, 3500));
      show({ act: "idle", look: null });
    }

    // Reacciones a lo que pasa en el sistema.
    const REACTIONS = {
      start: async () => { // empezó una descarga
        show({ act: "surprise", face: "surprised", emote: "!", look: { x: 0, y: 0 } }); await wait(500);
        show({ act: "jump", face: "happy", emote: "★" }); burst(["★", "✦"], 4); await wait(1000);
      },
      song: async () => { // llegó una canción a la tanda
        show({ act: "jump", face: "happy", emote: "♪", look: null }); burst(NOTES, 6); await wait(1800);
        show({ act: "idle", face: "smile" }); await wait(500);
      },
      done: async () => { // terminó la tanda
        show({ act: "jump", face: "love", emote: "✿", look: { x: 0, y: 0 } }); burst(["★", "✿", "♪", "❤", "♫"], 12); await wait(1800);
        show({ act: "giggle", face: "happy", emote: "❤" }); await wait(1200);
        show({ act: "idle", face: "smile", look: null }); await wait(800);
      },
      saved: async () => { // se guardó en el dispositivo
        show({ act: "jump", face: "happy", emote: "❤" }); await wait(900);
        show({ act: "idle", face: "smile" }); await wait(600);
      },
      oops: async () => { // algo falló
        show({ act: "surprise", face: "surprised", emote: "!" }); await wait(450);
        show({ act: "sigh", face: "sigh", emote: "💧", look: { x: 0, y: 0.6 } }); await wait(2400);
        show({ act: "idle", face: "neutral", look: null }); await wait(500);
      },
      sigh: async () => { // la cancelaron
        show({ act: "sigh", face: "sigh", emote: "…", look: { x: 0, y: 0.6 } }); await wait(2000);
        show({ act: "idle", face: "neutral", look: null });
      },
      play: async () => { // empezó la música
        show({ act: "surprise", face: "surprised", emote: "♪", look: { x: 0, y: 0 } }); spawn(); await wait(500);
        show({ act: "jump", face: "sing" }); burst(NOTES, 4); await wait(900);
      },
      next: async () => { // cambió de canción
        show({ act: "dance-spin", face: "happy", emote: "♫" }); spawn(); await wait(1600);
      },
      pause: async () => { // paró la música: "¿eh?"
        show({ act: "idle", face: "think", emote: "?", look: { x: -0.8, y: 0.2 } }); await wait(1300);
        show({ face: "neutral", look: null }); await wait(500);
      },
    };
    function react(name) {
      clearTimeout(laterTimer);
      brain.current.reaction = REACTIONS[name];
      interrupt();
    }
    function later(name, ms) {
      clearTimeout(laterTimer);
      laterTimer = setTimeout(() => {
        const a = actRef.current;
        if (!a.playing && !a.loading) react(name);
      }, ms);
    }

    // Clic: se asusta y se pone contenta. Si la molestan mucho, se enoja.
    const clicks = [];
    function onPoke(e) {
      e.stopPropagation();
      const now = performance.now();
      clicks.push(now);
      while (clicks.length && now - clicks[0] > 3000) clicks.shift();
      const annoyed = clicks.length >= 4;
      brain.current.reaction = annoyed
        ? async () => {
            show({ act: "stomp", face: "grumpy", emote: "💢", look: { x: 0, y: 0 } }); await wait(1700);
            show({ act: "idle", face: "neutral", look: null }); await wait(900);
          }
        : async () => {
            show({ act: "surprise", face: "surprised", emote: "!", look: { x: 0, y: 0 } }); await wait(500);
            show({ act: "jump", face: "love", emote: "❤" }); await wait(1400);
            show({ act: "idle", face: "smile", look: null }); await wait(1500);
          };
      interrupt();
    }
    const hit = el.querySelector(".mii-hit");
    hit.addEventListener("pointerdown", onPoke);

    const holdReaction = async () => { show({ act: "idle", look: null }); await wait(900); };
    function hold() {
      brain.current.reaction = holdReaction;
      interrupt();
    }

    brain.current = { interrupt, react, later, hold, reaction: null };

    async function life() {
      await wait(rand(600, 1500)).catch(() => {});
      while (alive) {
        try {
          const b = brain.current;
          const a = actRef.current;
          if (b.reaction) { const r = b.reaction; b.reaction = null; if (r !== holdReaction) await comeOut(); await r(); }
          else if (a.playing) { await comeOut(); await dance(); }
          else if (a.processing || a.loading) { await comeOut(); await waitForIt(); }
          else if (Math.random() < 0.55) await walk();
          else await pickAction()();
        } catch (err) {
          if (err !== CANCEL) throw err;
        }
      }
    }

    // ── Movimiento, mirada y ritmo, cuadro a cuadro ──
    function measure() {
      st.W = parent.clientWidth;
      st.H = parent.clientHeight;
      st.w = el.offsetWidth;
      st.h = el.offsetHeight;
      st.x = clamp(st.x || rand(minX(), Math.max(minX(), maxX())), minX(), Math.max(minX(), maxX()));
    }
    measure();

    function onPointer(e) {
      if (e.pointerType === "touch") return;
      st.pointer = { x: e.clientX, y: e.clientY };
    }

    // Golpe de bajo de la canción (del analizador del reproductor): la hace rebotar y
    // suelta una nota. Sin analizador, sigue un pulso fijo de 120 bpm.
    function rhythm(now, dt) {
      if (!st.dancing) { st.beat = Math.max(0, st.beat - dt * 4); return; }
      const analyser = analyserRef.current?.();
      let hitBeat = false;
      if (analyser) {
        if (!st.freq || st.freq.length !== analyser.frequencyBinCount) st.freq = new Uint8Array(analyser.frequencyBinCount);
        analyser.getByteFrequencyData(st.freq);
        let bass = 0;
        for (let i = 1; i <= 6; i++) bass += st.freq[i];
        bass /= 6 * 255;
        const onset = bass - st.avg;
        st.avg += (bass - st.avg) * Math.min(1, dt * 1.6);
        st.beat = Math.max(st.beat - dt * 4, clamp(onset * 5, 0, 1));
        hitBeat = onset > 0.07 && now - st.lastNote > 300;
      } else {
        const phase = (now / 500) % 1;
        st.beat = Math.max(0, 1 - phase * 3);
        hitBeat = now - st.lastNote > 500;
      }
      if (hitBeat || now - st.lastNote > 1400) { st.lastNote = now; spawn(); }
    }

    let raf;
    let last = performance.now();
    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (st.target != null) {
        // Corriendo hacia un lugar donde se vea (fuera de las ventanas).
        const d = st.target - st.x;
        const stepX = SPEED * 4.5 * dt;
        if (Math.abs(d) <= stepX) { st.x = st.target; st.target = null; }
        else { st.dir = Math.sign(d); st.x += st.dir * stepX; }
      } else if (st.walking) {
        st.x += st.dir * SPEED * st.speed * dt;
        if (st.x <= minX() || st.x >= maxX()) {
          st.x = clamp(st.x, minX(), maxX());
          st.dir *= -1;
          st.look = { x: st.dir * 0.6, y: 0.1 };
        }
      }
      const g = groundRef.current;
      const y = groundY(st.x, st.W, st.H, g);
      const slope = (groundY(st.x + 12, st.W, st.H, g) - groundY(st.x - 12, st.W, st.H, g)) / 24;
      const moving = st.walking || st.target != null;
      const lean = (Math.atan(slope) * 180) / Math.PI * 0.6 + (moving ? st.dir * (st.target != null ? 5 : 2.5) : 0);
      st.tilt += (lean - st.tilt) * Math.min(1, dt * 6);

      // Mira a donde le toca; si no, sigue el cursor.
      let tx = 0;
      let ty = 0;
      if (st.look) { tx = st.look.x; ty = st.look.y; }
      else if (st.pointer) {
        const hy = y - st.h * 0.72;
        const dx = st.pointer.x - st.x;
        const dy = st.pointer.y - hy;
        if (Math.hypot(dx, dy) < 700) { tx = clamp(dx / 260, -1, 1); ty = clamp(dy / 260, -1, 1); }
      }
      st.lx += (tx - st.lx) * Math.min(1, dt * 10);
      st.ly += (ty - st.ly) * Math.min(1, dt * 10);
      rhythm(now, dt);

      el.style.transform = `translate3d(${(st.x - st.w / 2).toFixed(1)}px, ${(y - st.h).toFixed(1)}px, 0) rotate(${st.tilt.toFixed(2)}deg)`;
      el.style.setProperty("--lx", st.lx.toFixed(3));
      el.style.setProperty("--ly", st.ly.toFixed(3));
      el.style.setProperty("--beat", st.beat.toFixed(3));
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    life();

    const ro = new ResizeObserver(measure);
    ro.observe(parent);
    ro.observe(el);
    window.addEventListener("pointermove", onPointer, { passive: true });
    return () => {
      alive = false;
      interrupt();
      cancelAnimationFrame(raf);
      clearTimeout(emoteTimer);
      clearTimeout(laterTimer);
      ro.disconnect();
      hit.removeEventListener("pointerdown", onPoke);
      window.removeEventListener("pointermove", onPointer);
    };
  }, []);

  const img = (name) => <image href={layer(name)} width={BOX.w} height={BOX.h} />;

  return (
    <div ref={ref} className="mii" data-act={act} aria-hidden="true">
      <span className="mii-shadow" />
      <span ref={fxRef} className="mii-fx" />
      {emote && (
        <span key={emote.id} className="mii-emote">
          {emote.glyph}
        </span>
      )}
      {/* Lienzo con margen (arriba y a los lados) para saltos y brazos arriba: así nada se corta,
          sin depender de "overflow: visible" (Safari recorta el SVG). Adentro va el Mii a su medida. */}
      <svg className="mii-svg" viewBox={`0 0 ${CANVAS.w} ${CANVAS.h}`}>
        <svg x={PAD.side} y={PAD.top} width={BOX.w} height={BOX.h} viewBox={`0 0 ${BOX.w} ${BOX.h}`} overflow="visible">
        <g className="mii-body" style={{ transformOrigin: origin("root") }}>
          <g className="mii-leg-l" style={{ transformOrigin: origin("legL") }}>{img("pierna-i")}</g>
          <g className="mii-leg-r" style={{ transformOrigin: origin("legR") }}>{img("pierna-d")}</g>
          {img("torso")}
          <g className="mii-arm-l" style={{ transformOrigin: origin("armL") }}>{img("brazo-i")}</g>
          <g className="mii-arm-r" style={{ transformOrigin: origin("armR") }}>{img("brazo-d")}</g>
          <g className="mii-head" style={{ transformOrigin: origin("head") }}>
            {img("cabeza")}
            <g transform="translate(-49 -114)">
              <MiiFace face={face} blink={blink} />
            </g>
            {img("flequillo")}
            <g className="mii-apple" style={{ transformOrigin: origin("apple") }}>{img("manzana")}</g>
          </g>
          <rect className="mii-hit" x="40" y="10" width="321" height="1060" rx="60" />
        </g>
        </svg>
      </svg>
    </div>
  );
}

// Precarga de las capas (para que no aparezca por partes).
LAYERS.forEach((n) => { if (typeof Image !== "undefined") new Image().src = layer(n); });
