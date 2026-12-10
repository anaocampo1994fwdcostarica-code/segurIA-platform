import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { pdfjsAssets } from "./vite-plugins/pdfjs-assets.ts";
import { assertManualViteEnvironment } from "./src/manual-vite-environment.js";

// El proxy SOLO funciona con `npm run dev`. Reenvía /api al backend local para
// usar rutas relativas sin habilitar CORS. No sustituye la configuración de CORS
// ni las políticas de seguridad que se definirán para staging y producción.
export default defineConfig(({ mode }) => {
  const manual = mode === "manual";
  const modeEnv = loadEnv(mode, process.cwd(), "VITE_");
  if (manual) {
    assertManualViteEnvironment({
      VITE_API_URL: process.env.VITE_API_URL ?? modeEnv.VITE_API_URL,
      VITE_APP_ENV: process.env.VITE_APP_ENV ?? modeEnv.VITE_APP_ENV,
    });
  }
  return {
    plugins: [react(), pdfjsAssets()],
    server: {
      // Solo loopback (no expone el servidor a la red). Abrir con http://localhost:5173;
      // El proxy mantiene IPv4 explícito hacia el backend.
      host: "localhost",
      port: manual ? 5174 : 5173,
      strictPort: true,
      proxy: {
        "/api": {
          target: manual ? "http://127.0.0.1:3001" : "http://127.0.0.1:3000",
          changeOrigin: false,
        },
      },
    },
    preview: {
      host: "127.0.0.1",
      port: 4173,
      strictPort: true,
    },
  };
});
