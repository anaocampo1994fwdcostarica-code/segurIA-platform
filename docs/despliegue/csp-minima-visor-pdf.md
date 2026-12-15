# CSP mínima para el visor PDF (PDF.js)

Estado: guía verificada en Chrome con la compilación de producción y un encabezado CSP inyectado
(2026-12-09, `pdfjs-dist` 6.5.438). No se modificó Helmet ni la configuración del backend. El frontend
se sirve desde Vercel (sitio estático); estas directivas se aplican allí (`headers` de `vercel.json`)
o en el servidor que entregue `frontend/dist`.

## Cómo carga el visor sus recursos

| Recurso | Origen | Directiva |
| --- | --- | --- |
| JavaScript de la aplicación y de PDF.js (carga diferida) | `/assets/*.js` | `script-src 'self'` |
| Worker de PDF.js | `/assets/pdf.worker.min-<hash>.mjs`, **mismo origen** (no `blob:`: PDF.js solo crea un envoltorio `blob:` si el worker es de otro origen) | `worker-src 'self'` |
| Fuentes estándar, CMaps, perfil ICC, wasm | `/pdfjs/standard_fonts`, `/pdfjs/cmaps`, `/pdfjs/iccs`, `/pdfjs/wasm` (copiados por `vite-plugins/pdfjs-assets.ts`) | `connect-src 'self'` (los pide el worker con `fetch`) |
| PDF del documento | `/api/...` con `Authorization` (ya pasa por el origen público vía rewrite de Vercel) | `connect-src 'self'` |
| Lienzo (canvas) y descarga | `<canvas>`, `blob:` temporal para «Descargar PDF» | `img-src 'self' data: blob:` |
| Tipografía de la app y fuentes del PDF | `/assets/*.woff2`; PDF.js carga las fuentes del PDF con la API `FontFace` | `font-src 'self' data:` |

## Política mínima recomendada

```
Content-Security-Policy:
  default-src 'none';
  script-src 'self' 'wasm-unsafe-eval';
  worker-src 'self';
  connect-src 'self';
  img-src 'self' data: blob:;
  font-src 'self' data:;
  style-src 'self';
  base-uri 'self';
  form-action 'self';
  frame-ancestors 'none'
```

Si la aplicación usa estilos en línea (atributos `style` de React), añadir `style-src-attr 'unsafe-inline'`
o `style-src 'self' 'unsafe-inline'`; el visor mismo no lo necesita (las dimensiones del canvas se asignan
por CSSOM, que la CSP no bloquea). Las directivas de la aplicación (p. ej. `connect-src` hacia otro host
de API si no se usa el rewrite) se suman a esta base; no se sustituyen.

## Sobre `'wasm-unsafe-eval'`

- PDF.js usa WebAssembly para decodificar JBIG2 y JPEG 2000, convertir colores ICC (qcms) y compilar
  funciones PostScript. Compilar wasm exige `'wasm-unsafe-eval'` en `script-src` (también para el worker).
- **No es `'unsafe-eval'`**: no permite `eval` ni `new Function`; PDF.js 6 no los utiliza.
- Si la política no puede incluirlo, el visor **sigue funcionando**: PDF.js captura el fallo y usa
  alternativas en JavaScript (verificado en Chrome con un PDF de función PostScript sin `'wasm-unsafe-eval'`;
  se publican también los `*_nowasm_fallback.js`, cargados por `import()` del mismo origen). Se pierde
  rendimiento y la conversión ICC precisa.

## Qué no debe hacerse

- No abrir CDN (`cdn.jsdelivr.net`, `unpkg.com`, etc.) en ninguna directiva: el worker, las fuentes, los
  CMaps y los wasm son locales. No usar `workerSrc` externo.
- No añadir `'unsafe-eval'`, `'unsafe-inline'` en `script-src` ni comodines (`*`, `https:`).
- No debilitar Helmet del backend (`helmet()` con valores por defecto) por el visor: el backend solo sirve
  JSON y el PDF descargado, no la interfaz.
- El visor no ejecuta scripts del PDF: solo dibuja en canvas (sin capa de anotaciones ni
  `PDFScriptingManager`; no se publica `pdf.sandbox` ni `quickjs-eval*`), XFA desactivado y sin descarga
  automática de red desde PDF.js (los bytes ya están en memoria).

## Cómo verificarlo

1. `npm run build` en `frontend/` y revisar que existan `dist/pdfjs/{standard_fonts,cmaps,iccs,wasm}`.
2. Servir `dist` con el encabezado anterior (`vercel dev`, `vite preview` con un proxy que añada el
   encabezado, o la plantilla `headers` de Vercel).
3. Abrir un PDF en el visor con DevTools abiertas: Console sin avisos `Content Security Policy` y Network sin
   respuestas 4xx. Prueba negativa: con `worker-src 'none'` Chrome bloquea el worker y el visor muestra error.
