import { useEffect, useState } from "react";
import "./App.css";
import { useMusicJobs } from "./hooks/useMusicJobs";
import { APPS, SYSTEM_APPS, getApp } from "./apps/registry";
import Downloader from "./apps/Downloader";
import Player from "./apps/Player";
import Musica from "./apps/Musica";
import Escrito from "./apps/Escrito";
import Settings from "./apps/Settings";
import { useSettings } from "./hooks/useSettings";
import { getWallpaper, wallpaperUrl } from "./lib/wallpapers";
import { usePlayer } from "./hooks/usePlayer";
import { useLibrary } from "./hooks/useLibrary";
import { useInstall } from "./hooks/useInstall";
import { linkFor } from "./lib/storage";
import { API } from "./lib/config";
import Desktop from "./components/Desktop";
import CreatorCredit from "./components/CreatorCredit";
import Nena from "./components/Nena";
import Taskbar from "./components/Taskbar";
import MiiWalker from "./components/MiiWalker";
import BrawlCard from "./components/BrawlCard";
import Watermark from "./components/Watermark";
import UpdateBalloon from "./components/UpdateBalloon";

// Componente de cada aplicación del registro (src/apps/registry.js).
const APP_COMPONENTS = {
  descargador: Downloader,
  reproductor: Player,
  musica: Musica,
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
  // "Mi música": canciones guardadas en este aparato o de una carpeta conectada.
  const library = useLibrary();
  const installer = useInstall();
  // Enlace para volver a pedir una tanda expirada (lo recibe el Descargador).
  const [prefill, setPrefill] = useState(null);

  // Cada canción que entrega el Descargador queda anotada en Mi música › Descargadas.
  const { recordJob, ready: libraryReady } = library;
  const jobFiles = music.job?.files;
  const jobExpires = music.job?.expiresAt;
  useEffect(() => {
    if (!libraryReady || !music.job?.files?.length) return;
    recordJob(music.job, linkFor(music.job.id), (f) => `${API}${f.downloadPath}`);
  }, [libraryReady, jobFiles?.length, jobExpires]); // eslint-disable-line react-hooks/exhaustive-deps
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

  const busy = { descargador: music.processing, musica: Boolean(library.busy) };

  // Guarda canciones de la tanda en Mi música (así quedan aunque la tanda expire).
  const saveToLibrary = (files) =>
    library.saveItems(
      files.map((f) => ({
        name: f.filename,
        size: f.size,
        title: f.title,
        load: async () => {
          const r = await fetch(`${API}${f.downloadPath}`, { cache: "no-store" });
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.blob();
        },
      })),
      "Guardando en Mi música",
    );

  function redownload(link) {
    setPrefill({ link, at: Date.now() });
    openApp("descargador");
  }

  // Canciones que llegan de afuera ("Compartir" en Android o "Abrir con" en el PC):
  // se guardan en Mi música y empiezan a sonar.
  async function receiveFiles(files) {
    if (!files.length) return;
    openApp("musica");
    const ids = await library.importFiles(files);
    const queue = await library.playablesFor(ids);
    if (queue.length) player.playList(queue, queue[0]);
  }

  // Al abrir la app: ¿viene de "Compartir" o de "Abrir con"? (corre una sola vez)
  useEffect(() => {
    if (!libraryReady) return;
    const params = new URLSearchParams(location.search);
    const link = params.get("enlace");
    const shared = params.has("compartido");
    if (link || shared) history.replaceState(null, "", location.pathname);
    if (link) setTimeout(() => redownload(link)); // fuera del efecto: abre el Descargador con el enlace
    if (shared && "caches" in window) {
      (async () => {
        const inbox = await caches.open("karitop3-inbox");
        const files = [];
        for (const req of await inbox.keys()) {
          const res = await inbox.match(req);
          const name = decodeURIComponent(res.headers.get("x-name") || "cancion.mp3");
          files.push(new File([await res.blob()], name, { type: res.headers.get("content-type") || "audio/mpeg" }));
          await inbox.delete(req);
        }
        receiveFiles(files);
      })().catch(() => {});
    }
    window.launchQueue?.setConsumer(async (launch) => {
      const files = await Promise.all((launch.files || []).map((h) => h.getFile().catch(() => null)));
      receiveFiles(files.filter(Boolean));
    });
  }, [libraryReady]); // eslint-disable-line react-hooks/exhaustive-deps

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
          saved: music.success || library.notice,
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
            library={library}
            onSaveToLibrary={saveToLibrary}
            onRedownload={redownload}
            prefill={prefill}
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
      <UpdateBalloon />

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
        onInstall={installer.canInstall ? installer.install : null}
      />
    </div>
  );
}
