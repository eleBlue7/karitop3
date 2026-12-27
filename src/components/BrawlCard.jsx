import { useEffect, useState } from "react";
import { API } from "../lib/config";

// Tarjeta bajo la firma con la cuenta de Brawl Stars de Jaz, en tiempo real.
// Los datos vienen del backend (/api/brawl), que guarda la clave de la API.
// Se actualiza cada minuto mientras la pestaña está visible.
const EVERY_MS = 60_000;
const CDN = "https://cdn.brawlify.com";

const MODES = {
  gemGrab: "Atrapagemas",
  brawlBall: "Balón Brawl",
  brawlBall5V5: "Balón Brawl 5v5",
  soloShowdown: "Supervivencia",
  duoShowdown: "Supervivencia dúo",
  trioShowdown: "Supervivencia trío",
  showdown: "Supervivencia",
  heist: "Atraco",
  bounty: "Caza estelar",
  hotZone: "Zona restringida",
  knockout: "Noqueo",
  knockout5V5: "Noqueo 5v5",
  siege: "Asedio",
  wipeout: "Eliminación",
  wipeout5V5: "Eliminación 5v5",
  duels: "Duelos",
  basketBrawl: "Baloncesto Brawl",
  volleyBrawl: "Voleibol Brawl",
  payload: "Carga",
  bossFight: "Jefe",
  roboRumble: "Asalto robótico",
  bigGame: "Gran cacería",
  hunters: "Cazadores",
  trophyEscape: "Escape de trofeos",
  paintBrawl: "Pintura Brawl",
};
const modeName = (m) => MODES[m] || String(m || "Partida").replace(/([a-z])([A-Z])/g, "$1 $2");

// Tiempo corto: "ahora", "5 min", "2 h", "3 d".
function ago(ms) {
  const min = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (min < 1) return "ahora";
  if (min < 60) return `${min} min`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h` : `${Math.round(h / 24)} d`;
}

const fmt = (n) => Number(n || 0).toLocaleString("es-MX");

function useBrawl() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let timer;
    let controller;
    let stopped = false;

    async function load() {
      if (!document.hidden) {
        controller = new AbortController();
        try {
          const res = await fetch(`${API}/api/brawl`, { signal: controller.signal, cache: "no-store" });
          if (!res.ok) throw new Error(String(res.status));
          const json = await res.json();
          if (!stopped) { setData(json); setFailed(false); }
        } catch (err) {
          if (!stopped && err.name !== "AbortError") setFailed(true);
        }
      }
      if (!stopped) timer = setTimeout(load, EVERY_MS);
    }

    function onVisible() {
      if (document.hidden) return;
      clearTimeout(timer);
      controller?.abort();
      load();
    }

    load();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  return { data, failed };
}

export default function BrawlCard() {
  const { data, failed } = useBrawl();
  const [open, setOpen] = useState(true);
  // Mientras no haya datos (servidor apagado o sin configurar), no se muestra nada.
  if (!data) return null;

  const live = !failed && !data.stale;
  return (
    <aside className={`brawl-card${open ? "" : " is-closed"}`} aria-label="Brawl Stars de Jaz">
      <button type="button" className="brawl-head" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="brawl-logo">BRAWL STARS</span>
        <span className={`brawl-live${live ? "" : " is-off"}`} title={live ? "En vivo" : "Mostrando los últimos datos"}>
          {live ? "en vivo" : "sin señal"}
        </span>
      </button>

      {open && (
        <div className="brawl-body">
          <div className="brawl-profile">
            {data.iconId && (
              <img className="brawl-icon" src={`${CDN}/profile-icons/regular/${data.iconId}.png`} alt="" width="40" height="40" />
            )}
            <div className="brawl-who">
              <strong style={data.nameColor ? { color: data.nameColor } : undefined}>{data.name}</strong>
              <small>{data.club ? `${data.club} · ` : ""}nivel {data.expLevel}</small>
            </div>
          </div>

          <div className="brawl-stats">
            <span title="Trofeos actuales"><b>🏆 {fmt(data.trophies)}</b><small>trofeos</small></span>
            <span title="Récord de trofeos"><b>{fmt(data.highestTrophies)}</b><small>récord</small></span>
            <span title="Victorias 3 contra 3"><b>{fmt(data.victories3v3)}</b><small>3v3</small></span>
          </div>

          {data.topBrawler && (
            <div className="brawl-main">
              <img src={`${CDN}/brawlers/borderless/${data.topBrawler.id}.png`} alt="" width="26" height="26" />
              <span>
                Main: <b>{data.topBrawler.name}</b> · 🏆 {fmt(data.topBrawler.trophies)}
              </span>
            </div>
          )}

          {data.battles?.length > 0 && (
            <ul className="brawl-battles" aria-label="Últimas partidas">
              {data.battles.map((b, i) => (
                <li key={i} className={`is-${b.result || "none"}`}>
                  <span className="brawl-res" aria-hidden="true">
                    {b.result === "victory" ? "V" : b.result === "defeat" ? "D" : b.rank ? `#${b.rank}` : "E"}
                  </span>
                  <span className="brawl-mode">
                    {modeName(b.mode)}
                    {b.map && <small>{b.map}</small>}
                  </span>
                  <span className="brawl-delta">
                    {b.trophyChange ? `${b.trophyChange > 0 ? "+" : ""}${b.trophyChange}` : ""}
                    {b.time && <small>{ago(b.time)}</small>}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </aside>
  );
}
