import Icon from "./Icon";
import Notice from "./Notice";
import { EXPIRY_HINT } from "../lib/config";
import { formatTime } from "../hooks/usePlayer";

// Pestaña 02 · Colección: lista de MP3 con scroll interno.
export default function SongList({
  files, processing, downloading, downloadingId, all, progress, onOne, onAll, expiresAt, preview, onOpenPlayer,
  library, onSave, onOpenLibrary,
}) {
  // Canciones que ya están en Mi música (mismo nombre y tamaño).
  const inLibrary = new Set((library?.tracks || []).filter((t) => t.kind === "saved").map((t) => `${t.name}|${t.size}`));
  const isSaved = (f) => inLibrary.has(`${f.filename}|${f.size}`);
  const allSaved = files.length > 0 && files.every(isSaved);
  const saving = Boolean(library?.busy);
  return (
    <section className="results-card" aria-labelledby="results-title">
      <div className="results-heading">
        <div>
          <p className="section-number">2 / TU COLECCIÓN</p>
          <h2 id="results-title">Lista de canciones</h2>
          <p className="muted">{files.length} canción(es) lista(s) wooooo.</p>
        </div>
        <div className="results-actions">
          {onOpenPlayer && (
            <button className="secondary-button" onClick={onOpenPlayer} title="Abrir el Reproductor con visualizaciones">
              <Icon name="play" />
              Reproductor
            </button>
          )}
          {onSave && (
            <button
              className="secondary-button"
              disabled={processing || saving}
              onClick={() => (allSaved ? onOpenLibrary?.() : onSave(files.filter((f) => !isSaved(f))))}
              title="Guarda las canciones en este aparato: quedan en Mi música aunque la tanda expire"
            >
              <Icon name="heart" />
              {saving ? "Guardando…" : allSaved ? "Ver en Mi música" : "Guardar en Mi música"}
            </button>
          )}
          <button className="secondary-button" disabled={processing || downloading} onClick={onAll}>
            <Icon name="download" />
            {all ? "Enviando…" : "Descargar todas"}
          </button>
        </div>
      </div>

      {progress && <Notice tone="info">{progress}</Notice>}
      {preview?.error && <Notice>{preview.error}</Notice>}

      <ul className="song-list song-list-scroll">
        {files.map((file, i) => {
          const active = preview?.current === file.id;
          const isPlaying = active && preview.playing;
          return (
          <li key={file.id} className={active ? "is-active" : undefined}>
            <span className="track-number">
  {file.position !== Number.MAX_SAFE_INTEGER ? String(file.position).padStart(2, "0") : "--"}
</span>

            {preview && (
              <button
                type="button"
                className={`track-play${isPlaying ? " is-playing" : ""}`}
                onClick={() => preview.toggle(file)}
                aria-label={`${isPlaying ? "Pausar" : "Escuchar"} ${file.title}`}
                title={isPlaying ? "Pausar" : "Escuchar aquí"}
              >
                {active && preview.loading ? (
                  <span className="track-play-spinner" aria-hidden="true" />
                ) : (
                  <Icon name={isPlaying ? "pause" : "play"} />
                )}
              </button>
            )}
            <div className="track-info">
              <h3>{file.title}</h3>
              {active ? (
                <div className="track-progress">
                  <input
                    type="range"
                    min="0"
                    max={preview.duration || 0}
                    step="0.1"
                    value={Math.min(preview.time, preview.duration || 0)}
                    onChange={(e) => preview.seek(Number(e.target.value))}
                    aria-label={`Avance de ${file.title}`}
                    style={{
                      "--pct": `${preview.loading ? preview.progress : preview.duration ? (preview.time / preview.duration) * 100 : 0}%`,
                    }}
                  />
                  <span>
                    {preview.loading
                      ? `cargando ${preview.progress}%`
                      : `${formatTime(preview.time)} / ${formatTime(preview.duration)}`}
                  </span>
                </div>
              ) : (
                <p>MP3 <span>·</span> {(file.size / 1048576).toFixed(1)} MB</p>
              )}
            </div>
            {onSave && (
              <button
                type="button"
                className={`track-save${isSaved(file) ? " is-saved" : ""}`}
                disabled={saving || isSaved(file)}
                onClick={() => onSave([file])}
                aria-label={isSaved(file) ? `${file.title} ya está en Mi música` : `Guardar ${file.title} en Mi música`}
                title={isSaved(file) ? "Ya está en Mi música" : "Guardar en Mi música"}
              >
                {isSaved(file) ? "♥" : "♡"}
              </button>
            )}
            <button
              className="track-download"
              disabled={downloading}
              onClick={() => onOne(file)}
              aria-label={`Descargar ${file.title}`}
            >
              <Icon name="download" />
              <span>{downloadingId === file.id ? "Bajando…" : "Descargar"}</span>
            </button>
          </li>
          );
        })}
      </ul>

      <p className="results-help">
        Cada MP3 se guarda por separado. En el celular, permite las descargas múltiples si el navegador lo pide.
      </p>
      {expiresAt && (
        <p className="expiry">
          Archivos disponibles hasta aproximadamente las{" "}
          {new Date(expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
        </p>
      )}
    </section>
  );
}