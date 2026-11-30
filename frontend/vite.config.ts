import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// El proxy SOLO funciona con `npm run dev`. Reenvía /api al backend local para
// usar rutas relativas sin habilitar CORS. No sustituye la configuración de CORS
// ni las políticas de seguridad que se definirán para staging y producción.
export default defineConfig({
  plugins: [react()],
  server: {
    // Solo IPv4 local (no expone el servidor a la red). Abrir con http://127.0.0.1:5173;
    // "localhost" puede resolverse a IPv6 (::1) y no conectar.
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3000",
        changeOrigin: false,
      },
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});
