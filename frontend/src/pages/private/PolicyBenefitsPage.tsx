// Mis beneficios: los beneficios que el PDF de la póliza dice cubrir, con su página.
// Lectura local del documento (sin modelo): no exige confirmar cláusulas y no inventa datos.
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import BenefitCard from "../../components/benefits/BenefitCard";
import { NOT_IN_DOCUMENT } from "../../components/benefits/benefitView";
import BenefitDialog from "../../components/benefits/BenefitDialog";
import ConfirmationBadge from "../../components/insights/ConfirmationBadge";
import { ScreenHeader } from "../../components/design-system";
import SavedCoverage from "../../components/insights/SavedCoverage";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useResource } from "../../hooks/useResource";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import * as ai from "../../services/intelligenceService";
import * as insurance from "../../services/insuranceService";
import { formatDate, localIsoDate } from "../../utils/format";
import "./policy-benefits.css";

const UNCONFIRMED_NUMBER = "Sin confirmar";

/** Número de póliza enmascarado, solo si de verdad se conoce. */
const knownNumber = (value: string | null | undefined) =>
  value && value !== UNCONFIRMED_NUMBER ? value : null;

function validityOf(
  overview: ai.BenefitOverview | null,
  policy: insurance.PolicySummary,
) {
  if (overview?.documentData?.validity)
    return overview.documentData.validity.value;
  if (policy.startDate)
    return `Desde el ${formatDate(policy.startDate)}${policy.endDate ? ` hasta el ${formatDate(policy.endDate)}` : ""}`;
  return null;
}

