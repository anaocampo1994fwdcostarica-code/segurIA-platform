import { useState, type FormEvent } from "react";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import PolicyWorkspaceSelector from "../../components/insurance/PolicyWorkspaceSelector";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { localIsoDate } from "../../utils/format";

const statusLabel: Record<string, string> = {
  contracted_documented: "Documentado como contratado",
  conflict: "Fuentes en conflicto; requiere revisión",
  offered_only: "Ofrecido; no consta contratado",
  not_contracted: "No consta como contratado",
  unknown: "No se pudo determinar con estas fuentes",
};

export default function PolicyBenefitsPage() {
  const selection = usePolicySelection();
  const { authorized } = useAuth();
  const [asOf, setAsOf] = useState(localIsoDate());
  const [resolution, setResolution] =
    useState<insurance.BenefitResolution | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selection.policyId || !asOf) return;
    setBusy(true);
    setError(null);
    setResolution(null);
    try {
      const result = await authorized((token) =>
        insurance.resolvePolicyBenefits(selection.policyId, asOf, token),
      );
      setResolution(result);
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(
          describeApiError(cause, "No pudimos consultar los beneficios."),
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="insurance-page phase-page">
      <p className="private-portal__eyebrow">Mis seguros</p>
      <h1>Mis beneficios</h1>
      <p>
        Consulte la evidencia contractual para una fecha. Las opciones ofrecidas
        se muestran separadas de los beneficios documentados como contratados.
      </p>
      <PolicyWorkspaceSelector selection={selection} />
      {selection.policyId && selection.versionId && (
        <Card>
          <form
            className="insurance-form"
            onSubmit={(event) => void submit(event)}
          >
            <FormField
              label="Fecha del servicio o incidente"
              name="asOf"
              type="date"
              required
              value={asOf}
              onChange={(event) => setAsOf(event.target.value)}
            />
            <Button type="submit" loading={busy}>
              Consultar beneficios
            </Button>
          </form>
          {error && <Alert tone="error">{error}</Alert>}
          {resolution && (
            <section aria-live="polite" aria-label="Beneficios para la fecha">
              <p>Estado de las fuentes: {resolution.sources.status}.</p>
              {resolution.sources.conflicts.map((conflict, index) => (
                <Alert tone="warning" key={`${conflict.reason}-${index}`}>
                  {conflict.reason}
                </Alert>
              ))}
              {resolution.benefits.length === 0 ? (
                <p>No hay beneficios documentados para esta fecha.</p>
              ) : (
                <ul className="dashboard-list">
                  {resolution.benefits.map((benefit) => (
                    <li key={benefit.benefitKey}>
                      <strong>
                        {benefit.contracted?.name ?? benefit.benefitKey}
                      </strong>
                      <span>
                        {statusLabel[benefit.status] ?? statusLabel.unknown}
                      </span>
                      {benefit.contracted?.limitAmount && (
                        <span>
                          Límite registrado: {benefit.contracted.limitAmount}{" "}
                          {benefit.contracted.currency ?? ""}
                        </span>
                      )}
                      {benefit.offered.length > 0 && (
                        <span>
                          {benefit.offered.length} opción(es) ofrecida(s), no
                          acreditadas como contratadas.
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {resolution.sources.uncertain.map((source) => (
                <Alert tone="warning" key={source.id}>
                  Fuente pendiente de aclaración: {source.reason}
                </Alert>
              ))}
            </section>
          )}
        </Card>
      )}
    </div>
  );
}
