// Punto de entrada: valida el entorno, abre el puerto y gestiona el apagado.
const env = require('./config/env');
const app = require('./app');
const { sequelize } = require('./database/models');

const server = app.listen(env.PORT, env.HOST, () => {
  console.log(`SegurIA API escuchando en http://${env.HOST}:${env.PORT} (${env.NODE_ENV})`);
});

server.on('error', (err) => {
  console.error(`No se pudo iniciar el servidor: ${err.code ?? err.message}`);
  process.exit(1);
});

// Apagado ordenado: deja de aceptar conexiones, termina las peticiones en curso
// y después cierra el pool de conexiones a PostgreSQL.
let isClosing = false;

function shutdown(signal) {
  if (isClosing) return; // Ctrl+C repetido: el cierre ya está en curso.
  isClosing = true;
  console.log(`${signal} recibido. Cerrando el servidor…`);
  server.close(async () => {
    try {
      await sequelize.close();
      console.log('Servidor y conexiones a la base de datos cerrados correctamente.');
      process.exit(0);
    } catch {
      console.error('Error al cerrar las conexiones a la base de datos.');
      process.exit(1);
    }
  });
  server.closeIdleConnections();
  // Si alguna conexión activa no termina a tiempo, se cierra y se fuerza la salida.
  setTimeout(() => {
    server.closeAllConnections();
    sequelize.close().finally(() => process.exit(1));
  }, 10_000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