export default function PolicyBenefitsPage() {
  const [query] = useSearchParams();
  const selection = usePolicySelection(
    query.get("policyId") ?? "",
    query.get("versionId") ?? "",
  );
  const { authorized } = useAuth();
  const { policyId, versionId } = selection;
  const [open, setOpen] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const policy = selection.policies?.find((item) => item.id === policyId);

  const load = useCallback(
    (token: string) => ai.getBenefitOverview(token, { policyId, versionId }),
    [policyId, versionId],
  );
  const overview = useResource(
    policyId && versionId ? load : null,
    "No pudimos consultar los beneficios.",
  );

  // Pendientes: beneficios con conflicto o sin contrato establecido en la resolución contractual.
  useEffect(() => {
    if (!policyId) return;
    let cancelled = false;
    Promise.resolve()
      .then(() =>
        authorized((token) =>
          insurance.resolvePolicyBenefits(policyId, localIsoDate(), token),
        ),
      )
      .then((result) => {
        if (!cancelled)
          setPending(
            result.benefits.filter(
              (item) =>
                item.status === "conflict" ||
                item.status === "contract_not_established",
            ).length,
          );
      })
      .catch((cause) => {
        if (!cancelled && !(cause instanceof StaleSessionError)) setPending(0);
      });
    return () => {
      cancelled = true;
    };
  }, [policyId, authorized]);

  const data = overview.data;
  const benefits = data?.benefits ?? [];
  const selected = benefits.find((item) => item.key === open) ?? null;
  const contracted = benefits.filter((item) => !item.optional).length;
  const tracked = benefits.filter(
    (item) => item.usage.registeredCount > 0,
  ).length;
  const loading = Boolean(policyId && versionId) && !data && !overview.error;
  const analysisPath = policy
    ? `/asegurado/polizas/${policy.id}/analisis${versionId ? `?versionId=${encodeURIComponent(versionId)}` : ""}`
    : "/asegurado/polizas";
  const closeDialog = useCallback(() => setOpen(null), []);

  return (
    <main className="insurance-page phase-page benefits-page">
      <ScreenHeader
        title="Mis beneficios"
        description="Conozca los servicios que cubre su seguro y cómo aprovecharlos."
        icon="♡"
      />
      {selection.error && (
        <div role="alert">
          {selection.error}{" "}
          <button type="button" onClick={selection.reload}>
            Reintentar
          </button>
        </div>
      )}
      {!selection.policies && !selection.error && (
        <p role="status">Cargando sus seguros…</p>
      )}
      {selection.policies?.length === 0 && (
        <div className="benefits-empty">
          <p>
            Todavía no tenemos información sobre los beneficios de su seguro.
            Analice el documento de su póliza para conocer las coberturas y
            condiciones identificadas.
          </p>
          <Link to="/asegurado/polizas">Analizar mi póliza</Link>
        </div>
      )}
      {selection.policies && selection.policies.length > 1 && (
        <label className="benefits-picker">
          Seguro que desea consultar
          <select
            value={policyId}
            onChange={(event) => {
              setOpen(null);
              selection.selectPolicy(event.target.value);
            }}
          >
            {selection.policies.map((item) => (
              <option key={item.id} value={item.id}>
                {policyTypeLabel(item.policyType)} ·{" "}
                {item.insurerName ??
                  item.currentVersion?.document.filename ??
                  "Póliza"}
                {knownNumber(item.policyNumberMasked)
                  ? ` · ${item.policyNumberMasked}`
                  : ""}
              </option>
            ))}
          </select>
        </label>
      )}
      {policy && (
        <>
          <section className="benefits-policy" aria-label="Seguro seleccionado">
            <span>
              Seguro {policyTypeLabel(policy.policyType).toLowerCase()}
            </span>
            {loading ? (
              <p role="status">Leyendo su póliza…</p>
            ) : (
              <>
                <h2>
                  {data?.documentData?.insurer?.value ??
                    policy.insurerName ??
                    NOT_IN_DOCUMENT}
                </h2>
                <p>
                  <strong>
                    {data?.documentData?.product?.value ??
                      policy.productName ??
                      NOT_IN_DOCUMENT}
                  </strong>
                  {" · Póliza "}
                  {data?.documentData?.policyNumber?.value ??
                    knownNumber(policy.policyNumberMasked) ??
                    NOT_IN_DOCUMENT}
                </p>
                <p>Vigencia: {validityOf(data, policy) ?? NOT_IN_DOCUMENT}</p>
              </>
            )}
          </section>

          {overview.error && (
            <div role="alert" className="benefits-notice">
              {overview.error}{" "}
              <button type="button" onClick={() => void overview.reload()}>
                Reintentar
              </button>
            </div>
          )}
          {!versionId && !overview.error && (
            <div className="benefits-empty">
              <p>
                Esta póliza aún no tiene un documento. Cárguelo para conocer sus
                beneficios.
              </p>
              <Link to={analysisPath}>Analizar mi póliza</Link>
            </div>
          )}

          {data && (
            <>
              <dl className="benefits-summary" aria-label="Resumen">
                <div>
                  <dt>Beneficios contratados</dt>
                  <dd>{contracted}</dd>
                </div>
                <div>
                  <dt>Con seguimiento</dt>
                  <dd>{tracked}</dd>
                </div>
                <div>
                  <dt>Pendientes de confirmar</dt>
                  <dd>{pending}</dd>
                </div>
              </dl>
              {benefits.length === 0 ? (
                <div className="benefits-empty">
                  <p>
                    Todavía no encontramos beneficios en el documento de su
                    póliza. Analícelo para conocer las coberturas y condiciones
                    identificadas.
                  </p>
                  <Link to={analysisPath}>Analizar mi póliza</Link>
                </div>
              ) : (
                <section aria-label="Coberturas y beneficios">
                  <h2 className="benefits-subtitle">
                    Mis coberturas y beneficios
                  </h2>
                  <div className="benefits-grid">
                    {benefits.map((benefit) => (
                      <BenefitCard
                        key={benefit.key}
                        benefit={benefit}
                        onOpen={() => setOpen(benefit.key)}
                      />
                    ))}
                  </div>
                  {data.policyCoinsurance && (
                    <p className="benefits-note">
                      Coaseguro a su cargo según su póliza:{" "}
                      {data.policyCoinsurance.inNetwork} % en la red y{" "}
                      {data.policyCoinsurance.outOfNetwork} % fuera de la red
                      (página {data.policyCoinsurance.page}).{" "}
                      <ConfirmationBadge
                        value={data.policyCoinsurance.confirmation}
                      />
                    </p>
                  )}
                  <p className="benefits-note">
                    La cobertura que no trae un porcentaje propio se calcula con
                    el coaseguro de su póliza. Confirmar las cláusulas es un
                    paso opcional: puede hacerlo en{" "}
                    <Link to={analysisPath}>el análisis de su póliza</Link>. La
                    aseguradora confirma cómo se aplica a su caso.
                  </p>
                </section>
              )}
            </>
          )}
          {versionId && <SavedCoverage target={{ policyId, versionId }} />}
        </>
      )}
      {selected && (
        <BenefitDialog
          benefit={selected}
          policyId={policyId}
          versionId={versionId}
          onClose={closeDialog}
        />
      )}
    </main>
  );
}
