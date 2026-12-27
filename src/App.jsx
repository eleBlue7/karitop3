import { useState } from "react";
import "./App.css";
import { useMusicJobs } from "./hooks/useMusicJobs";
import { APPS, SYSTEM_APPS, getApp } from "./apps/registry";
import Downloader from "./apps/Downloader";
import Player from "./apps/Player";
import Escrito from "./apps/Escrito";
import Settings from "./apps/Settings";
import { useSettings } from "./hooks/useSettings";
import { getWallpaper, wallpaperUrl } from "./lib/wallpapers";
import { usePlayer } from "./hooks/usePlayer";
import Desktop from "./components/Desktop";
import CreatorCredit from "./components/CreatorCredit";
import Nena from "./components/Nena";
import Taskbar from "./components/Taskbar";
import MiiWalker from "./components/MiiWalker";
import BrawlCard from "./components/BrawlCard";
import Watermark from "./components/Watermark";

// Componente de cada aplicación del registro (src/apps/registry.js).
const APP_COMPONENTS = {
  descargador: Downloader,
  reproductor: Player,
  escrito: Escrito,
  configuracion: Settings,
};

// Frases que canta la Nena en su globo (van rotando, una cada 10 segundos).
const NENA_LINES = [
  "Creo que soy una más\nDe las personas que rodean tu labial",
  "Me siento feo, me siento mal\nPero no dejo de pensar en tu inicial",
  "Y en tus caderas, qué pasajero\nYo quiero que me quieras como yo te quiero",
  "Sé que tú no eres así, superficial\nMuéstrame algo que se sienta más real",
];

const Z_BASE = 30; // las ventanas quedan bajo la Nena (50) y la barra de tareas (60)

// Mini sistema estilo Windows XP: escritorio con íconos, ventanas y barra de tareas.
export default function App() {
  const music = useMusicJobs();
  // El reproductor vive aquí: la música sigue aunque se cierren las ventanas.
  const player = usePlayer(music.job?.files || []);
  // Preferencias guardadas en el navegador (fondo de pantalla).
  const settings = useSettings();
  const wallpaper = getWallpaper(settings.wallpaper);
  // Ventanas abiertas: id -> { minimized }. "order" va de atrás hacia adelante.
  const [wins, setWins] = useState({});
  const [order, setOrder] = useState([]);

  const visible = order.filter((id) => wins[id] && !wins[id].minimized);
  const focusedId = visible[visible.length - 1] || "";

  // Trae una ventana al frente (sin re-render si ya lo está).
  const bringToFront = (id) =>
    setOrder((o) => (o[o.length - 1] === id ? o : [...o.filter((x) => x !== id), id]));

  function openApp(id) {
    setWins((w) => ({ ...w, [id]: { minimized: false } }));
    bringToFront(id);
  }

  function closeApp(id) {
    setWins((w) => {
      const next = { ...w };
      delete next[id];
      return next;
    });
    setOrder((o) => o.filter((x) => x !== id));
  }

  function setMinimized(id, minimized) {
    setWins((w) => (w[id] ? { ...w, [id]: { ...w[id], minimized } } : w));
    if (!minimized) bringToFront(id);
  }

  // Como en XP: si está al frente se minimiza; si no, se restaura y pasa al frente.
  function onTaskClick(id) {
    if (!wins[id]) return;
    if (wins[id].minimized) setMinimized(id, false);
    else if (id === focusedId) setMinimized(id, true);
    else bringToFront(id);
  }

  const busy = { descargador: music.processing };

  return (
    <div
      className={`karito-app${music.processing ? " is-busy" : ""}`}
      style={{ "--wallpaper": `url("${wallpaperUrl(wallpaper)}")`, "--wallpaper-color": wallpaper.color }}
    >

      <Desktop apps={APPS} onOpen={openApp} />
      <Watermark />
      {/* El Mii va sobre el escritorio (para poder hacerle clic) y bajo las ventanas. */}
      <MiiWalker
        ground={wallpaper.ground}
        getAnalyser={player.getAnalyser}
        activity={{
          processing: music.processing,
          files: music.job?.files?.length || 0,
          status: music.job?.status || "",
          error: music.error || player.error,
          saved: music.success,
          playing: player.playing,
          loading: player.loading,
          track: player.current,
        }}
      />

      {order.map((id) => {
        const app = getApp(id);
        const AppComponent = APP_COMPONENTS[id];
        if (!app || !AppComponent || !wins[id]) return null;
        const windowProps = {
          appId: id,
          title: app.title,
          icon: app.icon,
          iconBg: app.iconBg,
          minimized: wins[id].minimized,
          onMinimize: (m) => setMinimized(id, m),
          onClose: () => closeApp(id),
          onFocus: () => bringToFront(id),
          focused: id === focusedId,
          zIndex: Z_BASE + order.indexOf(id),
        };
        return (
          <AppComponent
            key={id}
            music={music}
            player={player}
            settings={settings}
            windowProps={windowProps}
            onOpenApp={openApp}
          />
        );
      })}

      {/* Esquina superior derecha: Brawl Stars. La firma va abajo a la derecha. */}
      <div className="corner-stack">
        <BrawlCard />
      </div>
      <CreatorCredit />
      <Nena message={NENA_LINES} />

      <Taskbar
        apps={APPS}
        systemApps={SYSTEM_APPS}
        tasks={order.map((id) => ({
          id,
          title: getApp(id)?.title || id,
          icon: getApp(id)?.icon,
          iconBg: getApp(id)?.iconBg,
          minimized: wins[id]?.minimized,
          focused: id === focusedId,
          busy: Boolean(busy[id]),
        }))}
        onTaskClick={onTaskClick}
        onOpenApp={openApp}
      />
    </div>
  );
}
