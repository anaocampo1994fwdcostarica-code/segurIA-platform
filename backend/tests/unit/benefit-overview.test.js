const {
  buildBenefitOverview,
  parseLimit,
  withUsage,
} = require('../../src/modules/insurance-intelligence/benefit-overview');

// Texto sintético con la misma disposición que la póliza de demostración (tabulador entre celdas).
const pages = [
  {
    pageNumber: 1,
    text: [
      'ASEGURADORA EJEMPLO DEMO, S. A.',
      '',
      '1. Condiciones particulares',
      '',
      'Concepto\tDetalle',
      '',
      'Número de póliza\tDEMO-0123',
      '',
      'Producto\tSeguro de Salud - Plan Ejemplo',
      '',
      'Vigencia\tDesde el 1 de enero de 2026 hasta el 31 de diciembre de 2026',
    ].join('\n'),
  },
  {
    pageNumber: 3,
    text: [
      '5. Beneficios y coberturas',
      '',
      'Beneficio\tLímite anual por',
      'persona\tCondiciones',
      '',
      'Hospitalización (habitación',
      'semiprivada)\tHasta ₡ 40 000 000',
      '(suma máxima)\tIncluye honorarios y medicamentos.',
      '',
      'Consultas de medicina',
      'general\t12 consultas por año\tCopago de ₡ 8 000.',
      '',
      'Emergencias y urgencias\tHasta ₡ 5 000 000 por',
      'evento\tDar aviso en 48 horas.',
      '',
      'Medicamentos ambulatorios\tHasta ₡ 1 200 000\tCon receta; coaseguro del 20 %.',
      '',
      'Salud mental (psicología y psiquiatría)\t20 sesiones por año\tCopago de ₡ 12 000 por sesión.',
      '',
      'Fisioterapia y rehabilitación\t20 sesiones por año\tCon orden médica.',
      '',
      'Atención dental por accidente\tHasta ₡ 600 000\tSolo por accidente.',
      '',
      'Chequeo médico preventivo anual\t1 por año\tSin deducible ni coaseguro en la Red',
      'Preferente.',
    ].join('\n'),
  },
  {
    pageNumber: 4,
    text: [
      '6. Beneficios adicionales',
      '',
      '6.1 Segunda opinión médica. Una vez por diagnóstico grave, sin costo para el asegurado.',
      '',
      '6.4 Vacunas del esquema recomendado. Hasta ₡ 150 000 por año en la Red Preferente.',
      '',
      '6.5 Cobertura opcional de lentes. Con prima adicional de ₡ 36 000 al año. Cubre hasta ₡ 120 000 por año en armazón y lentes.',
    ].join('\n'),
  },
  {
    pageNumber: 7,
    text: [
      '13. Resumen para el asegurado',
      '',
      'Dato clave\tValor',
      '',
      'Coaseguro (Red Preferente / fuera de la red)\t10 % / 30 %',
    ].join('\n'),
  },
];

