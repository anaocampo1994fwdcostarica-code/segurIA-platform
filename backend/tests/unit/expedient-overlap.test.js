const { overlap } = require('../../src/modules/document-management/expedient-overlap');

const page = (sourcePage, included = true) => ({ sourcePage, included });
const manifest = (...documents) => ({ documents: documents.map(([documentId, pages]) => ({ documentId, pages })) });
const manifests = new Map([
  ['ab', manifest(['a', [page(1)]], ['b', [page(1)]])],
  ['a1', manifest(['a', [page(1), page(2, false)]])],
  ['ab-v2', manifest(['a', [page(1)]], ['b', [page(1)]])],
  ['sin-b', manifest(['a', [page(1)]], ['b', [page(1, false)]])],
  ['ab-c', manifest(['ab', [page(1), page(2)]], ['c', [page(1)]])],
]);

describe('solapamiento de páginas en el expediente', () => {
  test.each([
    ['consolidado con todo ya incluido', 'ab', ['a', 'b'], 'all'],
    ['consolidado con un original nuevo', 'ab', ['a'], 'partial'],
    ['original de un consolidado ya incluido', 'a', ['ab'], 'all'],
    ['otra versión de la misma composición', 'ab-v2', ['ab'], 'all'],
    ['original completo frente a un consolidado de una sola página', 'a', ['a1'], 'partial'],
    ['consolidado parcial frente a su original', 'a1', ['a'], 'all'],
    ['un original con todo excluido no cuenta', 'sin-b', ['b'], 'none'],
    ['consolidado de consolidados', 'ab-c', ['a', 'b', 'c'], 'all'],
    ['sin relación', 'ab', ['c'], 'none'],
  ])('%s', (_, candidate, included, expected) => {
    expect(overlap(candidate, included, manifests)).toBe(expected);
  });
});
