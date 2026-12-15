// Gasto médico del inicio del asegurado. Los trámites de «Mis reembolsos» ya aportan lo pagado al
// proveedor (claimSpend); aquí se le suma lo que la persona anota en «Mis finanzas» como gasto médico
// propio (deducibles, copagos y gasto directo SIN trámite asociado: los ligados a un trámite ya están
// en su monto y no se cuentan dos veces). Primas y «otros» no son gasto médico. Funciones puras:
// montos por moneda en unidades menores, sin conversión y sin inventar meses ni cifras.
const toMinor = (value) => {
  const [whole, fraction = ''] = String(value).split('.');
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0').slice(0, 2));
};
const fromMinor = (value) => `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
// Un campo ausente (resumen parcial) cuenta como cero.
const plus = (current, amount) => fromMinor(toMinor(current ?? '0') + amount);

const emptySpend = (currency) => ({
  currency,
  count: 0,
  openCount: 0,
  providerPaid: '0.00',
  requestedOnly: '0.00',
  medicalSpend: '0.00',
  received: '0.00',
  assumed: '0.00',
  approvedPending: '0.00',
  approvedTotal: '0.00',
  approvedWithoutAmount: 0,
  withoutProviderAmount: 0,
});
const emptyMonth = (month, currency) => ({
  month,
  currency,
  count: 0,
  providerPaid: '0.00',
  requestedOnly: '0.00',
  withoutProviderAmount: 0,
  outOfPocket: '0.00',
});

/**
 * @param {object} finance resumen financiero (finance.summary)
 * @param {{ month: string, currency: string, total: string }[]} rows gasto médico propio por mes y moneda
 * @returns {object} el mismo resumen con ese gasto sumado en claimSpend y claimSpendMonthly
 */
function addPersonalMedical(finance, rows) {
  if (!rows?.length) return finance;
  const spend = new Map((finance?.claimSpend ?? []).map((row) => [row.currency, { ...row }]));
  const monthly = new Map(
    (finance?.claimSpendMonthly ?? []).map((row) => [`${row.month}:${row.currency}`, { ...row }]),
  );
  for (const { month, currency, total } of rows) {
    const amount = toMinor(total);
    const row = spend.get(currency) ?? emptySpend(currency);
    row.providerPaid = plus(row.providerPaid, amount);
    row.medicalSpend = plus(row.medicalSpend, amount);
    spend.set(currency, row);

    const key = `${month}:${currency}`;
    const point = monthly.get(key) ?? emptyMonth(month, currency);
    point.providerPaid = plus(point.providerPaid, amount);
    // Es gasto de bolsillo, pero solo se suma si ya es un dato conocido: si el mes tiene trámites sin
    // resolver, el de bolsillo sigue desconocido (null), no se rellena.
    if (point.outOfPocket !== null) point.outOfPocket = plus(point.outOfPocket, amount);
    monthly.set(key, point);
  }
  return {
    ...finance,
    claimSpend: [...spend.values()].sort((a, b) => a.currency.localeCompare(b.currency)),
    claimSpendMonthly: [...monthly.values()].sort(
      (a, b) => a.month.localeCompare(b.month) || a.currency.localeCompare(b.currency),
    ),
  };
}

module.exports = { addPersonalMedical };
