import { useEffect, useState } from "react";

// Globo de "versión nueva" sobre la bandeja, como los avisos de Windows XP.
// Cada cierto rato (y al volver a la app) pide la página a Netlify sin caché y compara
// el script principal: si cambió, hay un deploy nuevo y basta recargar.
const EVERY = 10 * 60_000;
const scriptOf = (html) => html.match(/<script[^>]+type="module"[^>]+src="([^"]+)"/)?.[1] || "";

export default function UpdateBalloon() {
  const [ready, setReady] = useState(false);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const mine = document.querySelector('script[type="module"][src]')?.getAttribute("src") || "";
    let alive = true;
    async function check() {
      if (!navigator.onLine || document.hidden) return;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}?v=${Date.now()}`, { cache: "no-store" });
        const latest = scriptOf(await res.text());
        if (alive && latest && mine && latest !== mine) setReady(true);
      } catch { /* sin red: se intenta después */ }
    }
    const id = setInterval(check, EVERY);
    const onVisible = () => !document.hidden && check();
    document.addEventListener("visibilitychange", onVisible);
    const first = setTimeout(check, 15_000);
    return () => {
      alive = false;
      clearInterval(id);
      clearTimeout(first);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  if (!ready || hidden) return null;
  return (
    <div className="update-balloon" role="status">
      <button type="button" className="update-close" onClick={() => setHidden(true)} aria-label="Cerrar">✕</button>
      <strong>✨ Hay una versión nueva de Karito XP</strong>
      <p>El ele agregó cosas. Actualiza para verlas (tu música y tus listas no se pierden).</p>
      <button type="button" className="xp-button is-default" onClick={() => location.reload()}>Actualizar</button>
    </div>
  );
}
