const { segmentPages } = require('../../src/modules/insurance-intelligence/policy-reader-segments');

const pages = (count, size = 20) =>
  Array.from({ length: count }, (_, index) => ({ pageNumber: index + 1, text: `p${index + 1} ${'x'.repeat(size)}` }));

test('separa páginas extensas en segmentos limitados y conserva el contexto original', () => {
  const segments = segmentPages(pages(39));
  expect(segments).toHaveLength(2);
  expect(segments[0].pages.map((page) => page.pageNumber)).toEqual(Array.from({ length: 20 }, (_, index) => index + 1));
  expect(segments[1].pages[0]).toMatchObject({ pageNumber: 20, boundaryContext: true });
  expect(segments[1].pages.at(-1).pageNumber).toBe(39);
  const analyzed = new Set(
    segments.flatMap((segment) => segment.pages.filter((page) => !page.boundaryContext).map((page) => page.pageNumber)),
  );
  expect(analyzed.size).toBe(39);
  expect(analyzed.has(39)).toBe(true);
});

test('no inicia una lectura si una página o el documento excede la capacidad operativa', () => {
  expect(() => segmentPages(pages(101))).toThrow(expect.objectContaining({ code: 'AI_INPUT_TOO_LARGE' }));
  expect(() => segmentPages([{ pageNumber: 1, text: 'x'.repeat(25_001) }])).toThrow(
    expect.objectContaining({ code: 'AI_INPUT_TOO_LARGE' }),
  );
});
