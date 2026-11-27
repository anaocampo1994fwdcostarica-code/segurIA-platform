// Configura la aplicación Express SIN abrir un puerto.
// Separarlo de index.js permite probar la app con Supertest (doc FWD 01 §7).
const express = require('express');
const notFound = require('./middlewares/not-found');
const errorHandler = require('./middlewares/error-handler');
const { isDatabaseReady } = require('./database/readiness');

const app = express();

// 1. Seguridad: no revelar la tecnología del servidor (cabecera X-Powered-By).
//    helmet, cors y rate limit se agregan en la tarea de seguridad perimetral.
app.disable('x-powered-by');

// 2. Parseo: JSON con límite de tamaño (peticiones mayores → 413).
app.use(express.json({ limit: '100kb' }));

// 3. Rutas.
//    health: el proceso HTTP responde (no consulta dependencias).
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

//    ready: la aplicación puede atender peticiones porque PostgreSQL responde.
app.get('/api/ready', async (req, res) => {
  const databaseReady = await isDatabaseReady();
  if (databaseReady) {
    return res.status(200).json({ status: 'ready', database: 'ok' });
  }
  return res.status(503).json({ status: 'not_ready', database: 'unavailable' });
});

// 4. Ruta no encontrada (404).
app.use(notFound);

// 5. Manejador de errores: siempre el último.
app.use(errorHandler);

module.exports = app;
