import DraggableWindow from "../components/DraggableWindow";
import { WALLPAPERS, getWallpaper, wallpaperThumb, wallpaperUrl } from "../lib/wallpapers";

// App "Configuración" (solo desde el menú inicio): como "Propiedades de pantalla" de XP.
// El fondo se aplica al elegirlo y queda guardado en este navegador.
export default function Settings({ settings, windowProps }) {
  const current = getWallpaper(settings.wallpaper);

  return (
    <DraggableWindow {...windowProps} tabs={[{ id: "escritorio", label: "Escritorio" }]} activeTab="escritorio" onTab={() => {}}>
      <div className="settings">
        <div className="settings-monitor" aria-hidden="true">
          <div className="settings-screen" style={{ backgroundImage: `url("${wallpaperUrl(current)}")`, backgroundColor: current.color }} />
          <div className="settings-stand" />
        </div>

        <fieldset className="settings-group">
          <legend>Fondo de pantalla</legend>
          <div className="settings-walls" role="radiogroup" aria-label="Fondo de pantalla">
            {WALLPAPERS.map((w) => {
              const selected = w.id === current.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className={`settings-wall${selected ? " is-selected" : ""}`}
                  onClick={() => settings.setWallpaper(w.id)}
                  title={w.name}
                >
                  <img src={wallpaperThumb(w)} alt="" loading="lazy" width="120" height="68" />
                  <span>{w.name}</span>
                </button>
              );
            })}
          </div>
        </fieldset>

        <p className="settings-note">
          Tu elección se guarda en este navegador: la verás igual al volver, pero en otro dispositivo
          (o en modo incógnito) aparece el fondo por defecto.
        </p>

        <div className="settings-actions">
          <button type="button" className="xp-button" onClick={settings.reset}>Restablecer</button>
          <button type="button" className="xp-button is-default" onClick={windowProps.onClose}>Aceptar</button>
        </div>
      </div>
    </DraggableWindow>
  );
}
