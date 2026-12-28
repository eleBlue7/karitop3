import { Fragment, useEffect, useRef, useState } from "react";
import { API } from "../lib/config";

// Barra de tareas estilo Windows XP: botón inicio con su menú, botón de la
// ventana abierta y bandeja del sistema (estado del servidor, volumen y hora).

const HEALTH_MS = 60_000;

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

// Consulta /api/health cada minuto: así la bandeja muestra si el notebook responde.
function useServerStatus() {
  const [status, setStatus] = useState("checking");
  useEffect(() => {
    let alive = true;
    async function check() {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const r = await fetch(`${API}/api/health`, { cache: "no-store", signal: controller.signal });
        if (alive) setStatus(r.ok ? "online" : "offline");
      } catch {
        if (alive) setStatus("offline");
      } finally {
        clearTimeout(timer);
      }
    }
    check();
    const id = setInterval(check, HEALTH_MS);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return status;
}

function StartLogo() {
  return (
    <svg className="start-logo" viewBox="0 0 20 20" aria-hidden="true">
      <path d="M2 4.5c2.6-1.2 5-1.2 7.4 0v5.6C7 8.9 4.6 8.9 2 10.1z" fill="#f65314" />
      <path d="M10.6 4.5c2.4 1.2 4.8 1.2 7.4 0v5.6c-2.6 1.2-5 1.2-7.4 0z" fill="#7cbb00" />
      <path d="M2 11.3c2.6-1.2 5-1.2 7.4 0v5.6C7 15.7 4.6 15.7 2 16.9z" fill="#00a1f1" />
      <path d="M10.6 11.3c2.4 1.2 4.8 1.2 7.4 0v5.6c-2.6 1.2-5 1.2-7.4 0z" fill="#ffbb00" />
    </svg>
  );
}

function NetworkIcon({ status }) {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <rect x="1" y="2" width="8" height="6" rx="1" fill="#dbe8ff" stroke="#1d3f86" />
      <rect x="7" y="7" width="8" height="6" rx="1" fill="#dbe8ff" stroke="#1d3f86" />
      <rect x="2.5" y="3.5" width="5" height="3" fill={status === "online" ? "#3ec7ff" : "#7d8aa5"} />
      <rect x="8.5" y="8.5" width="5" height="3" fill={status === "online" ? "#3ec7ff" : "#7d8aa5"} />
      {status === "offline" && <circle cx="12.5" cy="4" r="3" fill="#d7261e" stroke="#fff" />}
      {status === "offline" && <path d="M11.2 2.7l2.6 2.6M13.8 2.7l-2.6 2.6" stroke="#fff" strokeWidth="1" />}
    </svg>
  );
}

function VolumeIcon() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M2 6h3l4-3v10l-4-3H2z" fill="#eef3ff" stroke="#1d3f86" strokeWidth=".8" />
      <path d="M11 5.5c1 .7 1 4.3 0 5M12.8 4c1.8 1.5 1.8 6.5 0 8" stroke="#fff" fill="none" strokeLinecap="round" />
    </svg>
  );
}

export default function Taskbar({ apps, systemApps = [], tasks, onTaskClick, onOpenApp, onInstall }) {
  const now = useClock();
  const server = useServerStatus();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Cierra el menú inicio al hacer clic fuera o con Escape.
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuOpen(false);
    };
    const onKey = (e) => e.key === "Escape" && setMenuOpen(false);
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  const time = now.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit" });
  const date = now.toLocaleDateString("es-CL", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const serverLabel = {
    online: "Servidor conectado",
    offline: "Servidor desconectado",
    checking: "Revisando el servidor…",
  }[server];

  return (
    <div className="taskbar" ref={menuRef}>
      {menuOpen && (
        <div className="start-menu" role="menu" aria-label="Menú inicio">
          <div className="start-menu-head">
            <img src={`${import.meta.env.BASE_URL}gifs/pfp.gif`} alt="" width="44" height="44" />
            <span>Jaz</span>
          </div>
          <div className="start-menu-body">
            {[...apps, ...systemApps].map((app, i) => (
              <Fragment key={app.id}>
              {i === apps.length && <hr className="start-menu-sep" />}
              <button
                type="button"
                role="menuitem"
                className={`start-menu-item${app.startOnly ? " is-system" : ""}`}
                onClick={() => {
                  onOpenApp(app.id);
                  setMenuOpen(false);
                }}
              >
                <span className="start-menu-icon" aria-hidden="true" style={app.iconBg ? { "--icon-bg": app.iconBg } : undefined}>
                  {app.icon}
                </span>
                <span>
                  <strong>{app.label}</strong>
                  <small>{app.subtitle}</small>
                </span>
              </button>
              </Fragment>
            ))}
            {onInstall && (
              <button
                type="button"
                role="menuitem"
                className="start-menu-item is-system"
                onClick={() => {
                  onInstall();
                  setMenuOpen(false);
                }}
              >
                <span className="start-menu-icon" aria-hidden="true" style={{ "--icon-bg": "linear-gradient(140deg, #bbf7d0, #22c55e 55%, #15803d)" }}>
                  ⤓
                </span>
                <span>
                  <strong>Instalar Karito XP</strong>
                  <small>Como app, con su ícono y a pantalla completa</small>
                </span>
              </button>
            )}
          </div>
          <div className="start-menu-foot">
            KARITOP3 <span aria-hidden="true">✦</span>
          </div>
        </div>
      )}

      <button
        type="button"
        className="start-button"
        aria-expanded={menuOpen}
        aria-haspopup="menu"
        onClick={() => setMenuOpen((o) => !o)}
      >
        <StartLogo />
        <span>inicio</span>
      </button>

      <div className="taskbar-tasks">
        {tasks.map((t) => (
          <button
            key={t.id}
            type="button"
            className="task-button"
            data-task={t.id}
            aria-pressed={t.focused}
            title={t.title}
            onClick={() => onTaskClick(t.id)}
          >
            {t.busy ? (
              <span className="task-spinner" aria-hidden="true" />
            ) : (
              <span className="task-icon" aria-hidden="true" style={t.iconBg ? { "--icon-bg": t.iconBg } : undefined}>
                {t.icon}
              </span>
            )}
            <span className="task-label">{t.title}</span>
          </button>
        ))}
      </div>

      <div className="tray">
        <span className={`tray-icon tray-${server}`} title={serverLabel} role="img" aria-label={serverLabel}>
          <NetworkIcon status={server} />
        </span>
        <span className="tray-icon" title="Volumen" aria-hidden="true">
          <VolumeIcon />
        </span>
        <time className="tray-clock" dateTime={now.toISOString()} title={date}>
          {time}
        </time>
      </div>
    </div>
  );
}
