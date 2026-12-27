// Fondos de pantalla disponibles en Configuración.
// Para sumar uno: pon el original en assets-src/fondos/, corre procesar.py
// (genera public/assets/fondos/<archivo>.webp y su miniatura) y agrégalo aquí.
const BASE = import.meta.env.BASE_URL;

export const WALLPAPERS = [
  { id: "bliss-rosa", name: "Pradera rosa", file: "bliss-rosa", color: "#c98fd0" },
  { id: "bliss-azul", name: "Bliss clásico", file: "bliss-azul", color: "#3a7bd5" },
  { id: "the-end-of-eva", name: "The End of Evangelion", file: "the-end-of-eva", color: "#1b1540" },
];

export const DEFAULT_WALLPAPER = WALLPAPERS[0].id;

export const wallpaperUrl = (w) => `${BASE}assets/fondos/${w.file}.webp`;
export const wallpaperThumb = (w) => `${BASE}assets/fondos/mini/${w.file}.webp`;
export const getWallpaper = (id) => WALLPAPERS.find((w) => w.id === id) || WALLPAPERS[0];
