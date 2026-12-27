import { useId } from "react";

// La cara del Mii de Jaz dibujada en vectores encima de la cabeza sin rasgos.
// Coordenadas en píxeles de la foto original (el grupo de afuera las corre al recorte).
// El ojo derecho es el izquierdo reflejado en x = 255; las pupilas se mueven con --lx / --ly.

const INK = "#1d1512";
const BROW = "#4a2c20";
const EYE = { cx: 190, cy: 476, r: 25 };
// Pestaña: arco sobre el ojo, ala hacia afuera y una rayita hacia abajo, como en la foto.
const LASH_ARC = "M230.5 469.6A41 41 0 0 0 153.8 456.8";
const LASH_WING = "M153.8 456.8L124 453M152 458L150 475";

function Eye({ kind, clip }) {
  const { cx, cy, r } = EYE;
  const lash = kind === "open" || kind === "wide" || kind === "half";
  return (
    <g>
      {lash && <path d={LASH_ARC} />}
      {lash && <path d={LASH_WING} />}
      {kind === "open" && <circle className="mii-pupil" cx={cx} cy={cy} r={r} fill={INK} stroke="none" />}
      {kind === "wide" && (
        <g className="mii-pupil">
          <circle cx={cx} cy={cy} r={20} fill={INK} stroke="none" />
          <circle cx={cx - 7} cy={cy - 8} r={5.5} fill="#fff" stroke="none" />
        </g>
      )}
      {kind === "half" && (
        <>
          <circle className="mii-pupil" cx={cx} cy={cy} r={r} fill={INK} stroke="none" clipPath={`url(#${clip})`} />
          <path d={`M${cx - 28} ${cy - 1}H${cx + 28}`} />
        </>
      )}
      {/* Ojo cerrado: el párpado sigue hasta la pestaña de afuera. */}
      {kind === "closed" && <path d={`M${cx + 24} ${cy - 2}Q${cx} ${cy + 16} ${cx - 30} ${cy - 4}L${cx - 58} ${cy - 12}`} />}
      {kind === "happy" && <path d={`M${cx - 24} ${cy + 12}Q${cx} ${cy - 22} ${cx + 24} ${cy + 12}`} strokeWidth="8" />}
      {kind === "heart" && (
        <path
          d="M0 9C-15-1-13-17 0-9C13-17 15-1 0 9Z"
          transform={`translate(${cx} ${cy}) scale(2)`}
          fill="#e8336d"
          stroke="none"
        />
      )}
    </g>
  );
}

const MOUTHS = {
  frown: <path d="M206 595C224 576 282 575 301 601" />,
  smile: <path d="M212 584C230 603 278 603 296 584" />,
  grin: <path d="M211 583C232 589 276 589 297 583C292 612 216 612 211 583Z" fill="#6b1f24" strokeWidth="6" />,
  o: <ellipse cx="254" cy="592" rx="11" ry="14" fill={INK} stroke="none" />,
  small: <ellipse cx="254" cy="592" rx="7" ry="6" fill={INK} stroke="none" />,
  flat: <path d="M226 592H282" />,
  wavy: <path d="M216 595Q228 584 240 595T264 595T288 595" />,
  sing: <ellipse className="mii-sing" cx="254" cy="592" rx="13" ry="11" fill="#6b1f24" stroke={INK} strokeWidth="5" />,
};

export default function MiiFace({ face, blink }) {
  const clip = useId().replace(/:/g, "");
  let eyes = face.eyes;
  if (blink && (eyes === "open" || eyes === "wide" || eyes === "half")) eyes = "closed";
  return (
    <g className="mii-face" data-brows={face.brows} fill="none" stroke={INK} strokeWidth="6.5" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <clipPath id={clip}>
          <rect x="150" y={EYE.cy - 1} width="90" height="60" />
        </clipPath>
      </defs>
      {face.blush && (
        <g fill="#ff6f9c" stroke="none" opacity=".38">
          <ellipse cx="178" cy="560" rx="24" ry="11" />
          <ellipse cx="334" cy="560" rx="24" ry="11" />
        </g>
      )}
      <polygon className="mii-brow mii-brow-l" points="223,389 170,386 152,414 223,408" fill={BROW} stroke="none" />
      <polygon className="mii-brow mii-brow-r" points="271,391 330,386 350,414 271,406" fill={BROW} stroke="none" />
      <g className="mii-eye-l">
        <Eye kind={eyes} clip={clip} />
      </g>
      <g className="mii-eye-r" transform="translate(510 0) scale(-1 1)">
        <Eye kind={eyes} clip={clip} />
      </g>
      {MOUTHS[face.mouth] || MOUTHS.frown}
    </g>
  );
}
