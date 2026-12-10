import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import type { Plugin } from "vite";

/**
 * Publica en `/pdfjs/` los recursos oficiales de `pdfjs-dist` que el worker necesita para
 * dibujar PDF sin CDN: fuentes estándar, CMaps, perfil ICC y wasm de imágenes/color.
 * - `vite dev`: los sirve desde `node_modules` (solo lista blanca, sin recorrido de rutas).
 * - `vite build`: los emite como archivos estáticos en `dist/pdfjs/` (no entran al bundle JS;
 *   el navegador los descarga bajo demanda cuando un PDF los exige).
 * Sin dependencias nuevas. No se incluyen `quickjs-eval*` ni `pdf.sandbox`: son del scripting
 * de PDF, que esta aplicación no ejecuta.
 */

/** Ruta pública (con barras) bajo la que se publican los recursos. */
export const PDFJS_PUBLIC_PATH = "pdfjs/";

interface AssetGroup {
  dir: string;
  accept: (name: string) => boolean;
}

const GROUPS: AssetGroup[] = [
  { dir: "standard_fonts", accept: (n) => /\.(pfb|ttf)$|^LICENSE_/.test(n) },
  { dir: "cmaps", accept: (n) => /\.bcmap$|^LICENSE$/.test(n) },
  { dir: "iccs", accept: (n) => /\.icc$|^LICENSE$/.test(n) },
  {
    dir: "wasm",
    accept: (n) =>
      /^(jbig2|openjpeg|qcms_bg)\.wasm$/.test(n) ||
      /^(jbig2|openjpeg)_nowasm_fallback\.js$/.test(n) ||
      /^LICENSE_(?!.*QUICKJS)/.test(n),
  },
];

const MIME: Record<string, string> = {
  ".wasm": "application/wasm",
  ".js": "text/javascript",
  ".icc": "application/octet-stream",
};

function packageRoot() {
  return resolve(import.meta.dirname, "..", "node_modules", "pdfjs-dist");
}

function listAssets(root: string) {
  const files: { url: string; file: string }[] = [];
  for (const group of GROUPS) {
    const folder = join(root, group.dir);
    if (!existsSync(folder)) continue;
    for (const name of readdirSync(folder)) {
      if (group.accept(name))
        files.push({ url: `${group.dir}/${name}`, file: join(folder, name) });
    }
  }
  return files;
}

export function pdfjsAssets(): Plugin {
  const root = packageRoot();
  return {
    name: "seguria-pdfjs-assets",
    configureServer(server) {
      const index = new Map(listAssets(root).map((a) => [a.url, a.file]));
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0] ?? "";
        const prefix = `/${PDFJS_PUBLIC_PATH}`;
        if (!path.startsWith(prefix)) return next();
        const file = index.get(decodeURIComponent(path.slice(prefix.length)));
        if (!file) {
          res.statusCode = 404;
          res.end();
          return;
        }
        res.setHeader(
          "Content-Type",
          MIME[extname(file)] ?? "application/octet-stream",
        );
        res.setHeader("Cache-Control", "no-cache");
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const asset of listAssets(root)) {
        this.emitFile({
          type: "asset",
          fileName: `${PDFJS_PUBLIC_PATH}${asset.url}`,
          source: readFileSync(asset.file),
        });
      }
    },
  };
}
