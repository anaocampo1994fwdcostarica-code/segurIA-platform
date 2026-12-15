import { useState, type FormEvent } from "react";
import type { ClaimTracking } from "../../services/claimsService";
import type { ManagedDocument } from "../../services/insuranceService";
import { Button } from "../design-system";

/** Documentos del trámite y adjunto directo, sin necesidad de consultar IA. */
export default function ClaimAttachDocument({
  claim,
  documents,
  busy,
  onAttach,
}: {
  claim: ClaimTracking;
  /** `null` mientras la lista no se haya podido consultar. */
  documents: ManagedDocument[] | null;
  busy: boolean;
  onAttach: (documentId: string) => Promise<boolean>;
}) {
  const [selected, setSelected] = useState("");
  const [attached, setAttached] = useState(false);
  const available = (documents ?? []).filter(
    (doc) => !claim.documents.some((item) => item.id === doc.id),
  );

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || busy) return;
    setAttached(false);
    if (await onAttach(selected)) {
      setSelected("");
      setAttached(true);
    }
  }

  return (
    <section>
      <h3>Documentos asociados</h3>
      {claim.documents.length ? (
        <ul>
          {claim.documents.map((doc) => (
            <li key={doc.id}>
              {doc.filename} · {Math.round(doc.sizeBytes / 1024)} KB
            </li>
          ))}
        </ul>
      ) : (
        <p className="phase-muted">Aún no hay documentos adjuntos.</p>
      )}
      {available.length ? (
        <form className="phase-inline" onSubmit={(event) => void submit(event)}>
          <label>
            Documento a adjuntar
            <select
              required
              value={selected}
              onChange={(event) => {
                setSelected(event.target.value);
                setAttached(false);
              }}
            >
              <option value="">Seleccione un documento</option>
              {available.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.filename}
                </option>
              ))}
            </select>
          </label>
          <Button type="submit" size="sm" disabled={busy || !selected}>
            Adjuntar documento
          </Button>
        </form>
      ) : (
        <p className="phase-muted">
          {!documents
            ? "La lista de sus documentos no está disponible por ahora."
            : documents.length
              ? "Todos sus documentos personales ya están adjuntos."
              : "Para adjuntar un documento, súbalo primero en Mis documentos."}
        </p>
      )}
      <p className="phase-muted" role="status">
        {attached && "Documento adjuntado al seguimiento."}
      </p>
    </section>
  );
}
