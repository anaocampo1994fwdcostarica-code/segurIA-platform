// Punto de entrada: valida el entorno, abre el puerto y gestiona el apagado.
const env = require('./config/env');
const app = require('./app');

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`SegurIA API escuchando en http://${env.HOST}:${env.PORT} (${env.NODE_ENV})`);
});

server.on('error', (err) => {
  console.error(`No se pudo iniciar el servidor: ${err.code ?? err.message}`);
  process.exit(1);
});

// Apagado ordenado: deja de aceptar conexiones y termina las peticiones en curso.
let isClosing = false;

function shutdown(signal) {
  if (isClosing) return; // Ctrl+C repetido: el cierre ya está en curso.
  isClosing = true;
  console.log(`${signal} recibido. Cerrando el servidor…`);
  server.close(() => {
    console.log('Servidor cerrado correctamente.');
    process.exit(0);
  });
  server.closeIdleConnections();
  // Si alguna conexión activa no termina a tiempo, se cierra y se fuerza la salida.
  setTimeout(() => {
    server.closeAllConnections();
    process.exit(1);
  }, 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