describe('resumen de beneficios leído del PDF', () => {
  const overview = buildBenefitOverview(pages, { policyNumber: 'DEMO-0123' });
  const byName = (text) => overview.benefits.find((item) => item.name.startsWith(text));

  test('toma los datos de portada del documento, con número enmascarado', () => {
    expect(overview.documentData.insurer.value).toBe('ASEGURADORA EJEMPLO DEMO, S. A.');
    expect(overview.documentData.policyNumber.value).toBe('••••0123');
    expect(overview.documentData.validity.pageNumber).toBe(1);
  });

  test('lista cada beneficio con su página y sin filas partidas ni encabezados', () => {
    const names = overview.benefits.map((item) => item.name);
    expect(names).toEqual(
      expect.arrayContaining([
        'Salud mental (psicología y psiquiatría)',
        'Fisioterapia y rehabilitación',
        'Chequeo médico preventivo anual',
        'Vacunas del esquema recomendado',
      ]),
    );
    expect(names).not.toContain('persona');
    expect(names).not.toContain('evento');
    expect(names).not.toContain('(suma máxima)');
    expect(byName('Salud mental').page).toBe(3);
    expect(byName('Vacunas').page).toBe(4);
    expect(overview.benefits.every((item) => item.quoteVerified)).toBe(true);
  });

  test('une las filas cortadas por el salto de línea', () => {
    expect(byName('Emergencias').limit).toEqual({ kind: 'money', text: 'Hasta ₡ 5 000 000 por evento' });
    expect(byName('Hospitalización').limit.text).toBe('Hasta ₡ 40 000 000');
  });

  test('«contratadas» solo para límites de sesiones o usos; el dinero queda como monto', () => {
    expect(byName('Salud mental').limit).toMatchObject({ kind: 'count', quantity: 20, unit: 'sesiones' });
    expect(byName('Consultas de medicina').limit).toMatchObject({ kind: 'count', quantity: 12 });
    expect(byName('Chequeo').limit).toMatchObject({ kind: 'count', quantity: 1, unit: 'uso' });
    expect(byName('Atención dental').limit).toEqual({ kind: 'money', text: 'Hasta ₡ 600 000' });
    expect(byName('Vacunas').limit).toEqual({ kind: 'money', text: 'Hasta ₡ 150 000 por año' });
    expect(byName('Segunda opinión').limit.kind).toBe('text');
  });

  test('si hay prima y tope, el límite es el que dice «hasta»', () => {
    expect(byName('Cobertura opcional').limit.text).toBe('Hasta ₡ 120 000 por año');
    expect(byName('Cobertura opcional').optional).toBe(true);
  });

  test('cobertura derivada del coaseguro de la póliza, rotulada como tal', () => {
    expect(overview.policyCoinsurance).toMatchObject({ inNetwork: 10, outOfNetwork: 30, page: 7 });
    expect(byName('Salud mental').coverage).toMatchObject({
      kind: 'policy_coinsurance',
      percent: 90,
      outOfNetworkPercent: 70,
      label: 'según el coaseguro de su póliza',
    });
  });

  test('el coaseguro propio del beneficio o la ausencia de coaseguro prevalecen sobre el general', () => {
    expect(byName('Medicamentos').coverage).toMatchObject({ kind: 'benefit_coinsurance', percent: 80 });
    expect(byName('Chequeo').coverage).toMatchObject({ kind: 'no_coinsurance', percent: null });
    expect(byName('Segunda opinión').coverage).toMatchObject({ kind: 'no_cost', percent: null });
  });

  test('sin coaseguro rotulado no se inventa una cobertura', () => {
    const sin = buildBenefitOverview(pages.filter((page) => page.pageNumber !== 7));
    expect(sin.policyCoinsurance).toBeNull();
    expect(sin.benefits.find((item) => item.name.startsWith('Salud mental')).coverage).toBeNull();
  });

  test('utilizadas = lo registrado; disponibles = contratadas − utilizadas solo para conteos', () => {
    const used = withUsage(overview, [{ id: 'b1', name: 'Salud mental', registeredCount: 2, quantityUsed: '2.00' }]);
    const mental = used.benefits.find((item) => item.name.startsWith('Salud mental'));
    expect(mental.usage).toEqual({ benefitId: 'b1', registeredCount: 2, used: 2, available: 18 });
    const dental = used.benefits.find((item) => item.name.startsWith('Atención dental'));
    expect(dental.usage).toMatchObject({ used: null, available: null });
    const physio = used.benefits.find((item) => item.name.startsWith('Fisioterapia'));
    expect(physio.usage).toMatchObject({ benefitId: null, registeredCount: 0, used: 0, available: 20 });
  });

  test('el uso no se reparte entre beneficios de nombre parecido ni se cuenta dos veces', () => {
    const general = overview.benefits.find((item) => item.name.startsWith('Consultas'));
    const twins = {
      ...overview,
      benefits: [general, { ...general, key: 'otra', name: 'Consultas con especialista' }],
    };
    const ambiguous = withUsage(twins, [{ id: 'c', name: 'Consultas', registeredCount: 3, quantityUsed: '3' }]);
    expect(ambiguous.benefits.every((item) => item.usage.benefitId === null)).toBe(true);
    const exact = withUsage(overview, [
      { id: 'x', name: 'Fisioterapia y rehabilitación', registeredCount: 1, quantityUsed: '1' },
      { id: 'y', name: 'Fisioterapia y rehabilitación', registeredCount: 1, quantityUsed: '1' },
    ]);
    expect(exact.benefits.filter((item) => item.usage.benefitId).length).toBe(1);
  });

  test('«no cubre … 50 %» no es una cobertura explícita', () => {
    const negated = [
      {
        pageNumber: 3,
        text: ['Beneficio\tLímite', 'Cuidado especial\tHasta ₡ 10 000\tNo cubre gastos de acompañante 50 %.'].join(
          '\n',
        ),
      },
    ];
    const result = buildBenefitOverview(negated);
    expect(result.benefits.every((item) => item.coverage?.kind !== 'explicit')).toBe(true);
  });

  test('parseLimit no completa lo que el texto no dice', () => {
    expect(parseLimit('')).toBeNull();
    expect(parseLimit('Según el plan')).toEqual({ kind: 'text', text: 'Según el plan' });
  });
});
