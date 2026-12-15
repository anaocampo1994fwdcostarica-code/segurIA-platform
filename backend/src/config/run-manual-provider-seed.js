// Catálogo de demostración insertado solo en seguria_manual. Nunca actualiza registros existentes.
const crypto = require('node:crypto');
const { Client } = require('pg');
const { loadManualMigrationEnv, assertManualMigrationIdentity } = require('./manual-migration-config');
const { ORGANIZATIONS, USERS, validateTarget, validateMigrationNames } = require('./run-manual-access-fixtures');

const SOURCE = 'SegurIA · directorio de demostración v1 · sin convenios reales';
const PROVINCES = ['San José', 'Alajuela', 'Cartago', 'Heredia', 'Guanacaste', 'Puntarenas', 'Limón'];
const TYPES = [
  ['Hospital', 'Hospital Horizonte', 'Medicina integral', ['Hospitalización', 'Consulta médica'], 'medical'],
  [
    'Clínica',
    'Clínica Brisa Clara',
    'Atención ambulatoria',
    ['Consulta general', 'Procedimientos ambulatorios'],
    'medical',
  ],
  ['Laboratorio', 'Laboratorio Prisma', 'Análisis clínicos', ['Exámenes de laboratorio'], 'medical'],
  ['Diagnóstico por imágenes', 'Centro Imagen Aurora', 'Radiología', ['Radiografía', 'Ultrasonido'], 'medical'],
  ['Farmacia', 'Farmacia Sendero', 'Orientación farmacéutica', ['Dispensación de medicamentos'], 'medical'],
  [
    'Consultorio',
    'Consultorio Alborada',
    'Medicina general',
    ['Consulta general', 'Orientación a especialistas'],
    'medical',
  ],
  [
    'Taller automotriz',
    'Taller Ruta Serena',
    'Mecánica automotriz',
    ['Reparación de vehículos', 'Valoración de daños'],
    'auto',
  ],
  ['Grúa', 'Grúas Camino Claro', 'Traslado vehicular', ['Traslado de vehículo'], 'auto'],
  [
    'Asistencia vial',
    'Asistencia Vía Abierta',
    'Apoyo en carretera',
    ['Cambio de llanta', 'Apoyo por batería'],
    'auto',
  ],
  ['Asistencia para el hogar', 'Hogar Buen Rumbo', 'Mantenimiento del hogar', ['Fontanería', 'Cerrajería'], 'home'],
  [
    'Orientación en seguros',
    'Orientación Destino Seguro',
    'Seguros de viaje y vida',
    ['Orientación sobre viaje', 'Orientación sobre trámites de vida'],
    'travel',
  ],
];
const IDENTITY = `SELECT current_database() AS database, current_user AS "currentUser", session_user AS "sessionUser",
 shobj_description((SELECT oid FROM pg_database WHERE datname=current_database()), 'pg_database') AS marker,
 inet_server_addr()::text AS "serverAddress"`;

