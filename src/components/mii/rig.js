// Esqueleto del Mii de Jaz. Las capas salen de assets-src/mii/rig.py y miden lo mismo:
// el recorte de la foto original desde (49, 114), de 401 × 1068 px.
// El SVG usa esas medidas como viewBox (0 0 401 1068); OX/OY pasan de la foto a ese espacio.
const BASE = import.meta.env.BASE_URL;

export const BOX = { w: 401, h: 1068 };
export const OX = 49;
export const OY = 114;

export const layer = (name) => `${BASE}assets/mii/${name}.webp`;
export const LAYERS = ["pierna-i", "pierna-d", "torso", "brazo-i", "brazo-d", "cabeza", "flequillo", "manzana"];

// Puntos de giro, en píxeles de la foto: cadera de cada pierna, hombros, cuello, base de la manzana.
const PIVOTS = {
  root: [250, 1172],
  legL: [212, 925],
  legR: [290, 925],
  armL: [184, 712],
  armR: [318, 712],
  head: [255, 652],
  apple: [251, 230],
};
export const origin = (part) => `${PIVOTS[part][0] - OX}px ${PIVOTS[part][1] - OY}px`;
