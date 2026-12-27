// Fondos de pantalla disponibles en Configuración.
// Para sumar uno: pon el original en assets-src/fondos/, corre procesar.py
// (genera public/assets/fondos/<archivo>.webp y su miniatura) y agrégalo aquí.
const BASE = import.meta.env.BASE_URL;

// Suelo por donde camina el Mii de Jaz, en proporciones de la imagen (0 arriba, 1 abajo):
// "points" es la altura del suelo repartida de izquierda a derecha y "depth" cuánto más
// abajo pisa. En Bliss es la cima de la colina (medida en la foto, ver assets-src/fondos).
const BLISS_HILL = {
  size: [1920, 1200],
  depth: 0.014,
  points: [
    .553, .551, .549, .545, .541, .538, .535, .533, .532, .530, .530, .529, .529, .529, .529, .530, .532,
    .533, .535, .537, .540, .542, .545, .548, .551, .554, .557, .560, .564, .567, .571, .575, .578, .581,
    .585, .590, .593, .596, .600, .604, .606, .610, .614, .617, .621, .624, .627, .629, .630,
  ],
};
// En The End of Evangelion camina por la arena blanca, delante de todo.
const EVA_SAND = { size: [1920, 1080], depth: 0, points: [0.875, 0.875] };

export const WALLPAPERS = [
  { id: "bliss-rosa", name: "Pradera rosa", file: "bliss-rosa", color: "#c98fd0", ground: BLISS_HILL },
  { id: "bliss-azul", name: "Bliss clásico", file: "bliss-azul", color: "#3a7bd5", ground: BLISS_HILL },
  { id: "the-end-of-eva", name: "The End of Evangelion", file: "the-end-of-eva", color: "#1b1540", ground: EVA_SAND },
];

export const DEFAULT_WALLPAPER = WALLPAPERS[0].id;

export const wallpaperUrl = (w) => `${BASE}assets/fondos/${w.file}.webp`;
export const wallpaperThumb = (w) => `${BASE}assets/fondos/mini/${w.file}.webp`;
export const getWallpaper = (id) => WALLPAPERS.find((w) => w.id === id) || WALLPAPERS[0];