function fixtureId(key) {
  const bytes = crypto.createHash('sha256').update(`seguria-manual-providers-v1:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

const FIXTURES = ORGANIZATIONS.flatMap((organization) =>
  PROVINCES.flatMap((province, provinceIndex) =>
    Array.from({ length: 3 }, (_, slot) => {
      const index = provinceIndex * 3 + slot;
      const [category, name, specialty, services, policyType] = TYPES[index % TYPES.length];
      const id = fixtureId(`${organization.key}:${index}`);
      return {
        id,
        contactId: fixtureId(`${organization.key}:${index}:contact`),
        organizationKey: organization.key,
        legalId: organization.legalId,
        managerEmail: USERS.find((u) => u.organization === organization.key).email,
        name: `${name} · ${province}`,
        category,
        specialty,
        services,
        policyType,
        province,
        email: `directorio.${organization.key}.${index}@example.test`,
        visibility: index === 20 ? 'organization' : 'insured',
      };
    }),
  ),
);

async function seedProviders(client, action = 'status') {
  if (!['apply', 'status'].includes(action))
    throw new Error('Acción admitida: apply o status. No hay borrado automático.');
  await client.query('BEGIN');
  try {
    await client.query('SELECT pg_advisory_xact_lock($1)', [202612090901]);
    validateTarget((await client.query(IDENTITY)).rows[0]);
    validateMigrationNames(
      (await client.query('SELECT name FROM seguria_meta."SequelizeMeta" ORDER BY name')).rows.map((r) => r.name),
    );
    const before = (
      await client.query(
        'SELECT (SELECT count(*) FROM public.assistance_providers)::int AS providers, (SELECT count(*) FROM public.assistance_contacts)::int AS contacts',
      )
    ).rows[0];
    let inserted = 0;
    let contactsInserted = 0;
    for (const fixture of FIXTURES) {
      const { rows: owners } = await client.query(
        `SELECT o.id AS organization_id, u.id AS manager_id
        FROM public.organizations o JOIN public.organization_memberships m ON m.organization_id=o.id
        JOIN public.users u ON u.id=m.user_id
        WHERE o.legal_id=$1 AND o.is_active=true AND u.email=$2 AND u.role='insurer_manager'
          AND u.status='active' FOR SHARE OF o, u, m`,
        [fixture.legalId, fixture.managerEmail],
      );
      if (owners.length !== 1)
        throw new Error('Falta una organización o membresía sintética activa; no se insertó nada.');
      const owner = owners[0];
      const existing = (
        await client.query(
          'SELECT organization_id, data_origin, source_name FROM public.assistance_providers WHERE id=$1',
          [fixture.id],
        )
      ).rows;
      if (
        existing.length &&
        (existing[0].organization_id !== owner.organization_id ||
          existing[0].data_origin !== 'synthetic' ||
          existing[0].source_name !== SOURCE)
      ) {
        throw new Error('Colisión de fixture: se conserva el registro existente y se cancela la transacción.');
      }
      if (action === 'apply' && !existing.length) {
        await client.query(
          `INSERT INTO public.assistance_providers
          (id,organization_id,data_origin,name,category,specialty,services,location,service_area,source_name,source_updated_at,
           verified_at,verified_by_user_id,effective_from,effective_until,visibility,status,policy_type)
          VALUES ($1,$2,'synthetic',$3,$4,$5,$6::jsonb,$7,$7,$8,'2026-12-09',now(),$9,'2026-01-01','2030-12-31',$10,'active',$11)`,
          [
            fixture.id,
            owner.organization_id,
            fixture.name,
            fixture.category,
            fixture.specialty,
            JSON.stringify(fixture.services),
            fixture.province,
            SOURCE,
            owner.manager_id,
            fixture.visibility,
            fixture.policyType,
          ],
        );
        inserted += 1;
      }
      const contact = (
        await client.query(
          'SELECT provider_id, organization_id, data_origin, source_name FROM public.assistance_contacts WHERE id=$1',
          [fixture.contactId],
        )
      ).rows;
      if (
        contact.length &&
        (contact[0].provider_id !== fixture.id ||
          contact[0].organization_id !== owner.organization_id ||
          contact[0].data_origin !== 'synthetic' ||
          contact[0].source_name !== SOURCE)
      ) {
        throw new Error('Colisión de contacto: no se modificó ningún registro.');
      }
      if (action === 'apply' && !contact.length) {
        await client.query(
          `INSERT INTO public.assistance_contacts
          (id,provider_id,organization_id,data_origin,name,role,email,source_name,source_updated_at,verified_at,verified_by_user_id,is_active)
          VALUES ($1,$2,$3,'synthetic','Central de orientación','Atención de demostración',$4,$5,'2026-12-09',now(),$6,true)`,
          [fixture.contactId, fixture.id, owner.organization_id, fixture.email, SOURCE, owner.manager_id],
        );
        contactsInserted += 1;
      }
    }
    const after = (
      await client.query(
        'SELECT (SELECT count(*) FROM public.assistance_providers)::int AS providers, (SELECT count(*) FROM public.assistance_contacts)::int AS contacts',
      )
    ).rows[0];
    if (after.providers !== before.providers + inserted || after.contacts !== before.contacts + contactsInserted)
      throw new Error('Conteos no coincidentes; transacción cancelada.');
    await client.query('COMMIT');
    return { expected: FIXTURES.length, inserted, contactsInserted, before, after };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  }
}

async function main() {
  let client;
  try {
    const config = loadManualMigrationEnv();
    await assertManualMigrationIdentity(config);
    client = new Client({
      host: config.DB_HOST,
      port: config.DB_PORT,
      database: config.DB_NAME,
      user: config.DB_MIGRATOR_USER,
      password: config.DB_MIGRATOR_PASSWORD,
      connectionTimeoutMillis: 5000,
      application_name: 'seguria-manual-provider-seed',
    });
    await client.connect();
    console.log(JSON.stringify(await seedProviders(client, process.argv[2] ?? 'status')));
  } catch {
    console.error(
      'Seeder manual rechazado o no disponible. No se muestran datos de conexión; revise identidad, membresías e historial con el procedimiento manual.',
    );
    process.exitCode = 1;
  } finally {
    await client?.end().catch(() => {});
  }
}
if (require.main === module) main();
module.exports = { FIXTURES, PROVINCES, SOURCE, fixtureId, seedProviders };
