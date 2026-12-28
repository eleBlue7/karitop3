import { useRef, useState } from "react";
import DraggableWindow from "../components/DraggableWindow";
import Visualizer from "../components/Visualizer";
import { MODES } from "../components/visualizerModes";
import Icon from "../components/Icon";
import { formatTime } from "../hooks/usePlayer";

// App "Reproductor": pantalla con visualizaciones, controles y la lista de la tanda.
// El audio es el mismo del Descargador (usePlayer vive en App).
export default function Player({ player, windowProps, onOpenApp }) {
  const [modeIndex, setModeIndex] = useState(0);
  const screenRef = useRef(null);
  const mode = MODES[modeIndex];
  const { files, currentFile, playing, loading, time, duration, volume } = player;

  const nextMode = () => setModeIndex((i) => (i + 1) % MODES.length);

  function fullscreen() {
    const el = screenRef.current;
    if (document.fullscreenElement) document.exitFullscreen?.();
    else el?.requestFullscreen?.().catch(() => {});
  }

  const title = currentFile
    ? [currentFile.title, currentFile.artist].filter(Boolean).join(" · ")
    : files.length ? "Elige una canción ♫" : "Sin canciones todavía";

  return (
    <DraggableWindow {...windowProps}>
      <div className="player">
        <div
          className="player-screen"
          ref={screenRef}
          onClick={nextMode}
          onDoubleClick={fullscreen}
          title="Clic: cambiar visualización · Doble clic: pantalla completa"
        >
          <Visualizer
            getAnalyser={player.getAnalyser}
            playing={playing}
            mode={mode.id}
            active={!windowProps.minimized}
          />
          <span key={mode.id} className="player-osd">{mode.label}</span>
          <button
            type="button"
            className="player-fs"
            onClick={(e) => { e.stopPropagation(); fullscreen(); }}
            aria-label="Pantalla completa"
            title="Pantalla completa"
          >
            <Icon name="expand" />
          </button>
        </div>

        <div className="player-lcd">
          <div className="player-marquee" aria-live="polite">
            <span className={currentFile ? "is-moving" : undefined}>
              {currentFile ? `${title} ✦ ${title} ✦ ` : title}
            </span>
          </div>
          <span className="player-time">
            {loading && currentFile ? `cargando ${player.progress}%` : `${formatTime(time)} / ${formatTime(duration)}`}
          </span>
        </div>

        <input
          className="player-seek"
          type="range"
          min="0"
          max={duration || 0}
          step="0.1"
          value={Math.min(time, duration || 0)}
          onChange={(e) => player.seek(Number(e.target.value))}
          disabled={!currentFile}
          aria-label="Avance de la canción"
          style={{ "--pct": `${duration ? (time / duration) * 100 : 0}%` }}
        />

        <div className="player-controls">
          <div className="player-buttons">
            <button type="button" onClick={player.prev} disabled={!currentFile} aria-label="Anterior" title="Anterior">
              <Icon name="prev" />
            </button>
            <button
              type="button"
              className="player-main"
              onClick={() => player.toggle()}
              disabled={!files.length}
              aria-label={playing ? "Pausar" : "Reproducir"}
              title={playing ? "Pausar" : "Reproducir"}
            >
              {loading ? <span className="track-play-spinner" aria-hidden="true" /> : <Icon name={playing ? "pause" : "play"} />}
            </button>
            <button type="button" onClick={player.halt} disabled={!currentFile} aria-label="Detener" title="Detener">
              <Icon name="stop" />
            </button>
            <button type="button" onClick={player.next} disabled={!currentFile} aria-label="Siguiente" title="Siguiente">
              <Icon name="next" />
            </button>
          </div>
          <button type="button" className="player-mode" onClick={nextMode} title="Cambiar visualización">
            ◐ {mode.label}
          </button>
          <label className="player-volume" title="Volumen">
            <Icon name="volume" />
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={volume}
              onChange={(e) => player.setVolume(Number(e.target.value))}
              aria-label="Volumen"
              style={{ "--pct": `${volume * 100}%` }}
            />
          </label>
        </div>

        {player.error && <p className="player-error">{player.error}</p>}

        {files.length ? (
          <ol className="player-playlist">
            {files.map((f, i) => (
              <li key={f.id}>
                <button
                  type="button"
                  className={f.id === player.current ? "is-current" : undefined}
                  onClick={() => player.toggle(f)}
                >
                  <span className="pl-num">{String(i + 1).padStart(2, "0")}</span>
                  <span className="pl-title">{f.artist ? `${f.title} · ${f.artist}` : f.title}</span>
                  {f.id === player.current && <span className="pl-state">{playing ? "♪" : "॥"}</span>}
                </button>
              </li>
            ))}
          </ol>
        ) : (
          <div className="player-empty">
            <p>Aquí aparecen las canciones de tu tanda o de Mi música.</p>
            <div className="player-empty-actions">
              <button type="button" onClick={() => onOpenApp("musica")}>Abrir Mi música</button>
              <button type="button" onClick={() => onOpenApp("descargador")}>Abrir el Descargador</button>
            </div>
          </div>
        )}
      </div>
    </DraggableWindow>
  );
}
