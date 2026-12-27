import { useEffect, useRef, useState } from "react";

// El Mii de Jaz paseando por la pradera del fondo, detrás de todo.
// Camina un rato, a veces se detiene mirando al frente y se da vuelta en los bordes.
// Las piernas se animan por separado (la misma imagen recortada) para simular pasos.
const BASE = import.meta.env.BASE_URL;
const POSES = {
  front: `${BASE}assets/mii/front.webp`,
  left: `${BASE}assets/mii/left.webp`,
  right: `${BASE}assets/mii/right.webp`,
};
const SPEED = 24; // px por segundo
const rand = (a, b) => a + Math.random() * (b - a);

export default function MiiWalker() {
  const ref = useRef(null);
  const [pose, setPose] = useState("front");
  const [walking, setWalking] = useState(false);

  useEffect(() => {
    // Precarga las tres poses para que no parpadee al darse vuelta.
    Object.values(POSES).forEach((src) => { new Image().src = src; });

    const el = ref.current;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const width = () => el.offsetWidth || 60;
    const minX = () => Math.min(window.innerWidth * 0.12, 110); // deja libre la columna de íconos
    const maxX = () => window.innerWidth - width() - 16;
    const st = { x: rand(minX(), Math.max(minX(), maxX())), dir: Math.random() < 0.5 ? -1 : 1, walking: false, until: 0 };
    el.style.transform = `translate3d(${st.x}px,0,0)`;
    if (still) return;

    let raf;
    let last = performance.now();
    st.until = last + rand(1000, 2500);

    function frame(now) {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (now >= st.until) {
        // Cambia entre caminar y descansar.
        st.walking = !st.walking;
        if (st.walking) {
          if (Math.random() < 0.35) st.dir *= -1;
          st.until = now + rand(4000, 10000);
        } else {
          st.until = now + rand(1800, 4500);
        }
        setWalking(st.walking);
        setPose(st.walking ? (st.dir > 0 ? "right" : "left") : "front");
      }
      if (st.walking) {
        st.x += st.dir * SPEED * dt;
        if (st.x <= minX() || st.x >= maxX()) {
          st.x = Math.max(minX(), Math.min(st.x, maxX()));
          st.dir *= -1;
          setPose(st.dir > 0 ? "right" : "left");
        }
        el.style.transform = `translate3d(${st.x}px,0,0)`;
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const onResize = () => {
      st.x = Math.max(minX(), Math.min(st.x, maxX()));
      el.style.transform = `translate3d(${st.x}px,0,0)`;
    };
    window.addEventListener("resize", onResize);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  const src = POSES[pose];
  return (
    <div ref={ref} className={`mii${walking ? " is-walking" : ""}`} aria-hidden="true">
      <span className="mii-shadow" />
      <div className="mii-sprite">
        <img className="mii-part mii-body" src={src} alt="" draggable="false" />
        <img className="mii-part mii-leg mii-leg-l" src={src} alt="" draggable="false" />
        <img className="mii-part mii-leg mii-leg-r" src={src} alt="" draggable="false" />
      </div>
    </div>
  );
}
