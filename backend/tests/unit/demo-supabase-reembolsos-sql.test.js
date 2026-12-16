// Los reembolsos de demostración respetan las reglas de claims.service y los CHECK de la base,
// cubren de julio a diciembre y el SQL es de solo inserción, idempotente y sin tocar lo existente.
const {
  CLAIMS,
  POLICY_ID,
  REFERENCE_PREFIX,
  amountReceived,
  render,
  stepsOf,
} = require('../../scripts/demo-supabase/generar-sql-reembolsos');

// Transiciones válidas de claims.service (TRANSITIONS).
const TRANSITIONS = {
  draft: ['ready_to_send', 'submitted', 'closed'],
  submitted: ['in_review', 'information_required', 'approved', 'partially_approved', 'rejected', 'closed'],
  in_review: ['information_required', 'approved', 'partially_approved', 'rejected', 'closed'],
  approved: ['paid', 'partially_paid', 'closed'],
  partially_paid: ['paid', 'closed'],
};
const cents = (value) => BigInt(String(value).replace('.', ''));

test('hay 7 reembolsos con la combinación de estados pedida', () => {
  const count = (status) => CLAIMS.filter((claim) => claim.status === status).length;
  expect(CLAIMS).toHaveLength(7);
  expect([count('paid'), count('partially_paid'), count('approved'), count('in_review'), count('rejected')]).toEqual([
    3, 1, 1, 1, 1,
  ]);
});

test('montos entre ₡15.000 y ₡120.000 y los CHECK de la base', () => {
  for (const claim of CLAIMS) {
    const { paid, requested, approved } = claim;
    expect(cents(requested)).toBeGreaterThanOrEqual(1_500_000n);
    expect(cents(paid)).toBeLessThanOrEqual(12_000_000n);
    // aprobado ≤ solicitado ≤ pagado al proveedor; recibido ≤ aprobado
    expect(cents(requested)).toBeLessThanOrEqual(cents(paid));
    if (approved) expect(cents(approved)).toBeLessThanOrEqual(cents(requested));
    const got = cents(amountReceived(claim));
    if (got > 0n) expect(approved).not.toBeNull();
    if (approved) expect(got).toBeLessThanOrEqual(cents(approved));
  }
});

test('el estado final es coherente con lo recibido y con el historial', () => {
  for (const claim of CLAIMS) {
    const got = cents(amountReceived(claim));
    if (claim.status === 'paid') expect(got).toBe(cents(claim.approved));
    if (claim.status === 'partially_paid') {
      expect(got).toBeGreaterThan(0n);
      expect(got).toBeLessThan(cents(claim.approved));
    }
    if (['approved', 'in_review', 'rejected'].includes(claim.status)) expect(got).toBe(0n);
    const steps = stepsOf(claim);
    expect(steps.at(-1).to).toBe(claim.status);
    for (const step of steps.slice(1)) expect(TRANSITIONS[step.from]).toContain(step.to);
    // Cada paso empieza donde terminó el anterior y las fechas no retroceden.
    steps.slice(1).forEach((step, index) => expect(step.from).toBe(steps[index].to));
    steps.slice(1).forEach((step, index) => expect(step.on >= steps[index].on).toBe(true));
  }
});

test('cada mes de julio a diciembre tiene gasto pagado al proveedor y hay pagos recibidos', () => {
  const months = new Set(CLAIMS.map((claim) => claim.event.slice(0, 7)));
  expect([...months].sort()).toEqual(['2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
  expect(CLAIMS.some((claim) => cents(amountReceived(claim)) > 0n)).toBe(true);
  const pending = CLAIMS.filter((claim) => ['approved', 'partially_paid'].includes(claim.status)).reduce(
    (sum, claim) => sum + cents(claim.approved) - cents(amountReceived(claim)),
    0n,
  );
  expect(pending).toBeGreaterThan(0n);
});

test('ninguna fecha es futura y los pagos no preceden a la aprobación', () => {
  for (const claim of CLAIMS) {
    for (const step of stepsOf(claim)) expect(step.on <= '2026-12-15').toBe(true);
    for (const receipt of claim.receipts) {
      expect(receipt.on <= '2026-12-15').toBe(true);
      expect(receipt.on >= claim.decided).toBe(true);
    }
  }
});

test('el SQL es solo de inserción, idempotente, con guardas y no toca la fisioterapia', () => {
  const sql = render();
  expect(sql).toMatch(/^-- .*\nBEGIN;\nSET LOCAL search_path = seguria;/);
  expect(sql.trimEnd().endsWith('COMMIT;')).toBe(true);
  expect(sql).not.toMatch(/\b(UPDATE|DELETE|DROP|TRUNCATE|ALTER)\b/i);
  expect(sql.match(/IF EXISTS \(SELECT 1 FROM claim_trackings WHERE id = v_claim\) THEN RETURN/g)).toHaveLength(7);
  expect(sql.match(/INSERT INTO claim_trackings/g)).toHaveLength(7);
  expect(sql.match(/RAISE EXCEPTION/g).length).toBeGreaterThanOrEqual(14);
  expect(sql).toContain(POLICY_ID);
  expect(sql).not.toMatch(/fisioterapia|physiotherapy/i);
  expect(sql).not.toMatch(/documents|extracted_clauses/);
  expect(new Set(CLAIMS.map((claim) => `${REFERENCE_PREFIX}${claim.key}`)).size).toBe(7);
  expect(render()).toBe(render());
});
