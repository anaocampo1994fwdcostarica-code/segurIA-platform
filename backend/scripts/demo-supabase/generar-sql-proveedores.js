// Genera el SQL de la red de atención SINTÉTICA de «SegurVida Costa Rica S.A. (ficticia)» para la demo.
// Ningún proveedor ni contacto existe: nombres, direcciones, teléfonos y correos son ficticios.
// No se conecta a ninguna base: el SQL se revisa y se ejecuta a mano con el rol de la aplicación.
// Uso: node scripts/demo-supabase/generar-sql-proveedores.js > proveedores-demo.sql
const crypto = require('node:crypto');

const ORGANIZATION_LEGAL_ID = 'DEMO-0002';
const VERIFIER_EMAIL = 'gestor.demo@example.test';
const SOURCE = 'SegurIA · directorio de demostración v1 · sin convenios reales';
const PLAN = 'Médico Integral Empresarial';

const id = (key) => {
  const bytes = crypto
    .createHash('sha256')
    .update(`seguria-demo-segurvida-providers-v1:${key}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const literal = (value) => (value === null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);

// Códigos de provincia, cantón y distrito iguales a los de frontend/src/data/costaRicaTerritories.json.
const PROVIDERS = [
  {
    key: 'general',
    name: 'Consultorio Alborada',
    category: 'Consultorio',
    specialty: 'Medicina general',
    services: ['Consulta general', 'Orientación a especialistas'],
    place: { province: 'San José', canton: 'San José', district: 'Carmen', codes: ['1', '101', '10101'] },
    address: 'Avenida ficticia 12, frente al parque sintético',
    hours: 'Lunes a viernes, 8:00 a 17:00',
    paymentMode: 'direct',
    appointmentRequired: true,
    contact: { name: 'Recepción Consultorio Alborada', role: 'Citas', phone: '+50655500101' },
  },
  {
    key: 'psicologia',
    name: 'Centro de Psicología Bienestar Sereno',
    category: 'Clínica',
    specialty: 'Psicología clínica',
    services: ['Psicoterapia individual', 'Orientación psicológica'],
    place: { province: 'San José', canton: 'Escazú', district: 'Escazú', codes: ['1', '102', '10201'] },
    address: 'Calle ficticia 4, edificio sintético, segundo piso',
    hours: 'Lunes a sábado, 9:00 a 19:00',
    paymentMode: 'reimbursement',
    appointmentRequired: true,
    contact: { name: 'Coordinación de citas', role: 'Citas', phone: '+50655500102' },
  },
  {
    key: 'fisioterapia',
    name: 'Clínica Movimiento Activo',
    category: 'Clínica',
    specialty: 'Fisioterapia',
    services: ['Fisioterapia', 'Rehabilitación física'],
    place: { province: 'Heredia', canton: 'Heredia', district: 'Heredia', codes: ['4', '401', '40101'] },
    address: 'Barrio ficticio, sede sintética 7',
    hours: 'Lunes a viernes, 7:00 a 18:00',
    paymentMode: 'both',
    appointmentRequired: true,
    contact: { name: 'Admisión Movimiento Activo', role: 'Admisión', phone: '+50655500103' },
  },
  {
    key: 'laboratorio',
    name: 'Laboratorio Prisma',
    category: 'Laboratorio',
    specialty: 'Análisis clínicos',
    services: ['Exámenes de laboratorio', 'Toma de muestras'],
    place: { province: 'Alajuela', canton: 'Alajuela', district: 'Alajuela', codes: ['2', '201', '20101'] },
    address: 'Paseo ficticio 21, local sintético 3',
    hours: 'Lunes a sábado, 6:30 a 15:00',
    paymentMode: 'direct',
    appointmentRequired: false,
    contact: { name: 'Atención al cliente Prisma', role: 'Información', phone: '+50655500104' },
  },
  {
    key: 'imagenes',
    name: 'Centro Imagen Aurora',
    category: 'Diagnóstico por imágenes',
    specialty: 'Radiología e imágenes',
    services: ['Radiografía', 'Ultrasonido'],
    place: { province: 'San José', canton: 'Santa Ana', district: 'Santa Ana', codes: ['1', '109', '10901'] },
    address: 'Plaza ficticia, módulo sintético 5',
    hours: 'Lunes a viernes, 7:00 a 17:00',
    paymentMode: 'reimbursement',
    appointmentRequired: true,
    contact: { name: 'Agenda Imagen Aurora', role: 'Citas', phone: '+50655500105' },
  },
  {
    key: 'farmacia',
    name: 'Farmacia Sendero',
    category: 'Farmacia',
    specialty: 'Orientación farmacéutica',
    services: ['Dispensación de medicamentos'],
    place: { province: 'Cartago', canton: 'Cartago', district: 'Oriental', codes: ['3', '301', '30101'] },
    address: 'Esquina ficticia 9, local sintético 1',
    hours: 'Todos los días, 8:00 a 21:00',
    paymentMode: 'direct',
    appointmentRequired: false,
    contact: { name: 'Mostrador Farmacia Sendero', role: 'Información', phone: '+50655500106' },
  },
];

// Central de asistencia 24/7 FICTICIA: es el contacto «verificado» que SeguroChat muestra en «tuve un choque».
// El rol contiene «asistencia» y «siniestros», que es lo que busca el triage. El número es inventado.
const CENTER = {
  key: 'asistencia',
  name: 'Central de Asistencia SegurVida 24/7 (ficticia)',
  category: 'Asistencia',
  specialty: 'Asistencia y siniestros 24/7 (ficticio)',
  services: ['Reporte de siniestros (ficticio)', 'Orientación en carretera (ficticia)'],
  place: { province: 'San José', canton: 'San José', district: 'Carmen', codes: ['1', '101', '10101'] },
  address: 'Central ficticia, sin atención presencial',
  hours: 'Las 24 horas, todos los días (ficticio)',
  paymentMode: 'unknown',
  appointmentRequired: false,
  source: 'SegurIA · directorio de demostración v1 · número FICTICIO, no es una línea real',
  contact: {
    name: 'Central de asistencia 24/7 (ficticia)',
    role: 'Asistencia y siniestros 24/7 (ficticio)',
    phone: '+50655500199',
  },
};

function details(provider) {
  const [provinceCode, cantonCode, districtCode] = provider.place.codes;
  return {
    provinceCode,
    cantonCode,
    districtCode,
    address: provider.address,
    hours: provider.hours,
    paymentMode: provider.paymentMode,
    appointmentRequired: provider.appointmentRequired,
    plans: [PLAN],
  };
}

function statements(list = [...PROVIDERS, CENTER]) {
  const out = [];
  // Si falta la organización o el verificador, se aborta: sin esto el INSERT … SELECT no insertaría nada en silencio.
  out.push(`DO $$ BEGIN
  IF (SELECT count(*) FROM organizations WHERE legal_id = ${literal(ORGANIZATION_LEGAL_ID)} AND is_active = true) <> 1
     OR (SELECT count(*) FROM users WHERE email = ${literal(VERIFIER_EMAIL)} AND status = 'active') <> 1 THEN
    RAISE EXCEPTION 'Falta la organización activa ${ORGANIZATION_LEGAL_ID} o el usuario verificador; no se insertó nada';
  END IF;
END $$`);
  for (const provider of list) {
    const source = provider.source ?? SOURCE;
    const { province, canton, district } = provider.place;
    const location = `${district}, ${canton}, ${province}`;
    out.push(`INSERT INTO assistance_providers
  (id, organization_id, data_origin, name, category, specialty, services, location, service_area, source_name,
   source_updated_at, verified_at, verified_by_user_id, effective_from, effective_until, visibility, status, policy_type, details)
SELECT ${literal(id(provider.key))}, o.id, 'synthetic', ${literal(provider.name)}, ${literal(provider.category)},
  ${literal(provider.specialty)}, ${literal(JSON.stringify(provider.services))}::jsonb, ${literal(location)}, ${literal(province)},
  ${literal(source)}, '2026-12-15', '2026-12-15T12:00:00Z', u.id, '2026-01-01', '2030-12-31', 'insured', 'active', 'medical',
  ${literal(JSON.stringify(details(provider)))}::jsonb
FROM organizations o, users u
WHERE o.legal_id = ${literal(ORGANIZATION_LEGAL_ID)} AND u.email = ${literal(VERIFIER_EMAIL)}
ON CONFLICT DO NOTHING`);
    out.push(`INSERT INTO assistance_contacts
  (id, provider_id, organization_id, data_origin, name, role, phone, email, source_name, source_updated_at, verified_at,
   verified_by_user_id, is_active)
SELECT ${literal(id(`${provider.key}:contact`))}, p.id, p.organization_id, p.data_origin, ${literal(provider.contact.name)},
  ${literal(provider.contact.role)}, ${literal(provider.contact.phone)}, ${literal(`directorio.${provider.key}@example.test`)},
  ${literal(source)}, '2026-12-15', '2026-12-15T12:00:00Z', p.verified_by_user_id, true
FROM assistance_providers p
WHERE p.id = ${literal(id(provider.key))}
ON CONFLICT DO NOTHING`);
  }
  return out;
}

function render({ only } = {}) {
  const body = statements(only === 'asistencia' ? [CENTER] : undefined)
    .map((sql) => `${sql};`)
    .join('\n');
  return `-- Red de atención SINTÉTICA de SegurVida Costa Rica S.A. (ficticia). Sin convenios ni datos reales. Revisar antes de ejecutar.${only === 'asistencia' ? '\n-- Solo la central de asistencia 24/7 FICTICIA (el resto ya se ejecutó).' : ''}\nBEGIN;\nSET LOCAL search_path = seguria;\n${body}\nCOMMIT;\n`;
}

if (require.main === module)
  process.stdout.write(render({ only: process.argv.includes('--solo=asistencia') ? 'asistencia' : undefined }));

module.exports = { CENTER, PROVIDERS, render, statements };
