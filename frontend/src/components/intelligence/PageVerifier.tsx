// Verificación de una referencia: trae el texto de la página y resalta el fragmento.
// Todo se muestra como texto plano.
import { useCallback, useState } from "react";
import { Alert, Button } from "../design-system";
import { useResource } from "../../hooks/useResource";
import * as ai from "../../services/intelligenceService";
import LoadState from "./LoadState";
import { findQuoteRange } from "./quoteRange";

interface Reference {
  target: ai.Target;
  pageNumber: number;
  quote: string;
}

function PageText({ target, pageNumber, quote }: Reference) {
  const { policyId, versionId } = target;
  const load = useCallback(
    (token: string) =>
      ai.getPolicyPage(token, { policyId, versionId }, pageNumber),
    [policyId, versionId, pageNumber],
  );
  const page = useResource(load, "No pudimos cargar la página citada.");
  if (!page.data)
    return (
      <LoadState
        error={page.error}
        label="Cargando la página"
        onRetry={() => void page.reload()}
      />
    );
  const { text, pageCount } = page.data;
  const range = findQuoteRange(text, quote);
  return (
    <>
      {range ? (
        <p className="ds-note" role="status">
          Fragmento resaltado en la página {pageNumber} de {pageCount}.
        </p>
      ) : (
        <Alert tone="warning">
          No pudimos ubicar el fragmento exacto en esta página. Compare con el
          PDF original.
        </Alert>
      )}
      <div
        className="ai-scroll"
        tabIndex={0}
        role="region"
        aria-label={`Texto de la página ${pageNumber}`}
      >
        {range ? (
          <>
            {text.slice(0, range[0])}
            <mark
              className="ai-mark"
              ref={(node) => node?.scrollIntoView?.({ block: "nearest" })}
            >
              {text.slice(range[0], range[1])}
            </mark>
            {text.slice(range[1])}
          </>
        ) : (
          text
        )}
      </div>
    </>
  );
}

export default function PageVerifier({
  context,
  ...props
}: Reference & {
  /** Distingue cada botón para quien usa lector de pantalla. */
  context?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="ai-verifier">
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? "Ocultar" : "Verificar en"} página {props.pageNumber}
        {context && <span className="a11y-sr-only">: {context}</span>}
      </Button>
      {open && <PageText {...props} />}
    </div>
  );
}
