import { useEffect, useMemo, useRef, useState } from "react";
import DraggableWindow from "../components/DraggableWindow";
import Icon from "../components/Icon";
import { formatTime } from "../hooks/usePlayer";
import { supportsFolder } from "../hooks/useLibrary";

// App "Mi música": biblioteca con las canciones del propio aparato (tablet o PC).
// La biblioteca (useLibrary) y el audio (usePlayer) viven en App: la música sigue sonando
// aunque se cierre la ventana, y el Mii baila igual que con la tanda.
const ACCEPT = "audio/*,.mp3,.m4a,.aac,.wav,.ogg,.oga,.opus,.flac,.webm";
const SORTS = [
  { id: "added", label: "Recientes" },
  { id: "title", label: "Título" },
  { id: "artist", label: "Artista" },
  { id: "album", label: "Álbum" },
];
const fine = typeof window !== "undefined" && window.matchMedia?.("(pointer: fine)").matches;
// Elegir una carpeta entera con <input> (computadores sin "conectar carpeta", como Safari o Firefox).
const folderInput = fine && !supportsFolder && typeof document !== "undefined" && "webkitdirectory" in document.createElement("input");

const norm = (s = "") => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const collator = new Intl.Collator("es", { sensitivity: "base", numeric: true });

function bytes(n) {
  if (!n) return "0 MB";
  if (n >= 1e9) return `${(n / 1e9).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(n / 1e6))} MB`;
}

// "Hoy", "Ayer", "lunes 22 de diciembre"… para agrupar las descargas.
function dayLabel(ts, today) {
  const d = new Date(ts);
  const t = new Date(today);
  const start = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(t) - start(d)) / 86400000);
  if (diff === 0) return "Hoy";
  if (diff === 1) return "Ayer";
  const opts = { weekday: diff < 7 ? "long" : undefined, day: "numeric", month: "long" };
  if (d.getFullYear() !== t.getFullYear()) opts.year = "numeric";
  const label = d.toLocaleDateString("es", opts);
  return label.charAt(0).toUpperCase() + label.slice(1);
}
const hour = (ts) => new Date(ts).toLocaleTimeString("es", { hour: "2-digit", minute: "2-digit" });

function Cover({ src, size = "md" }) {
  return (
    <span className={`mm-cover mm-cover-${size}`} aria-hidden="true">
      {src ? <img src={src} alt="" loading="lazy" /> : <span>♪</span>}
    </span>
  );
}

