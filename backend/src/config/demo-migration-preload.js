// Precarga EXCLUSIVA del proceso hijo de sequelize-cli del entorno demo (ADR 0020, `node -r`).
//
// Problema: sequelize-cli (core/migrator.js, getMigrator) llama siempre a sequelize.createSchema() cuando
// existe migrationStorageTableSchema distinto de 'public', y Sequelize emite
// `CREATE SCHEMA IF NOT EXISTS`. PostgreSQL comprueba el privilegio CREATE sobre la BASE antes de mirar si
// el esquema ya existe, así que el migrador (sin ese privilegio, por mínimo privilegio) recibe
// "permission denied for database". Crear SequelizeMeta de antemano no lo evita: la llamada es previa e
// incondicional.
//
// Solución: los esquemas de demo los provisiona el administrador (setup-demo-supabase.sql). Aquí
// createSchema() pasa a ser una VERIFICACIÓN de solo lectura que nunca emite DDL: el esquema debe existir y
// el rol debe tener USAGE y CREATE sobre él. No se modifica node_modules ni se afecta a otros entornos
// (solo se carga desde run-demo-migration.js).
'use strict';

const CHECK_SQL = `SELECT n.nspname AS schema_exists,
       has_schema_privilege(current_user, n.oid, 'USAGE') AS can_use,
       has_schema_privilege(current_user, n.oid, 'CREATE') AS can_create
  FROM pg_namespace n WHERE n.nspname = $1`;

// Lista blanca: el único esquema que el migrador demo puede "crear" vía sequelize-cli es el de la tabla
// de control. `seguria` lo fija el search_path del rol y nunca pasa por createSchema; `public` jamás.
const ALLOWED_SCHEMAS = Object.freeze(['seguria_meta']);

/** Sustituye createSchema por una comprobación de solo lectura. Devuelve la función original. */
function installProvisionedSchemaGuard(SequelizeClass) {
  const original = SequelizeClass.prototype.createSchema;
  SequelizeClass.prototype.createSchema = async function verifyProvisionedSchema(schema) {
    if (typeof schema !== 'string' || !ALLOWED_SCHEMAS.includes(schema)) {
      throw new Error('Esquema no autorizado para el migrador demo.');
    }
    const rows = await this.query(CHECK_SQL, { bind: [schema], type: 'SELECT' });
    const row = rows[0];
    if (!row) {
      throw new Error(
        `El esquema "${schema}" no está provisionado; ejecute el setup administrativo (no se crea desde migraciones).`,
      );
    }
    if (!row.can_use || !row.can_create) {
      throw new Error(`El rol migrador no tiene USAGE y CREATE sobre el esquema "${schema}".`);
    }
  };
  return original;
}

/* istanbul ignore next -- efecto al precargar en el proceso hijo */
if (require.main !== module && process.env.SEGURIA_DEMO_MIGRATION_CHILD === '1') {
  installProvisionedSchemaGuard(require('sequelize').Sequelize);
}

module.exports = { ALLOWED_SCHEMAS, CHECK_SQL, installProvisionedSchemaGuard };
