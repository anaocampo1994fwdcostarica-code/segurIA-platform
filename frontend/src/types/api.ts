// Contratos de la API tal como los implementa hoy el backend
// (backend/src/app.js y backend/src/middlewares/error-handler.js).

/** Formato único de error del backend: { error, message, detalles? } (doc FWD 03 §4). */
export interface ApiErrorBody {
  error: string;
  message: string;
  detalles?: Array<{ campo: string; mensaje: string }>;
}

/** GET /api/health → 200 */
export interface HealthResponse {
  status: 'ok';
}

/** GET /api/ready → 200 (ready) o 503 (not_ready) */
export interface ReadinessResponse {
  status: 'ready' | 'not_ready';
  database: 'ok' | 'unavailable';
}
