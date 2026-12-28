import { useState } from "react";
import DraggableWindow from "../components/DraggableWindow";
import ConverterCard from "../components/ConverterCard";
import SongList from "../components/SongList";
import Notice from "../components/Notice";

// App "Descargador MP3": ventana con pestañas Enlace y Colección.
// El estado de las descargas (music) vive en App, así una tanda sigue
// avanzando aunque se cierre la ventana.
export default function Downloader({ music, player, library, onSaveToLibrary, prefill, windowProps, onOpenApp }) {
  const [tab, setTab] = useState("link");
  const [url, setUrl] = useState(prefill?.link || "");
  // "Volver a bajar" desde Mi música: pone ese enlace en la pestaña Enlace.
  const [seenPrefill, setSeenPrefill] = useState(prefill);
  if (prefill !== seenPrefill) {
    setSeenPrefill(prefill);
    if (prefill?.link) {
      setUrl(prefill.link);
      setTab("link");
    }
  }
  const count = music.job?.files?.length || 0;

  const tabs = [
    { id: "link", label: "01 · Enlace" },
    { id: "list", label: `02 · Colección (${count})`, disabled: count === 0 },
  ];

  async function submit(event) {
    event.preventDefault();
    const link = url.trim();
    const hasCurrent = Boolean(music.job) || music.processing;
    if (hasCurrent && !window.confirm("Se borrará lo que está ahora en pantalla. ¿Continuar?")) return;
    music.reset();
    setTab("link");
    if (await music.start(link)) setUrl("");
  }

  return (
    <DraggableWindow {...windowProps} tabs={tabs} activeTab={tab} onTab={setTab}>
      {tab === "link" || count === 0 ? (
        <ConverterCard
          url={url}
          setUrl={setUrl}
          onSubmit={submit}
          processing={music.processing}
          starting={music.starting}
          kind={music.kind}
          count={count}
          onCancel={music.cancel}
        />
      ) : (
        <SongList
          files={music.job.files}
          processing={music.processing}
          downloading={music.downloading}
          downloadingId={music.downloadingId}
          all={music.all}
          progress={music.progress}
          onOne={music.downloadOne}
          onAll={music.downloadAll}
          expiresAt={music.job.expiresAt}
          preview={player}
          onOpenPlayer={() => onOpenApp("reproductor")}
          library={library}
          onSave={onSaveToLibrary}
          onOpenLibrary={() => onOpenApp("musica")}
        />
      )}

      <div className="feedback-stack">
        {music.warning && <Notice tone="info">{music.warning}</Notice>}
        {(music.error || music.job?.error) && <Notice>{music.error || music.job.error}</Notice>}
        {music.job?.status === "cancelled" && (
          <Notice tone="info">
            Tanda cancelada. Estas son las canciones que alcanzaron a guardarse. Puedes pegar otro enlace.
          </Notice>
        )}
        {music.success && <Notice tone="success">{music.success}</Notice>}
        {library?.busy && <Notice tone="info">{library.busy.label}</Notice>}
        {!library?.busy && (library?.notice || library?.error) && (
          <Notice tone={library.error ? undefined : "success"}>{library.error || library.notice}</Notice>
        )}
      </div>
    </DraggableWindow>
  );
}
