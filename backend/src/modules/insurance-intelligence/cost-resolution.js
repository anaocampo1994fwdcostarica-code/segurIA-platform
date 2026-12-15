// Une los parámetros leídos de la póliza con lo que indica la persona y decide si se puede calcular.
// Distingue: valor identificado / cero expreso / no aplica / no encontrado / dato ingresado por la
// persona. Nada desconocido se trata como cero, y lo ingresado nunca se guarda como cláusula.
const { calculate } = require('./cost-engine');

const dec = (value) => (value / 100).toFixed(2);
const toCents = (value) => Math.round(Number(value) * 100);
const cond = (key, label, status, extra = {}) => ({
  key,
  label,
  status,
  value: null,
  text: null,
  page: null,
  quote: null,
  userEntered: false,
  ...extra,
});

function resolveCost(params, request) {
  const service = params.services.find((item) => item.key === request.serviceKey);
  if (!service) return { error: 'SERVICE_NOT_FOUND' };
  const side = request.modality === 'out' ? 'out' : 'in';
  const conditions = [];
  const missing = [];
  const warnings = [];
  const block = (key, title, why, userCanEnter = null) =>
    missing.push({ key, title, why, state: 'not_in_document', userCanEnter });

  // % a cargo del asegurado (coaseguro). Cobertura % es su complemento: se aplica una sola vez.
  let patientPercent = null;
  let coinsurance;
  const scoped = service.scope.includes(side);
  const cover = service.coverage;
  if (scoped && cover && (cover.kind === 'no_coinsurance' || cover.kind === 'no_cost')) {
    patientPercent = 0;
    coinsurance = cond('coinsurance', 'Coaseguro', 'zero_explicit', {
      value: 0,
      text: cover.label,
      page: service.page,
      quote: service.quote,
    });
  } else if (
    scoped &&
    cover &&
    (cover.kind === 'explicit' || cover.kind === 'benefit_coinsurance') &&
    (cover.percent ?? null) !== null
  ) {
    patientPercent = 100 - cover.percent;
    coinsurance = cond('coinsurance', 'Coaseguro', 'identified', {
      value: patientPercent,
      text: cover.label,
      page: service.page,
      quote: service.quote,
    });
  } else {
    const general = service.coinsurance?.[side] ?? params.coinsurance[side];
    coinsurance = cond('coinsurance', 'Coaseguro', general.status, {
      value: general.value,
      text: general.text,
      page: general.page,
      quote: general.quote,
    });
    if (['identified', 'zero_explicit'].includes(general.status)) patientPercent = general.value ?? 0;
    else if (general.status === 'not_applicable') patientPercent = 0;
  }
  if (patientPercent === null)
    block(
      'coinsurance',
      'Coaseguro o porcentaje de cobertura',
      'Sin él no se puede saber qué parte del gasto paga la aseguradora.',
    );
  conditions.push(
    cond(
      'coverage',
      'Cobertura',
      patientPercent === null
        ? 'not_found'
        : coinsurance.status === 'zero_explicit'
          ? 'identified'
          : coinsurance.status,
      {
        value: patientPercent === null ? null : 100 - patientPercent,
        text: patientPercent === null ? null : 'Complemento del coaseguro: no se aplica dos veces.',
        page: coinsurance.page,
        quote: coinsurance.quote,
      },
    ),
    coinsurance,
  );

  // Tarifa reconocida: no se supone igual a la factura.
  let recognizedTariff = null;
  let tariff;
  if ((request.recognizedTariff ?? null) !== null) {
    recognizedTariff = request.recognizedTariff;
    tariff = cond('tariff', 'Tarifa reconocida', 'identified', {
      value: toCents(request.recognizedTariff),
      userEntered: true,
      text: 'Dato ingresado por usted',
    });
  } else if (params.recognizedTariff.status === 'identified') {
    recognizedTariff = dec(params.recognizedTariff.value);
    tariff = cond('tariff', 'Tarifa reconocida', 'identified', { ...params.recognizedTariff });
  } else if (params.invoiceBasis.status === 'identified') {
    tariff = cond('tariff', 'Tarifa reconocida', 'not_found', {
      text: 'No consta en el documento. Su ejemplo de cálculo aplica el deducible y el coaseguro sobre la factura.',
      page: params.invoiceBasis.page,
      quote: params.invoiceBasis.quote,
    });
    warnings.push(
      'Su póliza no indica una tarifa reconocida: se calculó sobre el monto facturado, como en el ejemplo del documento. Si la aseguradora reconoce una tarifa menor, su gasto será mayor.',
    );
  } else if (request.assumeBilledAsRecognized) {
    tariff = cond('tariff', 'Tarifa reconocida', 'not_found', {
      text: 'No consta en el documento. Usted indicó usar el costo del servicio.',
      userEntered: true,
    });
    warnings.push(
      'Se usó el costo del servicio como monto reconocido por decisión suya: la aseguradora puede reconocer una tarifa menor.',
    );
  } else {
    tariff = cond('tariff', 'Tarifa reconocida', 'not_found');
    block(
      'tariff',
      'Tarifa reconocida',
      'Su póliza no la indica y no se puede suponer que la aseguradora reconoce todo el monto facturado.',
      { field: 'recognizedTariff', alternative: 'assumeBilledAsRecognized' },
    );
  }
  conditions.push(tariff);

  // Deducible pendiente (no es el contractual): lo que falta cubrir este año.
  let deductiblePending = null;
  let deductible;
  const contractual = service.deductible?.[side] ?? params.deductible[side];
  if (service.deductibleWaived && scoped) {
    deductiblePending = 0;
    deductible = cond('deductible', 'Deducible pendiente', 'not_applicable', {
      value: 0,
      text: 'No aplica a este servicio según el documento',
      page: service.page,
      quote: service.quote,
    });
  } else if ((request.deductiblePending ?? null) !== null) {
    deductiblePending = toCents(request.deductiblePending);
    deductible = cond('deductible', 'Deducible pendiente', 'identified', {
      value: deductiblePending,
      userEntered: true,
      text: 'Dato ingresado por usted',
      contractual: contractual.value,
    });
  } else if (['identified', 'zero_explicit'].includes(contractual.status)) {
    deductiblePending = contractual.value ?? 0;
    deductible = cond('deductible', 'Deducible pendiente', contractual.status, {
      value: deductiblePending,
      page: contractual.page,
      quote: contractual.quote,
      contractual: contractual.value,
      text: 'Deducible anual del contrato; se supone que aún no lo ha usado.',
    });
  } else if (contractual.status === 'not_applicable') {
    deductiblePending = 0;
    deductible = cond('deductible', 'Deducible pendiente', 'not_applicable', {
      value: 0,
      page: contractual.page,
      quote: contractual.quote,
    });
  } else {
    deductible = cond('deductible', 'Deducible pendiente', 'not_found');
    block(
      'deductible',
      'Deducible',
      'Sin él no se puede saber cuánto del gasto queda a su cargo antes del coaseguro.',
      { field: 'deductiblePending' },
    );
  }
  conditions.push(deductible);

  // Copago adicional.
  const own = service.copay[side];
  let copay = 0;
  let copayCondition;
  if (['identified', 'zero_explicit'].includes(own.status)) {
    copay = own.value ?? 0;
    copayCondition = cond('copay', 'Copago adicional', own.status, {
      value: copay,
      text: own.text,
      page: own.page,
      quote: own.quote,
    });
  } else if (own.status === 'not_applicable') {
    copayCondition = cond('copay', 'Copago adicional', 'not_applicable', {
      text: own.text,
      page: own.page,
      quote: own.quote,
    });
  } else if (service.copay[side === 'in' ? 'out' : 'in'].status === 'identified') {
    copayCondition = cond('copay', 'Copago adicional', 'not_found', {
      text: 'El documento fija un copago para este servicio, pero no dice si rige en esta modalidad.',
    });
    warnings.push(
      'Resultado parcial: no consta si el copago de este servicio rige en esta modalidad, por lo que no se incluyó.',
    );
  } else if (params.copayListed) {
    copayCondition = cond('copay', 'Copago adicional', 'not_applicable', {
      text: 'El documento no fija un copago para este servicio.',
    });
  } else {
    copayCondition = cond('copay', 'Copago adicional', 'not_found', {
      text: 'No consta información de copago en el documento.',
    });
    warnings.push('Resultado parcial: no consta información de copago en el documento, por lo que no se incluyó.');
  }
  conditions.push(copayCondition);

  const currency = params.currency ?? request.currency ?? null;
  if (!currency)
    block('currency', 'Moneda de la póliza', 'El documento no permite identificar la moneda de sus montos.');
  const cap = params.coinsuranceCap[side];
  const serviceLimit =
    service.limit?.kind === 'money' && service.limit.currency === currency ? service.limit.cents : null;
  const insuredLimit =
    params.sumInsured.status === 'identified' && params.sumInsured.currency === currency
      ? params.sumInsured.value
      : null;
  if (service.limit?.kind === 'count')
    warnings.push(
      `Su póliza limita este servicio a ${service.limit.text}. La estimación no descuenta lo ya utilizado.`,
    );
  if (service.limit?.kind === 'money' && serviceLimit === null && service.limit.currency)
    warnings.push('El límite de este servicio está en otra moneda y no se aplicó.');
  if (params.order.status !== 'identified')
    warnings.push(
      'El documento no indica el orden de aplicación del deducible y el coaseguro; se aplicó primero el deducible.',
    );
  const { validity } = params;
  if (validity && request.serviceDate && request.serviceDate < validity.from)
    warnings.push(
      `La fecha de atención está fuera de la vigencia que indica el documento: es anterior a su inicio (${validity.from.split('-').reverse().join('/')}). Es solo una simulación.`,
    );
  else if (validity?.to && request.serviceDate && request.serviceDate > validity.to)
    warnings.push('La fecha de atención está fuera de la vigencia que indica el documento.');

  const ready = missing.length === 0;
  const result =
    ready && (request.amount ?? null) !== null
      ? calculate({
          currency,
          amount: request.amount,
          modality: side,
          recognizedTariff,
          deductiblePending: dec(deductiblePending),
          patientPercent,
          coinsuranceCap: cap.status === 'identified' ? dec(cap.value) : null,
          copay: dec(copay),
          serviceLimit: serviceLimit === null ? null : dec(serviceLimit),
          insuredLimit: insuredLimit === null ? null : dec(insuredLimit),
          order: params.order.status === 'identified' ? params.order.value : 'deductible_first',
        })
      : null;
  return {
    ready,
    partial: ready && warnings.some((w) => w.startsWith('Resultado parcial')),
    conditions,
    missing,
    warnings,
    calculation: result,
    serviceName: service.name,
    currency,
  };
}

module.exports = { resolveCost };
