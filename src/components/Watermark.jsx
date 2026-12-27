// Marca de agua abajo a la derecha, como las copias de evaluación de Windows XP.
// La "compilación" es la fecha del último commit (la pone vite.config.js al compilar).
// eslint-disable-next-line no-undef
const UPDATED = new Date(typeof __LAST_UPDATE__ !== "undefined" ? __LAST_UPDATE__ : Date.now());
const pad = (n) => String(n).padStart(2, "0");
const BUILD = `${UPDATED.getFullYear()}.${pad(UPDATED.getMonth() + 1)}${pad(UPDATED.getDate())}`;

export default function Watermark() {
  return (
    <div className="watermark" aria-label="Karito XP, Edición Jaz">
      <span className="watermark-title">Karito XP </span>
      <span>Compilación {BUILD}</span>
    </div>
  );
}
