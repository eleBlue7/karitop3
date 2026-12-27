import { useEffect, useLayoutEffect, useRef, useState } from "react";

// Glifos blancos de los botones de la barra de título de XP.
const GLYPHS = {
  minimize: <rect x="4" y="10" width="6" height="2.5" />,
  maximize: (
    <path d="M3 3h10v10H3z M3 3h10v3H3z" fillRule="evenodd" fill="none" stroke="currentColor" strokeWidth="1.6" />
  ),
  restore: (
    <path
      d="M5 2.5h8v8M2.5 5.5h8v8h-8zM2.5 5.5h8v2.5h-8z"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
    />
  ),
  close: <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" />,
};

function CaptionButton({ kind, label, onClick, glyph = kind }) {
  return (
    <button type="button" className={`xp-caption xp-caption-${kind}`} aria-label={label} title={label} onClick={onClick}>
      <svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true">
        {GLYPHS[glyph]}
      </svg>
    </button>
  );
}

const TASKBAR_H = 30;
let openCount = 0; // desplaza un poco cada ventana nueva, como en Windows

const EASE_OUT = "cubic-bezier(.2, .8, .2, 1)";
const EASE_IN = "cubic-bezier(.4, 0, 1, 1)";
const POP = [
  { opacity: 0, transform: "scale(.94)" },
  { opacity: 1, transform: "none" },
];
const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Ventana XP flotante sobre el escritorio: barra azul, pestañas opcionales y contenido.
// - Se abre centrada y se arrastra por la barra azul, sin salirse de la pantalla.
// - Clic en cualquier parte la trae al frente (onFocus).
// - Minimizar la esconde (se restaura desde la barra de tareas), maximizar ocupa
//   todo el escritorio y cerrar desmonta la ventana (lo controla App).
export default function DraggableWindow({
  appId, className, title, icon = "音", iconBg, tabs, activeTab, onTab, children,
  minimized, onMinimize, onClose, onFocus, focused, zIndex,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null); // null hasta medir la ventana
  const [maximized, setMaximized] = useState(false);
  // "hidden" va un paso detrás de "minimized": la ventana sigue visible
  // mientras corre la animación de minimizar y recién ahí se esconde.
  const [hidden, setHidden] = useState(minimized);
  const drag = useRef(null);
  const anim = useRef(null); // animación en curso (se cancela al empezar otra)
  const opened = useRef(false);
  const closing = useRef(false);
  const prevMinimized = useRef(minimized);
  const flipFrom = useRef(null); // rectángulo antes de maximizar/restaurar

  // Corre una animación sobre la ventana. Devuelve null si no hay que animar.
  // "keyframes" puede ser una función: se evalúa después de cancelar la
  // animación anterior, así mide la ventana en su lugar real.
  function play(keyframes, options) {
    const el = ref.current;
    anim.current?.cancel();
    anim.current = null;
    if (!el?.animate || reducedMotion()) return null;
    if (typeof keyframes === "function") keyframes = keyframes();
    anim.current = el.animate(keyframes, { duration: 200, easing: EASE_OUT, ...options });
    return anim.current;
  }

  // Cuadros clave para encoger la ventana hacia su botón de la barra de tareas.
  function towardTask() {
    const r = ref.current.getBoundingClientRect();
    const btn = document.querySelector(`[data-task="${appId}"]`)?.getBoundingClientRect();
    const tx = btn ? btn.left + btn.width / 2 : r.left + r.width / 2;
    const ty = btn ? btn.top + btn.height / 2 : window.innerHeight;
    const dx = tx - (r.left + r.width / 2);
    const dy = ty - (r.top + r.height / 2);
    return [
      { opacity: 1, transform: "none" },
      { opacity: 0, transform: `translate(${dx}px, ${dy}px) scale(.2)` },
    ];
  }

  // Mantiene la barra azul siempre alcanzable.
  function clamp(x, y) {
    const w = ref.current?.offsetWidth || 300;
    return {
      x: Math.min(Math.max(x, 80 - w), window.innerWidth - 80),
      y: Math.min(Math.max(y, 0), window.innerHeight - TASKBAR_H - 34),
    };
  }

  // Si la ventana cabe en la pantalla, la deja entera a la vista (también en alto:
  // una ventana larga sube hasta que su borde de abajo quede sobre la barra de tareas).
  function fit(x, y) {
    const w = ref.current?.offsetWidth || 0;
    const h = ref.current?.offsetHeight || 0;
    const availH = window.innerHeight - TASKBAR_H;
    if (w && w <= window.innerWidth) x = Math.max(0, Math.min(x, window.innerWidth - w));
    if (h && h <= availH) y = Math.max(0, Math.min(y, availH - h - 8));
    return clamp(x, y);
  }

  // Igual que fit, pero devuelve el mismo objeto si nada cambió (evita renders de más).
  function refit(p) {
    if (!p) return p;
    const n = fit(p.x, p.y);
    return n.x === p.x && n.y === p.y ? p : n;
  }

  // Primera vez: centrada en horizontal y cerca de arriba.
  useLayoutEffect(() => {
    if (pos || !ref.current) return;
    const w = ref.current.offsetWidth;
    const shift = (openCount++ % 5) * 24;
    const top = Math.min(window.innerHeight * 0.1, 80);
    setPos(fit((window.innerWidth - w) / 2 + shift, top + shift));
  }, [pos]);

  // Al abrir: aparece con un leve zoom.
  useLayoutEffect(() => {
    if (!pos || opened.current) return;
    opened.current = true;
    if (!minimized) play(POP, { duration: 180 });
  }, [pos]); // eslint-disable-line react-hooks/exhaustive-deps

  // Minimizar (desde el botón o la barra de tareas): se encoge hacia su botón.
  useLayoutEffect(() => {
    if (prevMinimized.current === minimized) return;
    prevMinimized.current = minimized;
    if (!minimized) {
      // Si alcanzó a esconderse, el efecto de abajo la trae de vuelta;
      // si todavía se estaba encogiendo, vuelve desde donde iba.
      if (hidden) setHidden(false);
      else play(() => towardTask().reverse(), { duration: 220 });
      return;
    }
    const a = play(towardTask, { duration: 220, easing: EASE_IN, fill: "forwards" });
    if (!a) return setHidden(true);
    a.finished.then(() => prevMinimized.current && setHidden(true), () => {});
  }, [minimized]); // eslint-disable-line react-hooks/exhaustive-deps

  // Restaurar: sale desde su botón (ya está visible de nuevo).
  const wasHidden = useRef(hidden);
  useLayoutEffect(() => {
    if (wasHidden.current && !hidden) {
      // Mientras estuvo minimizada pudo cambiar el tamaño de la pantalla.
      setPos(refit);
      play(() => towardTask().reverse(), { duration: 220 });
    }
    wasHidden.current = hidden;
  }, [hidden]); // eslint-disable-line react-hooks/exhaustive-deps

  // Maximizar/restaurar tamaño: transición del rectángulo viejo al nuevo.
  useLayoutEffect(() => {
    const from = flipFrom.current;
    flipFrom.current = null;
    if (!from || !ref.current) return;
    const to = ref.current.getBoundingClientRect();
    if (!to.width || !to.height) return;
    const sx = from.width / to.width;
    const sy = from.height / to.height;
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    play(
      [
        { transformOrigin: "0 0", transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})` },
        { transformOrigin: "0 0", transform: "none" },
      ],
      { duration: 220 },
    );
  }, [maximized]);

  // Si el contenido crece después de abrir (por ejemplo, cuando carga un gif), la re-encaja.
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setPos(refit));
    ro.observe(el);
    return () => ro.disconnect();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Al achicar la pantalla (o girar el celular), si la ventana cabe, queda entera a la vista.
    const onResize = () => setPos(refit);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  function onPointerDown(e) {
    if (maximized || !pos || e.target.closest("button, input, a")) return;
    drag.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e) {
    if (!drag.current) return;
    setPos(clamp(e.clientX - drag.current.dx, e.clientY - drag.current.dy));
  }

  function onPointerUp() {
    drag.current = null;
  }

  function toggleMaximize() {
    if (ref.current && !hidden) flipFrom.current = ref.current.getBoundingClientRect();
    setMaximized((m) => !m);
    onMinimize(false);
  }

  // Cerrar: se desvanece y recién ahí se desmonta.
  function handleClose() {
    if (closing.current) return;
    closing.current = true;
    if (ref.current) ref.current.style.pointerEvents = "none";
    const a = play([...POP].reverse(), { duration: 150, easing: EASE_IN, fill: "forwards" });
    if (a) a.finished.then(onClose, onClose);
    else onClose();
  }

  const classes = [
    "xp-window",
    appId && `app-${appId}`,
    className,
    hidden && "is-minimized",
    maximized && "is-maximized",
    focused && "is-focused",
  ].filter(Boolean).join(" ");

  const style = maximized
    ? { zIndex }
    : { zIndex, left: pos?.x ?? 0, top: pos?.y ?? 0, visibility: pos ? "visible" : "hidden" };

  return (
    <section
      ref={ref}
      className={classes}
      style={style}
      role="dialog"
      aria-label={title}
      onPointerDownCapture={onFocus}
    >
      <div
        className="xp-titlebar"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={(e) => {
          if (!e.target.closest("button")) toggleMaximize();
        }}
      >
        <span className="xp-title">
          <span className="xp-title-icon" aria-hidden="true" style={iconBg ? { "--icon-bg": iconBg } : undefined}>
            {icon}
          </span>
          {title}
        </span>
        <span className="xp-captions">
          <CaptionButton kind="minimize" label="Minimizar" onClick={() => onMinimize(true)} />
          <CaptionButton
            kind="maximize"
            glyph={maximized ? "restore" : "maximize"}
            label={maximized ? "Restaurar tamaño" : "Maximizar"}
            onClick={toggleMaximize}
          />
          <CaptionButton kind="close" label="Cerrar" onClick={handleClose} />
        </span>
      </div>

      {tabs && (
        <div className="browser-tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              className="browser-tab"
              aria-selected={activeTab === t.id}
              disabled={t.disabled}
              onClick={() => onTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}

      <div className="window-body">{children}</div>
    </section>
  );
}
