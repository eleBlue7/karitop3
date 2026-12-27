import { useEffect, useRef } from "react";

// Visualizaciones estilo Winamp / Windows Media Player dibujadas en un canvas.
// Leen el AnalyserNode del reproductor; si no hay música sonando, muestran
// una animación suave para que la pantalla nunca quede negra.
// Los nombres de los modos están en visualizerModes.js.

const BARS = 48;
const TOP_BIN = 700; // sobre ~15 kHz casi no hay energía

// Promedio de un tramo logarítmico del espectro (0..1): los graves no se apelotonan.
function band(freq, i, n) {
  const lo = Math.floor(Math.pow(TOP_BIN, i / n));
  const hi = Math.max(lo + 1, Math.floor(Math.pow(TOP_BIN, (i + 1) / n)));
  let sum = 0;
  for (let k = lo; k < hi; k++) sum += freq[k];
  return sum / (hi - lo) / 255;
}

function bass(freq) {
  let sum = 0;
  for (let k = 1; k < 10; k++) sum += freq[k];
  return sum / 9 / 255;
}

function fade(g, W, H, alpha) {
  g.globalCompositeOperation = "source-over";
  g.fillStyle = `rgba(6, 2, 14, ${alpha})`;
  g.fillRect(0, 0, W, H);
}

