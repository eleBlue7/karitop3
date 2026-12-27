import { useEffect, useState } from "react";
import DraggableWindow from "../components/DraggableWindow";
import { ESCRITO } from "./escrito/contenido";

// Fecha del último commit, puesta por vite.config.js al compilar.
// eslint-disable-next-line no-undef
const LAST_UPDATE = new Date(typeof __LAST_UPDATE__ !== "undefined" ? __LAST_UPDATE__ : Date.now());

// Hora local de quien mira la página (Jaz la ve con la hora de México).
const fmtNow = new Intl.DateTimeFormat("es-MX", {
  weekday: "long", day: "numeric", month: "long", year: "numeric",
  hour: "2-digit", minute: "2-digit", second: "2-digit",
});
const fmtUpdate = new Intl.DateTimeFormat("es-MX", {
  day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
});
const rtf = new Intl.RelativeTimeFormat("es", { numeric: "auto" });

// "hace 5 minutos", "ayer", "hace 3 semanas"…
function timeAgo(date, now) {
  let v = (date - now) / 1000;
  for (const [size, unit] of [[60, "second"], [60, "minute"], [24, "hour"], [7, "day"], [4.35, "week"], [12, "month"]]) {
    if (Math.abs(v) < size) return rtf.format(Math.round(v), unit);
    v /= size;
  }
  return rtf.format(Math.round(v), "year");
}

// Reloj en vivo + última actualización del sitio.
function Fechas() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <span className="fl-now">
        <span className="fl-dot" aria-hidden="true" />
        {fmtNow.format(now).replace(/^./, (c) => c.toUpperCase())}
      </span>
      <span title={fmtUpdate.format(LAST_UPDATE)}>
        ✎ última actualización: {fmtUpdate.format(LAST_UPDATE)} · {timeAgo(LAST_UPDATE, now)}
      </span>
    </>
  );
}

// Destellos fijos sobre el fondo (posición y retraso de cada uno).
const SPARKLES = [
  [6, 12, 0], [88, 8, 0.7], [18, 46, 1.4], [94, 38, 0.3], [4, 78, 1.1],
  [72, 22, 1.8], [52, 6, 0.9], [84, 70, 0.5], [30, 90, 1.6], [62, 94, 0.2],
];

// Un gif, o un recuadro brillante si todavía no hay (o no carga).
function Gif({ src, big }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <div className={`fl-gif fl-gif-empty${big ? " is-big" : ""}`}>
        <span>✧ gif aquí ✧</span>
      </div>
    );
  }
  return (
    <img
      className={`fl-gif${big ? " is-big" : ""}`}
      src={src}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
    />
  );
}

// App "Escrito": una página estilo fotolog, con glitter y estética Y2K.
// El texto y los gifs se editan en src/apps/escrito/contenido.js.
export default function Escrito({ windowProps }) {
  const e = ESCRITO;
  return (
    <DraggableWindow {...windowProps}>
      <article className="fotolog">
        <div className="fl-sparkles" aria-hidden="true">
          {SPARKLES.map(([x, y, d], i) => (
            <span key={i} style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }}>✦</span>
          ))}
        </div>

        <header className="fl-header">
          <span className="fl-logo">hola</span>
          <span className="fl-user">/{e.usuario}</span>
        </header>

        <div className="fl-marquee" aria-hidden="true">
          <span>{e.marquesina} {e.marquesina} </span>
        </div>

        <div className="fl-layout">
          <div className="fl-main">
            <div className="fl-photo">
              <Gif src={e.gifPrincipal} big />
            </div>

            <h1 className="fl-title glitter-text">{e.titulo}</h1>
            <p className="fl-meta">
              <Fechas />
              {e.estado && <span>{e.estado}</span>}
            </p>

            <div className="fl-text">
              {e.parrafos.map((p, i) => <p key={i}>{p}</p>)}
            </div>

            {e.gifs.length > 0 && (
              <div className="fl-gifs">
                {e.gifs.map((src, i) => <Gif key={i} src={src} />)}
              </div>
            )}

            <p className="fl-firma glitter-text">{e.firma}</p>
          </div>

          <aside className="fl-side" aria-label="Botoncitos">
            {e.blinkies.map((b, i) => (
              <span key={i} className="fl-blinkie" style={{ "--d": `${i * 0.35}s`, "--h": `${(i * 70) % 360}deg` }}>
                {b}
              </span>
            ))}
          </aside>
        </div>
      </article>
    </DraggableWindow>
  );
}
