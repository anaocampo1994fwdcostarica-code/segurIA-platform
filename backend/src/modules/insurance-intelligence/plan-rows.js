// Filas «Concepto ⇥ Valor» de las tablas de una póliza (condiciones particulares y participación).
const { quoteMatches, stripAccents } = require('./text-safety');

const plain = (value) => stripAccents(String(value).toLowerCase()).replace(/\s+/g, ' ').trim();
const flat = (value) => String(value).replace(/\s+/g, ' ').trim();

function planRows(pages) {
  return pages.flatMap(({ pageNumber, text }) =>
    text.split(/\n[ \t]*\n/).flatMap((block) => {
      const cells = block.split('\t').map(flat);
      const quote = flat(block);
      return cells.length === 2 && cells[0] && cells[1] && quoteMatches(text, quote)
        ? [{ label: plain(cells[0]), name: cells[0], value: cells[1], page: pageNumber, quote }]
        : [];
    }),
  );
}

module.exports = { planRows };