const DRAW = {
  // Espectro clásico: barras arcoíris con tapitas que caen y reflejo.
  barras(g, W, H, t, s) {
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#0b0418");
    bg.addColorStop(1, "#1d0b33");
    g.globalCompositeOperation = "source-over";
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);
    const base = H * 0.78;
    const gap = Math.max(1, W / BARS * 0.18);
    const bw = W / BARS - gap;
    for (let i = 0; i < BARS; i++) {
      const v = Math.min(1, band(s.freq, i, BARS) * 1.15);
      const h = Math.max(2, v * base * 0.95);
      const x = i * (bw + gap) + gap / 2;
      const hue = (i / BARS) * 300 + t * 40;
      const grad = g.createLinearGradient(0, base - h, 0, base);
      grad.addColorStop(0, `hsl(${hue % 360} 100% 72%)`);
      grad.addColorStop(1, `hsl(${(hue + 60) % 360} 90% 45%)`);
      g.fillStyle = grad;
      g.fillRect(x, base - h, bw, h);
      // reflejo
      g.globalAlpha = 0.22;
      g.fillRect(x, base + 2, bw, h * 0.28);
      g.globalAlpha = 1;
      // tapita
      s.peaks[i] = Math.max(h, (s.peaks[i] || 0) - H * 0.006);
      g.fillStyle = "#fff";
      g.fillRect(x, base - s.peaks[i] - 3, bw, 2);
    }
  },

  // Osciloscopio con estela de neón.
  onda(g, W, H, t, s) {
    fade(g, W, H, 0.2);
    g.lineWidth = Math.max(2, H / 140);
    for (let layer = 0; layer < 2; layer++) {
      const hue = (t * 60 + layer * 150) % 360;
      g.strokeStyle = `hsl(${hue} 100% 62%)`;
      g.shadowColor = g.strokeStyle;
      g.shadowBlur = 10;
      g.beginPath();
      const n = s.wave.length;
      for (let i = 0; i < n; i += 4) {
        const v = (s.wave[i] - 128) / 128;
        const x = (i / n) * W;
        const y = H / 2 + v * H * 0.42 * (layer ? -0.7 : 1);
        if (i) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
    g.shadowBlur = 0;
  },

  // Rayos que giran alrededor de un núcleo que late con los graves.
  galaxia(g, W, H, t, s) {
    fade(g, W, H, 0.16);
    const cx = W / 2;
    const cy = H / 2;
    const R = Math.min(W, H);
    const b = bass(s.freq);
    const core = R * (0.1 + b * 0.12);
    const rays = 96;
    g.lineWidth = Math.max(1.5, R / 200);
    for (let i = 0; i < rays; i++) {
      const v = band(s.freq, i % (rays / 2), rays / 2);
      const a = (i / rays) * Math.PI * 2 + t * 0.35;
      const len = core + v * R * 0.42;
      g.strokeStyle = `hsl(${(i * 3.75 + t * 50) % 360} 100% ${50 + v * 15}%)`;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * core, cy + Math.sin(a) * core);
      g.lineTo(cx + Math.cos(a) * len, cy + Math.sin(a) * len);
      g.stroke();
    }
    const glow = g.createRadialGradient(cx, cy, 0, cx, cy, core * 1.4);
    glow.addColorStop(0, `hsla(${(t * 50 + 300) % 360} 100% 78% / .85)`);
    glow.addColorStop(1, "transparent");
    g.fillStyle = glow;
    g.beginPath();
    g.arc(cx, cy, core * 1.4, 0, Math.PI * 2);
    g.fill();
  },

  // Efecto "MilkDrop": la imagen anterior se agranda y gira, dejando un túnel.
  tunel(g, W, H, t, s) {
    const b = bass(s.freq);
    g.save();
    g.globalCompositeOperation = "source-over";
    g.globalAlpha = 0.93;
    g.translate(W / 2, H / 2);
    g.rotate(0.008 + b * 0.02);
    const z = 1.025 + b * 0.04;
    g.scale(z, z);
    g.drawImage(g.canvas, -W / 2, -H / 2, W, H);
    g.restore();
    fade(g, W, H, 0.07);
    const R = Math.min(W, H) * (0.12 + b * 0.08);
    g.lineWidth = Math.max(2, H / 160);
    g.strokeStyle = `hsl(${(t * 70) % 360} 100% 62%)`;
    g.beginPath();
    const n = s.wave.length;
    for (let i = 0; i <= n; i += 8) {
      const v = (s.wave[i % n] - 128) / 128;
      const a = (i / n) * Math.PI * 2;
      const r = R + v * R * 0.9;
      const x = W / 2 + Math.cos(a) * r;
      const y = H / 2 + Math.sin(a) * r;
      if (i) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.closePath();
    g.stroke();
  },
};

export default function Visualizer({ getAnalyser, playing, mode, active }) {
  const ref = useRef(null);
  const live = useRef({ playing, mode });
  useEffect(() => {
    live.current = { playing, mode };
  }, [playing, mode]);

  useEffect(() => {
    if (!active) return;
    const cv = ref.current;
    const g = cv.getContext("2d");
    const s = {
      freq: new Uint8Array(1024),
      wave: new Uint8Array(2048),
      peaks: new Float32Array(BARS),
    };
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let raf;
    let lastMode = "";
    const t0 = performance.now();

    function frame(now) {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.round(cv.clientWidth * dpr);
      const h = Math.round(cv.clientHeight * dpr);
      const mode = live.current.mode;
      if (cv.width !== w || cv.height !== h || mode !== lastMode) {
        cv.width = w;
        cv.height = h;
        g.fillStyle = "#06020e";
        g.fillRect(0, 0, w, h);
        lastMode = mode;
      }
      const t = (now - t0) / 1000;
      const an = getAnalyser();
      if (an && live.current.playing) {
        an.getByteFrequencyData(s.freq);
        an.getByteTimeDomainData(s.wave);
      } else {
        // Sin música: olas suaves de relleno.
        for (let i = 0; i < s.freq.length; i++) {
          s.freq[i] = (Math.sin(i * 0.09 - t * 2.2) * 0.5 + 0.5) * 70 * Math.max(0, 1 - i / 700);
        }
        for (let i = 0; i < s.wave.length; i++) {
          s.wave[i] = 128 + Math.sin(i * 0.012 + t * 2.5) * 14 + Math.sin(i * 0.05 - t * 4) * 5;
        }
      }
      if (w && h) (DRAW[mode] || DRAW.barras)(g, w, h, t, s);
      if (!still) raf = requestAnimationFrame(frame);
    }

    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [active, getAnalyser]);

  return <canvas ref={ref} className="visualizer" aria-hidden="true" />;
}
