# SegurIA · Frontend

Interfaz web de SegurIA: React 19, TypeScript 6.0.3 (modo estricto, ADR 0015), Vite 8 y React Router 7.
Arquitectura: `docs/arquitectura/08-arquitectura.md` §8.

> **Estado:** esqueleto técnico. No hay módulos funcionales, autenticación ni identidad visual definitiva.

## Versiones instaladas

| Paquete                                       | Versión                     |
| --------------------------------------------- | --------------------------- |
| react, react-dom                              | 19.3.1                      |
| react-router-dom                              | 7.18.7                      |
| vite                                          | 8.4.0                       |
| @vitejs/plugin-react                          | 6.3.0                       |
| typescript                                    | 6.0.3 (fijada con `~6.0.3`) |
| @types/react / @types/react-dom / @types/node | 19.3.3 / 19.3.0 / 24.19.4   |

## Desarrollo

La CI ejecuta `lint`, `format:check`, `typecheck`, `test:coverage` y `build`
con `npm ci` y el lockfile del frontend. No requiere que el backend esté activo.

## Sistema de diseño

La tarea 1.1 incorpora tokens CSS verificados con el libro de marca Rev. 3,
activos oficiales en `src/assets/brand/` y componentes base reutilizables.
El catálogo visual está disponible solo durante desarrollo en
`http://127.0.0.1:5173/design-system`. No es la página pública definitiva ni
el dashboard M01.

```powershell
npm ci
npm run dev        # http://127.0.0.1:5173 (requiere el backend en 127.0.0.1:3000)
npm run typecheck  # verificación de tipos (tsc -b)
npm run build      # typecheck + build de producción en dist/
npm run preview    # sirve dist/ en http://127.0.0.1:4173
```

Durante el desarrollo, abrir el frontend en `http://localhost:5173`. El proxy conserva `http://127.0.0.1:3000` como destino interno del backend y no expone ninguno de los dos servidores a la red.

## Variables de entorno

Ver `.env.example`. **Toda variable `VITE_*` es pública**: Vite la incrusta en el JavaScript del navegador. Nunca contiene contraseñas, claves de IA, tokens ni credenciales de PostgreSQL.

| Variable       | Valor en desarrollo | Uso                                                       |
| -------------- | ------------------- | --------------------------------------------------------- |
| `VITE_API_URL` | vacía               | Rutas relativas `/api/...` atendidas por el proxy de Vite |

## Proxy de desarrollo

`vite.config.ts` reenvía `/api` a `http://127.0.0.1:3000` **solo con `npm run dev`**. Evita habilitar CORS en el backend durante el desarrollo, pero **no sustituye** la configuración de CORS ni las políticas de seguridad de staging y producción.

## Estructura

```
src/
├── config.ts            # único lector de import.meta.env
├── services/api.ts      # cliente HTTP (fetch, tiempo límite, cancelación, errores)
├── services/systemService.ts
├── hooks/useSystemStatus.ts
├── routes/              # Routing.tsx, PrivateRoutes.tsx
├── pages/public/        # diagnóstico temporal, acceso restringido, 404
├── types/               # contratos de la API, roles
└── styles/              # tokens provisionales y estilos base
```

Las demás carpetas aprobadas (`components/*`, `pages/insured|insurer|admin`, `context/`) se llenarán con los módulos; no se crearon archivos vacíos.

## Rutas

| Ruta                                         | Estado                                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| `/`                                          | Página **técnica temporal** de diagnóstico (`/api/health` y `/api/ready`). No es el dashboard ni el módulo M01 |
| `/asegurado/*`, `/aseguradora/*`, `/admin/*` | **Bloqueadas**: muestran "Acceso restringido" hasta que exista autenticación                                   |
| Cualquier otra                               | Página no encontrada                                                                                           |

La protección de rutas del frontend es solo de experiencia de usuario: **la autorización real siempre la decide el backend**.

## Limitaciones actuales

- Sin autenticación, sesión ni `AuthContext`.
- Identidad visual provisional: paleta Ocean Breeze y tipografías (Manrope, Inter) pendientes de verificar con el libro de marca (`docs/marca/`) y los mockups (`docs/mockups/`). Las fuentes no se descargan; se usan las del sistema como respaldo.
- Sin favicon ni logotipo hasta incorporar el libro de marca.
- Las pruebas automatizadas de la aplicación se ejecutan con Jest, Babel y Testing Library; cubren cliente HTTP, servicios, hook, páginas y rutas.
