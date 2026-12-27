import { useEffect, useState } from "react";
import { DEFAULT_WALLPAPER, WALLPAPERS, getWallpaper, wallpaperUrl } from "../lib/wallpapers";

// Preferencias del mini sistema, guardadas en el navegador (localStorage):
// quedan al recargar o volver otro día, en ese mismo navegador y dispositivo.
// Si hay otra pestaña de la página abierta, se actualiza sola al cambiarlas.
const KEY = "karitop3-settings";
const DEFAULTS = { wallpaper: DEFAULT_WALLPAPER };

function read() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    const s = { ...DEFAULTS, ...saved };
    if (!WALLPAPERS.some((w) => w.id === s.wallpaper)) s.wallpaper = DEFAULT_WALLPAPER;
    return s;
  } catch {
    return { ...DEFAULTS };
  }
}

function write(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // modo privado o almacenamiento bloqueado: funciona igual, solo que no se recuerda
  }
}

export function useSettings() {
  const [settings, setSettings] = useState(read);

  // Otra pestaña cambió la configuración.
  useEffect(() => {
    const onStorage = (e) => {
      if (e.key === KEY) setSettings(read());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function update(patch) {
    setSettings((s) => {
      const next = { ...s, ...patch };
      write(next);
      return next;
    });
  }

  // Cambia el fondo cuando la imagen ya cargó, para que no quede un instante en blanco.
  function setWallpaper(id) {
    const img = new Image();
    const apply = () => update({ wallpaper: id });
    img.onload = apply;
    img.onerror = apply;
    img.src = wallpaperUrl(getWallpaper(id));
  }

  const reset = () => setWallpaper(DEFAULT_WALLPAPER);

  return { ...settings, setWallpaper, reset };
}
