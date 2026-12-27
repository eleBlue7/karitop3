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

// Ventana XP flotante sobre el escritorio: barra azul, pestañas opcionales y contenido.
// - Se abre centrada y se arrastra por la barra azul, sin salirse de la pantalla.
// - Clic en cualquier parte la trae al frente (onFocus).
// - Minimizar la esconde (se restaura desde la barra de tareas), maximizar ocupa
//   todo el escritorio y cerrar desmonta la ventana (lo controla App).
export default function DraggableWindow({
  title, icon = "音", tabs, activeTab, onTab, children,
  minimized, onMinimize, onClose, onFocus, focused, zIndex,
}) {
  const ref = useRef(null);
  const [pos, setPos] = useState(null); // null hasta medir la ventana
  const [maximized, setMaximized] = useState(false);
  const drag = useRef(null);

  // Mantiene la barra azul siempre alcanzable.
  function clamp(x, y) {
    const w = ref.current?.offsetWidth || 300;
    return {
      x: Math.min(Math.max(x, 80 - w), window.innerWidth - 80),
      y: Math.min(Math.max(y, 0), window.innerHeight - TASKBAR_H - 34),
    };
  }

  // Primera vez: centrada en horizontal y cerca de arriba.
  useLayoutEffect(() => {
    if (pos || !ref.current) return;
    const w = ref.current.offsetWidth;
    const shift = (openCount++ % 5) * 24;
    const top = Math.min(window.innerHeight * 0.1, 80);
    setPos(clamp((window.innerWidth - w) / 2 + shift, top + shift));
  }, [pos]);

  useEffect(() => {
    const onResize = () => setPos((p) => (p ? clamp(p.x, p.y) : p));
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
    setMaximized((m) => !m);
    onMinimize(false);
  }

  const classes = [
    "xp-window",
    minimized && "is-minimized",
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
          <span className="xp-title-icon" aria-hidden="true">{icon}</span>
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
          <CaptionButton kind="close" label="Cerrar" onClick={onClose} />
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