export default function Musica({ library, player, music, onSaveToLibrary, onRedownload, windowProps, onOpenApp }) {
  const [view, setView] = useState("all"); // "all" | "fav" | "downloads" | id de una lista
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("added");
  const [menu, setMenu] = useState(null); // id de la canción con el menú abierto
  const [naming, setNaming] = useState(null); // { name, add?: [ids] } al crear una lista
  const [dragging, setDragging] = useState(false);
  const [backupOpen, setBackupOpen] = useState(false);
  const fileRef = useRef(null);
  const backupRef = useRef(null);
  const dirRef = useRef(null);
  const { tracks, playlists, folder, busy, history } = library;
  // Reloj de la ventana (para saber qué descargas ya expiraron).
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const playlist = playlists.find((l) => l.id === view);
  // Si se borró la lista que se estaba viendo, vuelve a la biblioteca.
  const currentView = view === "all" || view === "fav" || view === "downloads" || playlist ? view : "all";
  const isDownloads = currentView === "downloads";

  const byId = useMemo(() => new Map(tracks.map((t) => [t.id, t])), [tracks]);

  const shown = useMemo(() => {
    let list;
    if (currentView === "fav") list = tracks.filter((t) => t.fav);
    else if (playlist) list = playlist.trackIds.map((id) => byId.get(id)).filter(Boolean);
    else list = tracks;
    const q = norm(query.trim());
    if (q) list = list.filter((t) => norm(`${t.title} ${t.artist} ${t.album} ${t.name}`).includes(q));
    if (playlist && sort === "added") return list; // la lista conserva su orden
    const key = sort;
    return [...list].sort((a, b) =>
      key === "added" ? b.added - a.added : collator.compare(a[key] || "￿", b[key] || "￿") || collator.compare(a.title, b.title));
  }, [tracks, playlist, byId, currentView, query, sort]);

  // ── Descargadas ──
  const savedByKey = useMemo(
    () => new Map(tracks.filter((t) => t.kind === "saved").map((t) => [`${t.name}|${t.size}`, t])),
    [tracks],
  );
  const job = music?.job;
  const jobFiles = useMemo(() => new Map((job?.files || []).map((f) => [`${job.id}:${f.id}`, f])), [job]);
  const downloads = useMemo(() => {
    const q = norm(query.trim());
    return history
      .filter((h) => !q || norm(`${h.title} ${h.artist} ${h.album} ${h.filename}`).includes(q))
      .map((h) => {
        const track = savedByKey.get(`${h.filename}|${h.size}`);
        const file = jobFiles.get(h.id);
        const alive = h.expiresAt ? h.expiresAt > now : Boolean(file);
        return { ...h, track, file, state: track ? "saved" : alive ? "available" : "expired" };
      });
  }, [history, savedByKey, jobFiles, query, now]);
  const groups = useMemo(() => {
    const out = [];
    for (const h of downloads) {
      const label = dayLabel(h.added, now);
      if (out[out.length - 1]?.label !== label) out.push({ label, items: [] });
      out[out.length - 1].items.push(h);
    }
    return out;
  }, [downloads, now]);
  const asFile = (h) => h.file || { id: h.fileId, title: h.title, filename: h.filename, size: h.size, downloadPath: h.downloadPath };
  const availableDl = downloads.filter((h) => h.state === "available");

  function playDownload(h) {
    if (h.state === "saved") {
      if (playing?.id === h.track.id) return player.toggle();
      const queue = downloads.filter((x) => x.state === "saved").map((x) => library.playable(x.track));
      return player.playList(queue, library.playable(h.track));
    }
    if (h.state === "available" && h.file) player.toggle(h.file); // canción de la tanda actual
  }

  function clearDownloads() {
    if (window.confirm("¿Borrar el historial de descargas? Las canciones guardadas en Mi música no se borran.")) library.clearHistory();
  }

  async function pickBackup(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      setBackupOpen(false);
      await library.importBackup(file);
    }
  }

  // Cierra el panel de copia al tocar fuera.
  useEffect(() => {
    if (!backupOpen) return;
    const close = (e) => { if (!e.target.closest(".mm-backup, .mm-backup-toggle")) setBackupOpen(false); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [backupOpen]);

  // Cierra el menú de una canción al tocar fuera.
  useEffect(() => {
    if (!menu) return;
    const close = (e) => { if (!e.target.closest(".mm-menu, .mm-more")) setMenu(null); };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [menu]);

  const playing = player.source === "local" ? player.currentFile : null;
  const play = (t) => {
    if (playing?.id === t.id) return player.toggle();
    player.playList(shown.map(library.playable), library.playable(t));
  };
  const playAll = (shuffle) => {
    if (!shown.length) return;
    player.setShuffle(shuffle);
    player.playList(shown.map(library.playable));
  };

  async function pickFiles(e) {
    const files = e.target.files;
    if (files?.length) await library.importFiles(files);
    e.target.value = "";
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer?.files?.length) library.importFiles(e.dataTransfer.files);
  }

  async function finishNaming(e) {
    e.preventDefault();
    const { name, add = [] } = naming;
    setNaming(null);
    const id = await library.createPlaylist(name, add);
    if (!add.length) setView(id);
  }

  function renameList() {
    const name = window.prompt("Nuevo nombre de la lista:", playlist.name);
    if (name?.trim()) library.renamePlaylist(playlist.id, name);
  }

  function deleteList() {
    if (window.confirm(`¿Borrar la lista «${playlist.name}»? Las canciones siguen en la biblioteca.`)) {
      library.deletePlaylist(playlist.id);
      setView("all");
    }
  }

  function removeTrack(t) {
    if (window.confirm(`¿Borrar «${t.title}» de este aparato?`)) library.removeTrack(t.id);
    setMenu(null);
  }

  const title = currentView === "fav" ? "Favoritas" : isDownloads ? "Descargadas" : playlist ? playlist.name : "Biblioteca";
  const saved = tracks.filter((t) => t.kind === "saved");
  const savedBytes = saved.reduce((n, t) => n + (t.size || 0), 0);
  const empty = library.ready && !tracks.length;

  return (
    <DraggableWindow {...windowProps}>
      <div
        className={`mm${dragging ? " is-dragging" : ""}`}
        onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); setDragging(true); } }}
        onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setDragging(false); }}
        onDrop={onDrop}
      >
        <input ref={fileRef} type="file" accept={ACCEPT} multiple hidden onChange={pickFiles} />
        {folderInput && <input ref={dirRef} type="file" webkitdirectory="" multiple hidden onChange={pickFiles} />}
        <input ref={backupRef} type="file" accept=".karitop3,application/octet-stream" hidden onChange={pickBackup} />

        {/* Barra de herramientas */}
        <div className="mm-toolbar">
          <button type="button" className="mm-tool" onClick={() => fileRef.current?.click()} disabled={Boolean(busy)}>
            <span aria-hidden="true">＋</span> Agregar canciones
          </button>
          {folderInput && (
            <button type="button" className="mm-tool" onClick={() => dirRef.current?.click()} disabled={Boolean(busy)}>
              <span aria-hidden="true">📁</span> Agregar carpeta
            </button>
          )}
          {supportsFolder && folder.status === "none" && (
            <button type="button" className="mm-tool" onClick={library.connectFolder} disabled={Boolean(busy)}
              title="El navegador recuerda el permiso: tus canciones nuevas aparecen solas">
              <span aria-hidden="true">📁</span> Conectar carpeta
            </button>
          )}
          {folder.status === "prompt" && (
            <button type="button" className="mm-tool is-attention" onClick={library.reconnectFolder}>
              <span aria-hidden="true">🔓</span> Abrir «{folder.name}»
            </button>
          )}
          {(folder.status === "granted" || folder.status === "scanning") && (
            <span className="mm-folder" title="Carpeta conectada">
              <span aria-hidden="true">📁</span> {folder.name}
              <button type="button" onClick={library.rescan} disabled={Boolean(busy)} title="Buscar canciones nuevas" aria-label="Actualizar carpeta">⟳</button>
              <button type="button" onClick={() => window.confirm(`¿Desconectar «${folder.name}»? Tus archivos no se borran.`) && library.forgetFolder()}
                title="Desconectar carpeta" aria-label="Desconectar carpeta">✕</button>
            </span>
          )}
          <button type="button" className="mm-tool mm-backup-toggle" onClick={() => setBackupOpen((o) => !o)}
            aria-expanded={backupOpen} title="Guardar o restaurar una copia de tu música">
            <span aria-hidden="true">💾</span> Copia
          </button>
          {backupOpen && (
            <div className="mm-backup" role="dialog" aria-label="Copia de seguridad">
              <strong>Copia de seguridad</strong>
              <p>
                Un archivo con tus canciones guardadas, listas, favoritas y el historial de descargas.
                Sirve para no perder nada si se borran los datos del navegador, o para pasar tu música
                de la tablet al PC.
              </p>
              <button type="button" className="mm-play-all" onClick={() => { setBackupOpen(false); library.exportBackup(); }} disabled={Boolean(busy)}>
                💾 Guardar copia{savedBytes ? ` (${bytes(savedBytes)})` : ""}
              </button>
              <button type="button" className="mm-btn" onClick={() => backupRef.current?.click()} disabled={Boolean(busy)}>
                📂 Restaurar una copia…
              </button>
              <small>La copia queda en Descargas. Restaurar no borra nada: solo agrega lo que falte.</small>
            </div>
          )}
          <label className="mm-search">
            <span aria-hidden="true">⌕</span>
            <input type="search" placeholder="Buscar canción, artista o álbum" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Buscar" />
          </label>
        </div>

        <div className="mm-main">
          {/* Panel izquierdo: biblioteca, favoritas y listas */}
          <nav className="mm-side" aria-label="Secciones">
            <button type="button" className={currentView === "all" ? "is-active" : undefined} onClick={() => setView("all")}>
              <span aria-hidden="true">♫</span> Biblioteca <em>{tracks.length}</em>
            </button>
            <button type="button" className={currentView === "fav" ? "is-active" : undefined} onClick={() => setView("fav")}>
              <span aria-hidden="true">♥</span> Favoritas <em>{tracks.filter((t) => t.fav).length}</em>
            </button>
            <button type="button" className={isDownloads ? "is-active" : undefined} onClick={() => setView("downloads")}>
              <span aria-hidden="true">⤓</span> Descargadas <em>{history.length}</em>
            </button>
            <p className="mm-side-title">Listas</p>
            {playlists.map((l) => (
              <button key={l.id} type="button" className={currentView === l.id ? "is-active" : undefined} onClick={() => setView(l.id)}>
                <span aria-hidden="true">☰</span> {l.name} <em>{l.trackIds.filter((id) => byId.has(id)).length}</em>
              </button>
            ))}
            {naming && !naming.add ? (
              <form className="mm-naming" onSubmit={finishNaming}>
                <input autoFocus value={naming.name} onChange={(e) => setNaming({ name: e.target.value })}
                  onBlur={() => !naming.name.trim() && setNaming(null)} placeholder="Nombre de la lista" aria-label="Nombre de la lista" />
              </form>
            ) : (
              <button type="button" className="mm-new" onClick={() => setNaming({ name: "" })}>＋ Nueva lista</button>
            )}
          </nav>

          <section className="mm-content" aria-label={title}>
            <header className="mm-head">
              <div>
                <h2>{title}</h2>
                <p>
                  {isDownloads
                    ? `${downloads.length} canción(es) bajada(s) con el Descargador en este aparato`
                    : `${shown.length} canción(es)${query ? " encontradas" : ""}`}
                </p>
              </div>
              {isDownloads ? (
                <div className="mm-head-actions">
                  {availableDl.length > 0 && (
                    <button type="button" className="mm-play-all" onClick={() => onSaveToLibrary(availableDl.map(asFile))} disabled={Boolean(busy)}
                      title="Guarda en este aparato las que todavía se pueden bajar">
                      ♡ Guardar {availableDl.length} disponible(s)
                    </button>
                  )}
                  {history.length > 0 && <button type="button" className="mm-btn" onClick={clearDownloads}>🗑 Borrar historial</button>}
                </div>
              ) : (
              <div className="mm-head-actions">
                <button type="button" className="mm-play-all" onClick={() => playAll(false)} disabled={!shown.length}>
                  <Icon name="play" /> Reproducir
                </button>
                <button type="button" className="mm-btn" onClick={() => playAll(true)} disabled={!shown.length} title="Reproducir en orden aleatorio">
                  🔀 Aleatorio
                </button>
                <select className="mm-sort" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Ordenar por">
                  {SORTS.map((s) => <option key={s.id} value={s.id}>{s.id === "added" && playlist ? "Orden de la lista" : s.label}</option>)}
                </select>
                {playlist && (
                  <>
                    <button type="button" className="mm-btn" onClick={renameList} title="Renombrar lista">✎</button>
                    <button type="button" className="mm-btn" onClick={deleteList} title="Borrar lista">🗑</button>
                  </>
                )}
              </div>
              )}
            </header>

            {(busy || library.notice || library.error) && (
              <div className={`mm-status${library.error ? " is-error" : ""}`} role="status">
                {busy ? (
                  <>
                    <span>{busy.label}</span>
                    {busy.total > 0 && <progress max={busy.total} value={busy.done} />}
                  </>
                ) : (
                  <>
                    <span>{library.error || library.notice}</span>
                    <button type="button" onClick={library.clearNotice} aria-label="Cerrar aviso">✕</button>
                  </>
                )}
              </div>
            )}

            {isDownloads ? (
              !downloads.length ? (
                <div className="mm-empty">
                  <p className="mm-empty-art" aria-hidden="true">⤓</p>
                  <h3>{query ? "No encontré nada con esa búsqueda" : "Aquí aparece todo lo que bajes"}</h3>
                  {!query && (
                    <>
                      <p>Cada canción que convierta el Descargador queda anotada aquí, con su fecha, aunque la tanda expire.</p>
                      <div className="mm-empty-actions">
                        <button type="button" className="mm-play-all" onClick={() => onOpenApp("descargador")}>Abrir el Descargador</button>
                      </div>
                    </>
                  )}
                </div>
              ) : (
                <div className="mm-list mm-history">
                  {groups.map((g) => (
                    <section key={g.label}>
                      <h3 className="mm-day">{g.label}</h3>
                      <ol>
                        {g.items.map((h) => {
                          const isCurrent = h.state === "saved" ? playing?.id === h.track.id : player.current === h.fileId && player.source === "tanda";
                          const clickable = h.state === "saved" || (h.state === "available" && h.file);
                          const Row = clickable ? "button" : "div";
                          return (
                            <li key={h.id} className={`${isCurrent ? "is-current " : ""}is-${h.state}`}>
                              <Row
                                {...(clickable ? { type: "button", onClick: () => playDownload(h), "aria-label": `Reproducir ${h.title}` } : {})}
                                className="mm-row"
                              >
                                <Cover src={h.coverUrl || h.track?.coverUrl} />
                                {isCurrent && (
                                  <span className="mm-row-state" aria-hidden="true">
                                    {player.loading ? <span className="track-play-spinner" /> : player.playing ? <span className="mm-eq"><i /><i /><i /></span> : "॥"}
                                  </span>
                                )}
                                <span className="mm-row-text">
                                  <strong>{h.title}</strong>
                                  <small>{h.artist ? `${h.artist} · ` : ""}{hour(h.added)}</small>
                                </span>
                              </Row>
                              {h.state === "saved" && <span className="mm-chip is-saved" title="Guardada en este aparato">✓ En Mi música</span>}
                              {h.state === "available" && (
                                <button type="button" className="mm-chip is-save" onClick={() => onSaveToLibrary([asFile(h)])} disabled={Boolean(busy)}
                                  title={h.expiresAt ? `Disponible hasta las ${hour(h.expiresAt)}` : "Guardar en este aparato"}>
                                  ♡ Guardar
                                </button>
                              )}
                              {h.state === "expired" && (
                                h.link ? (
                                  <button type="button" className="mm-chip is-again" onClick={() => onRedownload(h.link)}
                                    title={`Pone el enlace en el Descargador: ${h.link}`}>
                                    ⟳ Volver a bajar
                                  </button>
                                ) : <span className="mm-chip">Expirada</span>
                              )}
                              <button type="button" className="mm-more" onClick={() => library.removeHistory(h.id)}
                                aria-label={`Quitar ${h.title} del historial`} title="Quitar del historial">✕</button>
                            </li>
                          );
                        })}
                      </ol>
                    </section>
                  ))}
                </div>
              )
            ) : empty ? (
              <div className="mm-empty">
                <p className="mm-empty-art" aria-hidden="true">♫</p>
                <h3>Tu música, en este aparato</h3>
                <p>
                  {supportsFolder
                    ? "Conecta tu carpeta de música (el navegador te pedirá permiso y lo recordará) o agrega canciones sueltas."
                    : "Elige canciones de tu tablet o celular: se guardan dentro de la página, solo en este aparato, y quedan aquí cada vez que vuelvas."}
                </p>
                <div className="mm-empty-actions">
                  {supportsFolder && <button type="button" className="mm-play-all" onClick={library.connectFolder}>📁 Conectar carpeta</button>}
                  <button type="button" className={supportsFolder ? "mm-btn" : "mm-play-all"} onClick={() => fileRef.current?.click()}>＋ Agregar canciones</button>
                </div>
                <p className="mm-hint">Nada se sube a internet. {fine ? "También puedes arrastrar canciones a esta ventana." : ""}</p>
                <p className="mm-hint">¿Bajaste canciones con el Descargador? Ahí tienen un botón ♡ para guardarlas aquí.</p>
              </div>
            ) : !shown.length ? (
              <p className="mm-none">
                {query ? "No encontré nada con esa búsqueda." : currentView === "fav" ? "Toca el ♡ de una canción para tenerla aquí." : "Esta lista está vacía: agrégale canciones desde su menú ⋯."}
              </p>
            ) : (
              <ol className="mm-list">
                {shown.map((t) => {
                  const isCurrent = playing?.id === t.id;
                  return (
                    <li key={t.id} className={isCurrent ? "is-current" : undefined}>
                      <button type="button" className="mm-row" onClick={() => play(t)}
                        aria-label={`${isCurrent && player.playing ? "Pausar" : "Reproducir"} ${t.title}`}>
                        <Cover src={t.coverUrl} />
                        {isCurrent && (
                          <span className="mm-row-state" aria-hidden="true">
                            {player.loading ? <span className="track-play-spinner" /> : player.playing ? <span className="mm-eq"><i /><i /><i /></span> : "॥"}
                          </span>
                        )}
                        <span className="mm-row-text">
                          <strong>{t.title}</strong>
                          <small>{t.artist || "Artista desconocido"}{t.album && <span className="mm-row-album"> · {t.album}</span>}</small>
                        </span>
                        {t.kind === "folder" && <span className="mm-badge" title="De la carpeta conectada">📁</span>}
                      </button>
                      <button type="button" className={`mm-fav${t.fav ? " is-on" : ""}`} onClick={() => library.toggleFavorite(t.id)}
                        aria-pressed={t.fav} aria-label={t.fav ? "Quitar de favoritas" : "Agregar a favoritas"} title={t.fav ? "Quitar de favoritas" : "Favorita"}>
                        {t.fav ? "♥" : "♡"}
                      </button>
                      <button type="button" className="mm-more" onClick={() => setMenu(menu === t.id ? null : t.id)}
                        aria-expanded={menu === t.id} aria-label={`Más opciones de ${t.title}`}>⋯</button>
                      {menu === t.id && (
                        <div className="mm-menu" role="menu">
                          <p>Agregar a…</p>
                          {playlists.filter((l) => l.id !== playlist?.id).map((l) => (
                            <button key={l.id} type="button" role="menuitem" onClick={() => { library.addToPlaylist(l.id, [t.id]); setMenu(null); }}>
                              ☰ {l.name}{l.trackIds.includes(t.id) && " ✓"}
                            </button>
                          ))}
                          {naming?.add?.[0] === t.id ? (
                            <form className="mm-naming" onSubmit={(e) => { finishNaming(e); setMenu(null); }}>
                              <input autoFocus value={naming.name} onChange={(e) => setNaming({ ...naming, name: e.target.value })} placeholder="Nombre de la lista" aria-label="Nombre de la lista nueva" />
                            </form>
                          ) : (
                            <button type="button" role="menuitem" onClick={() => setNaming({ name: "", add: [t.id] })}>＋ Lista nueva…</button>
                          )}
                          <hr />
                          {playlist && (
                            <button type="button" role="menuitem" onClick={() => { library.removeFromPlaylist(playlist.id, t.id); setMenu(null); }}>
                              Quitar de esta lista
                            </button>
                          )}
                          {t.kind === "saved" ? (
                            <button type="button" role="menuitem" className="is-danger" onClick={() => removeTrack(t)}>Borrar del aparato</button>
                          ) : (
                            <p className="mm-menu-note">Está en tu carpeta «{folder.name}»: se borra desde ahí.</p>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        {/* Lo que está sonando */}
        <footer className="mm-now">
          <Cover src={player.currentFile?.cover} size="sm" />
          <div className="mm-now-text">
            <strong>{player.currentFile?.title || "Nada sonando"}</strong>
            <small>
              {player.currentFile
                ? player.loading ? "abriendo…" : `${player.currentFile.artist || (player.source === "tanda" ? "Tanda del Descargador" : "")} ${formatTime(player.time)} / ${formatTime(player.duration)}`
                : saved.length ? `${saved.length} guardada(s) · ${bytes(savedBytes)} en este aparato` : "Elige una canción ♫"}
            </small>
            <input type="range" className="mm-seek" min="0" max={player.duration || 0} step="0.1"
              value={Math.min(player.time, player.duration || 0)} onChange={(e) => player.seek(Number(e.target.value))}
              disabled={!player.currentFile} aria-label="Avance de la canción"
              style={{ "--pct": `${player.duration ? (player.time / player.duration) * 100 : 0}%` }} />
          </div>
          <div className="mm-now-buttons">
            <button type="button" className={player.shuffle ? "is-on" : undefined} onClick={() => player.setShuffle(!player.shuffle)}
              aria-pressed={player.shuffle} aria-label="Aleatorio" title="Aleatorio">🔀</button>
            <button type="button" onClick={player.prev} disabled={!player.currentFile} aria-label="Anterior" title="Anterior"><Icon name="prev" /></button>
            <button type="button" className="mm-now-main" onClick={() => (player.currentFile ? player.toggle() : playAll(player.shuffle))}
              disabled={!player.currentFile && !shown.length} aria-label={player.playing ? "Pausar" : "Reproducir"}>
              {player.loading ? <span className="track-play-spinner" aria-hidden="true" /> : <Icon name={player.playing ? "pause" : "play"} />}
            </button>
            <button type="button" onClick={player.next} disabled={!player.currentFile} aria-label="Siguiente" title="Siguiente"><Icon name="next" /></button>
            <button type="button" className={player.repeat !== "off" ? "is-on" : undefined} onClick={player.cycleRepeat}
              aria-label={`Repetir: ${{ off: "no", all: "todas", one: "una" }[player.repeat]}`}
              title={{ off: "Repetir", all: "Repetir todas", one: "Repetir esta" }[player.repeat]}>
              {player.repeat === "one" ? "🔂" : "🔁"}
            </button>
          </div>
          <button type="button" className="mm-btn mm-viz" onClick={() => onOpenApp("reproductor")} title="Abrir el Reproductor con visualizaciones">◐ Visualizador</button>
        </footer>
        {player.error && player.source === "local" && <p className="mm-error">{player.error}</p>}
        {dragging && <div className="mm-drop" aria-hidden="true">Suelta aquí tus canciones ♪</div>}
      </div>
    </DraggableWindow>
  );
}
