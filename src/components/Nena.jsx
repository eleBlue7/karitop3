import { useEffect, useRef, useState } from "react";
import "@fontsource/caveat/600.css"; // letra manuscrita del globo (incluida en el proyecto)

// La Nena: perrita con peluca que pasea de izquierda a derecha, pegada al borde
// inferior de la pantalla (así no se ve que la foto tiene las patitas cortadas).
// Se puede arrastrar, pero solo en horizontal.
// Un solo ciclo con requestAnimationFrame, que se detiene al desmontar.
// Canta: le salen notas musicales de la boca, y el globo puede rotar entre
// varios textos (por ejemplo, fragmentos de canciones).

const DEFAULT_MESSAGE = "oooooommmm te vas a casar con el ele oooooommmm";
const NOTES = ["♪", "♫", "♬", "♩"];

const EDGE = 90; // cerca de un borde, el globo se alinea hacia adentro para no cortarse

function paint(el, st) {
  el.style.transform = `translate3d(${st.x}px, 0, 0)`;
  const edge = st.x < EDGE ? "left" : st.x > st.max - EDGE ? "right" : "";
  if (el.dataset.edge !== edge) el.dataset.edge = edge;
}

function maxX(el) {
  return Math.max(0, window.innerWidth - el.offsetWidth);
}

export default function Nena({
  message = DEFAULT_MESSAGE, // un texto, o una lista de textos que van rotando
  singing = true, // notas musicales saliendo de la boca
  speed = 35, // píxeles por segundo
  src = `${import.meta.env.BASE_URL}assets/nena.webp`,
}) {
  const rootRef = useRef(null);
  const [facingLeft, setFacingLeft] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [line, setLine] = useState(0);
  const lines = (Array.isArray(message) ? message : [message]).filter(Boolean);
  const text = lines.length ? lines[line % lines.length] : "";
  const st = useRef({ max: 0, x: 0, sx: 0, tx: 0, t: 0, dur: 1, left: true, drag: null, next: null });

  function face(left) {
    if (st.current.left !== left) {
      st.current.left = left;
      setFacingLeft(left);
    }
  }

  useEffect(() => {
    const el = rootRef.current;
    const s = st.current;

    // Elige un punto al azar en el ancho de la pantalla.
    s.next = () => {
      s.sx = s.x;
      s.tx = Math.random() * maxX(el);
      s.dur = Math.max(Math.abs(s.tx - s.x) / speed, 5);
      s.t = 0;
      if (Math.abs(s.tx - s.x) > 1) face(s.tx < s.x);
    };

    s.max = maxX(el);
    s.x = s.max * 0.85;
    paint(el, s);

    const onResize = () => {
      s.max = maxX(el);
      s.x = Math.min(s.x, maxX(el));
      paint(el, s);
      if (!s.drag && s.next) s.next();
    };
    window.addEventListener("resize", onResize);

    // Con "reducir movimiento" activado se queda quieta (pero se puede arrastrar).
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      s.next = null;
      return () => window.removeEventListener("resize", onResize);
    }

    let raf;
    let last = performance.now();
    s.next();
    const tick = (now) => {
      const dt = Math.min((now - last) / 1000, 0.1); // sin saltos al volver a la pestaña
      last = now;
      if (!s.drag) {
        s.t += dt;
        const k = Math.min(s.t / s.dur, 1);
        s.x = s.sx + (s.tx - s.sx) * k;
        paint(el, s);
        if (k >= 1) s.next();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      s.next = null;
    };
  }, [speed]);

  function onPointerDown(e) {
    const s = st.current;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    s.drag = { dx: e.clientX - s.x, lastX: e.clientX };
    setDragging(true);
  }

  function onPointerMove(e) {
    const s = st.current;
    if (!s.drag) return;
    s.x = Math.min(Math.max(e.clientX - s.drag.dx, 0), maxX(rootRef.current));
    const delta = e.clientX - s.drag.lastX;
    if (delta > 0.5) face(false);
    if (delta < -0.5) face(true);
    s.drag.lastX = e.clientX;
    paint(rootRef.current, s);
  }

  function onPointerUp() {
    const s = st.current;
    if (!s.drag) return;
    s.drag = null;
    setDragging(false);
    s.next?.(); // retoma el paseo desde donde la soltaron
  }

  return (
    <div
      ref={rootRef}
      className={`nena${dragging ? " is-dragging" : ""}${facingLeft ? "" : " is-right"}`}
      role="img"
      aria-label="Nena, la perrita"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      {text && !dragging && (
        <span
          className="nena-bubble"
          // Cambia de texto justo cuando el globo está invisible (fin de cada ciclo).
          onAnimationIteration={() => setLine((i) => i + 1)}
        >
          {text}
        </span>
      )}
      {singing && !dragging && (
        <span className="nena-notes" aria-hidden="true">
          {NOTES.map((n, i) => (
            <span key={i} className="nena-note" style={{ "--i": i }}>{n}</span>
          ))}
        </span>
      )}
      <div className={`nena-body${facingLeft ? "" : " is-right"}`}>
        <img src={src} alt="" draggable={false} />
      </div>
    </div>
  );
}
