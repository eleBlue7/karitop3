import { useEffect, useState } from "react";

// "Instalar" la página como app (Chrome/Edge en Android y PC). El navegador avisa con
// "beforeinstallprompt" cuando se puede; se guarda ese aviso y se muestra cuando ella toque
// "Instalar" en el menú inicio. Si ya se abrió como app, no se ofrece.
const standalone = () =>
  window.matchMedia?.("(display-mode: standalone), (display-mode: fullscreen)").matches || navigator.standalone === true;

export function useInstall() {
  const [prompt, setPrompt] = useState(null);
  const [installed, setInstalled] = useState(standalone);

  useEffect(() => {
    const onPrompt = (e) => {
      e.preventDefault();
      setPrompt(e);
    };
    const onInstalled = () => {
      setInstalled(true);
      setPrompt(null);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  async function install() {
    if (!prompt) return;
    prompt.prompt();
    const { outcome } = await prompt.userChoice.catch(() => ({}));
    if (outcome === "accepted") setInstalled(true);
    setPrompt(null);
  }

  return { canInstall: Boolean(prompt) && !installed, installed, install };
}
