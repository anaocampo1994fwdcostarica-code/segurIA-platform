// Genera el SQL de reembolsos FICTICIOS de julio a diciembre de 2026 para la cuenta de Daniela de la demo.
// Solo INSERT, idempotente (identificadores deterministas; cada reembolso se inserta únicamente si no existe)
// y sin UPDATE ni DELETE: no toca el reembolso de Fisioterapia ni los documentos ya cargados.
//
// Escribe directo en la base, replicando las reglas de claims.service (no emite eventos de negocio a propósito:
// con AGENT_JOBS_ENABLED y AI_REAL_EXECUTION=automatic cada alta o cambio de estado activaría DocumentCheck y
// ClaimAssistant con el proveedor real y gastaría el presupuesto compartido):
//   - transiciones válidas (borrador → presentado → en revisión → aprobado → pagado / pago parcial / rechazado);
//   - montos: aprobado ≤ solicitado ≤ pagado al proveedor; recibido = suma de pagos ≤ aprobado;
//   - estado «pagado» solo si lo recibido iguala lo aprobado; «pago parcial» si es menor;
//   - un paso del historial por cada cambio de estado y un recibo por cada pago.
// Uso: node scripts/demo-supabase/generar-sql-reembolsos.js > reembolsos-demo.sql
const crypto = require('node:crypto');

const USER_EMAIL = 'daniela@demo.example.test';
const POLICY_ID = '69c14f4c-623c-4fb8-8096-9be1e6f2dc38';
const CURRENCY = 'CRC';
const REFERENCE_PREFIX = 'DEMO-REEMB-';

