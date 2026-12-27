import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { execSync } from "node:child_process";

// Fecha del último commit (la usa el "Escrito" como "última actualización").
// Si git no está disponible, usa el momento de la compilación.
function lastUpdate() {
  try {
    return execSync("git log -1 --format=%cI", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim();
  } catch {
    return new Date().toISOString();
  }
}

export default defineConfig({
  plugins: [react()],
  define: {
    __LAST_UPDATE__: JSON.stringify(lastUpdate()),
  },
  server: {
    proxy: {
      "/api": "http://localhost:4000",
    },
  },
});
