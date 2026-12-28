import { STORAGE_KEY } from "./config";

// Guarda o borra el id de la tanda activa en sessionStorage.
export function remember(id) {
  try {
    if (id) sessionStorage.setItem(STORAGE_KEY, id);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch { /* opcional */ }
}

// Enlace con que se pidió cada tanda (para "Volver a bajar" en Mi música › Descargadas).
const LINKS_KEY = "karitop3-job-links";
export function saveLink(id, link) {
  try {
    const map = JSON.parse(localStorage.getItem(LINKS_KEY) || "{}");
    map[id] = link;
    const keys = Object.keys(map);
    for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete map[k];
    localStorage.setItem(LINKS_KEY, JSON.stringify(map));
  } catch { /* opcional */ }
}
export function linkFor(id) {
  try {
    return JSON.parse(localStorage.getItem(LINKS_KEY) || "{}")[id] || "";
  } catch {
    return "";
  }
}

// Recupera el id de la tanda activa (si se recargó la página).
export function recover() {
  try {
    return sessionStorage.getItem(STORAGE_KEY) || "";
  } catch {
    return "";
  }
}