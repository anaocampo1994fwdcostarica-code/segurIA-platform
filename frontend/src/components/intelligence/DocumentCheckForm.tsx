// DocumentCheck: asocia documentos propios a los requisitos confirmados de la póliza.
import { useCallback, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Button, Card } from "../design-system";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as insurance from "../../services/insuranceService";
import * as ai from "../../services/intelligenceService";
import DocumentCheckResult from "./DocumentCheckResult";
import LoadState from "./LoadState";
import { formatDate } from "./labels";

/** Máximo de elementos que acepta el backend. */
const MAX_ITEMS = 20;

export default function DocumentCheckForm({
  target,
  canRun,
  onDone,
}: {
  target: ai.Target;
  canRun: boolean;
  onDone: () => void;
}) {
  const { policyId, versionId } = target;
  const load = useCallback(
    async (token: string) => {
      const [analysis, documents] = await Promise.all([
        ai.getAnalysis(token, { policyId, versionId }),
        insurance.listDocuments(token),
      ]);
      return {
        requirements: analysis.clauses
          .filter((c) => c.confirmed && c.clauseType === "requirement")
          .slice(0, MAX_ITEMS),
        documents: documents.documents,
      };
    },
    [policyId, versionId],
  );
  const source = useResource(load, "No pudimos cargar los requisitos.");
  const [reply, setReply] = useState<ai.DocumentCheckReply | null>(null);
  const action = useAction();
  const requirements = source.data?.requirements ?? [];

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const input: ai.DocumentCheckInput = {
      ...target,
      procedureType: form.get(
        "procedureType",
      ) as ai.DocumentCheckInput["procedureType"],
      items: requirements.map((item) => ({
        requirementClauseId: item.id,
        documentId: String(form.get(item.id) ?? "") || null,
      })),
    };
    setReply(null);
    void action.run(
      (token) => ai.checkDocuments(token, input),
      "No pudimos revisar los documentos.",
      (result) => {
        setReply(result);
        onDone();
      },
    );
  }

  return (
    <Card id="document-check" aria-labelledby="document-check-title">
      <h2 id="document-check-title">DocumentCheck: revisar faltantes</h2>
      {!source.data ? (
        <LoadState
          error={source.error}
          label="Cargando requisitos"
          onRetry={() => void source.reload()}
        />
      ) : requirements.length === 0 ? (
        <p>
          Esta versión no tiene requisitos confirmados.{" "}
          <Link
            to={`/asegurado/polizas/${policyId}/analisis?versionId=${versionId}`}
          >
            Revise el análisis de la póliza
          </Link>
          .
        </p>
      ) : (
        <form className="ai-stack" onSubmit={submit}>
          <p>
            Asocie sus documentos a cada requisito. No se lee el contenido de
            los archivos. <Link to="/asegurado/documentos">Mis documentos</Link>
          </p>
          <div className="ds-field">
            <label htmlFor="check-procedure">Tipo de trámite</label>
            <select
              id="check-procedure"
              name="procedureType"
              className="ds-input"
            >
              <option value="reimbursement">Reembolso</option>
              <option value="indemnity">Indemnización</option>
            </select>
          </div>
          {requirements.map((item) => (
            <div className="ds-field" key={item.id}>
              <label htmlFor={`check-${item.id}`}>{item.title}</label>
              <select
                id={`check-${item.id}`}
                name={item.id}
                className="ds-input"
              >
                <option value="">Sin documento</option>
                {source.data?.documents.map((doc) => (
                  <option key={doc.id} value={doc.id}>
                    {doc.filename} · {formatDate(doc.createdAt)}
                  </option>
                ))}
              </select>
            </div>
          ))}
          <Button type="submit" loading={action.busy} disabled={!canRun}>
            Revisar documentos
          </Button>
        </form>
      )}
      {action.error && <Alert tone="error">{action.error}</Alert>}
      <div aria-live="polite">
        {reply && <DocumentCheckResult reply={reply} target={target} />}
      </div>
    </Card>
  );
}
