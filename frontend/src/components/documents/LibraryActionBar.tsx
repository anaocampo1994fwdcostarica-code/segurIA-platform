/** Resumen fijo mientras se recorre la lista; solo lleva al panel, sin repetir sus acciones. */
export default function LibraryActionBar({
  selectedCount,
  pageTotal,
  targetId,
}: {
  selectedCount: number;
  pageTotal: number;
  targetId: string;
}) {
  function go() {
    const target = document.getElementById(targetId);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "start" });
  }
  return (
    <div className="dl-bar" role="region" aria-label="Resumen de la selección">
      <p className="dl-bar__summary">
        <strong>
          {selectedCount}{" "}
          {selectedCount === 1 ? "seleccionado" : "seleccionados"}
        </strong>{" "}
        · Total: {pageTotal} {pageTotal === 1 ? "página" : "páginas"}
      </p>
      <button type="button" className="dl-link-button" onClick={go}>
        Ir a preparar el PDF
      </button>
    </div>
  );
}