const id = (key) => {
  const bytes = crypto.createHash('sha256').update(`seguria-demo-reembolsos-v1:${key}`).digest().subarray(0, 16);
  bytes[6] = (bytes[6] & 15) | 80;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
const literal = (value) => (value === null ? 'NULL' : `'${String(value).replaceAll("'", "''")}'`);
// Hora local de Costa Rica (UTC-6) a media mañana: así el día del paso coincide con la fecha mostrada.
const at = (date, time = '09:00') => `${date} ${time}:00-06`;
const colones = (value) =>
  `₡${Number(value).toLocaleString('es-CR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Los 7 reembolsos. Cada campo de fecha es el día en que ocurrió ese cambio de estado.
const CLAIMS = [
  {
    key: '2026-07-general',
    care: 'general',
    title: 'Consulta general',
    provider: 'Consultorio Alborada',
    event: '2026-07-08',
    paid: '35000.00',
    requested: '35000.00',
    approved: '28000.00',
    status: 'paid',
    submitted: '2026-07-10',
    inReview: '2026-07-14',
    decided: '2026-07-21',
    receipts: [{ amount: '28000.00', on: '2026-07-28', reference: 'DEMO-TRF-0701' }],
  },
  {
    key: '2026-08-laboratorio',
    care: 'laboratory',
    title: 'Exámenes de laboratorio',
    provider: 'Laboratorio Prisma',
    event: '2026-08-19',
    paid: '48000.00',
    requested: '48000.00',
    approved: '38400.00',
    status: 'paid',
    submitted: '2026-08-21',
    inReview: '2026-08-25',
    decided: '2026-09-01',
    receipts: [{ amount: '38400.00', on: '2026-09-04', reference: 'DEMO-TRF-0801' }],
  },
  {
    key: '2026-09-psicologia',
    care: 'psychology',
    title: 'Consulta de psicología',
    provider: 'Centro de Psicología Bienestar Sereno',
    event: '2026-09-23',
    paid: '60000.00',
    requested: '60000.00',
    approved: '48000.00',
    status: 'paid',
    submitted: '2026-09-25',
    inReview: '2026-09-30',
    decided: '2026-10-05',
    receipts: [{ amount: '48000.00', on: '2026-10-09', reference: 'DEMO-TRF-0901' }],
  },
  {
    key: '2026-10-especialista',
    care: 'specialist',
    title: 'Consulta de especialidad',
    provider: 'Consultorio Alborada',
    event: '2026-10-14',
    paid: '120000.00',
    requested: '120000.00',
    approved: '96000.00',
    status: 'partially_paid',
    submitted: '2026-10-16',
    inReview: '2026-10-21',
    decided: '2026-11-04',
    receipts: [{ amount: '50000.00', on: '2026-11-13', reference: 'DEMO-TRF-1001' }],
  },
  {
    key: '2026-11-medicamentos',
    care: 'medication',
    title: 'Medicamentos',
    provider: 'Farmacia Sendero',
    event: '2026-11-11',
    paid: '22500.00',
    requested: '22500.00',
    approved: '18000.00',
    status: 'approved',
    submitted: '2026-11-13',
    inReview: '2026-11-18',
    decided: '2026-12-02',
    receipts: [],
  },
  {
    key: '2026-12-diagnostico',
    care: 'diagnostics',
    title: 'Estudios diagnósticos',
    provider: 'Centro Imagen Aurora',
    event: '2026-12-03',
    paid: '85000.00',
    requested: '85000.00',
    approved: null,
    status: 'in_review',
    submitted: '2026-12-05',
    inReview: '2026-12-09',
    decided: null,
    receipts: [],
  },
  {
    key: '2026-12-rechazado',
    care: 'general',
    title: 'Consulta general',
    provider: 'Consultorio Alborada',
    event: '2026-12-09',
    paid: '15000.00',
    requested: '15000.00',
    approved: null,
    status: 'rejected',
    submitted: '2026-12-10',
    inReview: '2026-12-11',
    decided: '2026-12-12',
    receipts: [],
  },
];

const minor = (value) => BigInt(String(value).replace('.', ''));

/** Historial de estados coherente con TRANSITIONS de claims.service. */
function stepsOf(claim) {
  const steps = [
    { from: null, to: 'draft', on: claim.event, note: 'Se creó el reembolso en preparación.' },
    { from: 'draft', to: 'submitted', on: claim.submitted, note: 'Se presentó el reembolso a la aseguradora.' },
    { from: 'submitted', to: 'in_review', on: claim.inReview, note: 'La aseguradora inició la revisión.' },
  ];
  if (claim.status === 'rejected')
    steps.push({
      from: 'in_review',
      to: 'rejected',
      on: claim.decided,
      note: 'La aseguradora no aprobó este reembolso (dato de demostración).',
    });
  if (claim.approved) {
    steps.push({
      from: 'in_review',
      to: 'approved',
      on: claim.decided,
      note: `Se aprobó ${colones(claim.approved)} (dato de demostración).`,
    });
    let previous = 'approved';
    let received = 0n;
    for (const receipt of claim.receipts) {
      received += minor(receipt.amount);
      const next = received === minor(claim.approved) ? 'paid' : 'partially_paid';
      steps.push({
        from: previous,
        to: next,
        on: receipt.on,
        note: `Se registró un pago recibido de ${receipt.amount} ${CURRENCY}.`,
      });
      previous = next;
    }
  }
  return steps;
}

const received = (claim) => claim.receipts.reduce((sum, receipt) => sum + minor(receipt.amount), 0n);
const amountReceived = (claim) => {
  const cents = received(claim);
  return `${cents / 100n}.${String(cents % 100n).padStart(2, '0')}`;
};

function claimBlock(claim) {
  const claimId = id(claim.key);
  const steps = stepsOf(claim);
  const last = steps.at(-1).on;
  const submittedAt = at(claim.submitted);
  const stepRows = steps
    .map(
      (step, index) =>
        `    (${literal(id(`${claim.key}:step:${index}`))}, v_claim, v_user, ${literal(step.from)}, ${literal(step.to)}, ${literal(step.note)}, ${literal(at(step.on, '10:00'))}, ${literal(at(step.on, '10:00'))}, ${literal(at(step.on, '10:00'))})`,
    )
    .join(',\n');
  const receiptRows = claim.receipts
    .map(
      (receipt, index) =>
        `    (${literal(id(`${claim.key}:receipt:${index}`))}, v_claim, ${literal(receipt.amount)}, ${literal(CURRENCY)}, ${literal(receipt.on)}, ${literal(receipt.reference)}, v_user, ${literal(at(receipt.on, '11:00'))}, ${literal(at(receipt.on, '11:00'))})`,
    )
    .join(',\n');
  return `DO $$
DECLARE
  v_user uuid;
  v_claim uuid := ${literal(claimId)};
BEGIN
  SELECT id INTO v_user FROM users WHERE email = ${literal(USER_EMAIL)};
  IF v_user IS NULL THEN RAISE EXCEPTION 'No existe la cuenta ${USER_EMAIL}; no se insertó nada'; END IF;
  IF NOT EXISTS (
    SELECT 1 FROM policies WHERE id = ${literal(POLICY_ID)} AND owner_user_id = v_user AND (currency IS NULL OR currency = ${literal(CURRENCY)})
  ) THEN RAISE EXCEPTION 'La póliza ${POLICY_ID} no es de esa cuenta o no está en ${CURRENCY}; no se insertó nada'; END IF;
  IF EXISTS (SELECT 1 FROM claim_trackings WHERE id = v_claim) THEN RETURN; END IF;
  INSERT INTO claim_trackings
    (id, user_id, policy_id, claim_type, insurance_type, care_type, provider_name, title, description, status, event_date,
     submitted_at, submitted_on, amount_requested, amount_approved, amount_received, amount_paid_provider, currency,
     external_reference, created_at, updated_at)
  VALUES
    (v_claim, v_user, ${literal(POLICY_ID)}, 'reimbursement', 'medical', ${literal(claim.care)}, ${literal(claim.provider)},
     ${literal(claim.title)}, 'Reembolso ficticio de demostración (julio a diciembre de 2026).', ${literal(claim.status)}, ${literal(claim.event)},
     ${literal(submittedAt)}, ${literal(claim.submitted)}, ${literal(claim.requested)}, ${claim.approved ? literal(claim.approved) : 'NULL'}, ${literal(amountReceived(claim))},
     ${literal(claim.paid)}, ${literal(CURRENCY)}, ${literal(`${REFERENCE_PREFIX}${claim.key}`)}, ${literal(at(claim.event))}, ${literal(at(last, '11:00'))});
  INSERT INTO claim_tracking_steps
    (id, claim_tracking_id, actor_user_id, from_status, to_status, note, occurred_at, created_at, updated_at)
  VALUES
${stepRows};${
    receiptRows
      ? `
  INSERT INTO claim_receipts
    (id, claim_tracking_id, amount, currency, received_on, reference, recorded_by_user_id, created_at, updated_at)
  VALUES
${receiptRows};`
      : ''
  }
END $$`;
}

function statements() {
  return CLAIMS.map(claimBlock);
}

function render() {
  const body = statements()
    .map((sql) => `${sql};`)
    .join('\n');
  return `-- Reembolsos FICTICIOS de demostración (jul-dic 2026) para ${USER_EMAIL}. Solo INSERT; idempotente. Revisar antes de ejecutar.\nBEGIN;\nSET LOCAL search_path = seguria;\n${body}\nCOMMIT;\n`;
}

if (require.main === module) process.stdout.write(render());

module.exports = { CLAIMS, POLICY_ID, REFERENCE_PREFIX, USER_EMAIL, amountReceived, render, statements, stepsOf };
