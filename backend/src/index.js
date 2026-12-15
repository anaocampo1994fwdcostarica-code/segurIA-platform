// Punto de entrada: valida el entorno, abre el puerto y gestiona el apagado.
const env = require('./config/env');
const app = require('./app');
const { sequelize } = require('./database/models');
const accountDeletion = require('./modules/identity-access/account-deletion.service');
const integrationLogs = require('./modules/platform-administration/integration-log.service');
const documentStorage = require('./modules/document-management/document-storage.service');
const envGuard = require('./config/environment-guard');
const { markManualDatabaseIdentityVerified } = require('./config/manual-runtime-context');
const { clearCaptures } = require('./modules/notifications/manual-capture.service');

async function verifyManualIdentity() {
  if (env.APP_ENV !== 'manual') return;
  const [rows] = await sequelize.query(envGuard.IDENTITY_SQL);
  const problems = envGuard.checkManualIdentity(rows[0], 'app');
  if (problems.length > 0) throw new Error(`Identidad de base manual rechazada: ${problems.join('; ')}`);
  markManualDatabaseIdentityVerified();
}

// ADR 0020: en demo, la identidad efectiva (base, rol, esquema y marcador con el ref) se
// verifica ANTES de abrir el puerto; cualquier fallo cierra el proceso (falla cerrado).
async function verifyDemoIdentity() {
  if (env.APP_ENV !== 'demo') return;
  await envGuard.assertDemoRuntimeIdentity(sequelize, env.SUPABASE_PROJECT_REF);
}

async function start() {
  await verifyManualIdentity();
  await verifyDemoIdentity();
  await documentStorage.verifyStorage();
  const server = app.listen(env.PORT, env.HOST, () => {
    console.log(`SegurIA API escuchando en http://${env.HOST}:${env.PORT} (${env.NODE_ENV}/${env.APP_ENV})`);
  });

  // RF-17: termina las bajas que quedaron a medias, al arrancar y cada diez minutos, sin
  // solapar ejecuciones. Solo se registra el tipo de error.
  let isResuming = false;
  async function resumeDeletions() {
    if (isResuming) return;
    isResuming = true;
    try {
      await accountDeletion.resumePendingDeletions();
    } catch (error) {
      console.error(`No se pudieron reanudar bajas pendientes: ${error.name}`);
    } finally {
      isResuming = false;
    }
  }
  resumeDeletions();
  setInterval(resumeDeletions, 10 * 60 * 1000).unref();

  // RF-26: retención de 90 días de la evidencia de integraciones.
  const purgeIntegrationLogs = () =>
    integrationLogs.purge().catch((error) => console.error(`No se pudo purgar integration_logs: ${error.name}`));
  purgeIntegrationLogs();
  setInterval(purgeIntegrationLogs, 24 * 60 * 60 * 1000).unref();

  // ADR 0034: recupera trabajos de agentes que quedaron «en curso» tras un cierre inesperado.
  // No crea temporizadores ni ejecuta modelos por sí mismo; solo solo si hay trabajos pendientes.
  require('./modules/insurance-intelligence/agent-orchestration.service')
    .bootstrap()
    .catch((error) => console.error(`No se pudo recuperar trabajos de agentes: ${error.name}`));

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
        clearCaptures();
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
      clearCaptures();
      sequelize.close().finally(() => process.exit(1));
    }, 10_000).unref();
  }

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

start().catch(async (error) => {
  console.error(`No se pudo iniciar el servidor: ${error.message}`);
  clearCaptures();
  await sequelize.close().catch(() => {});
  process.exit(1);
});
