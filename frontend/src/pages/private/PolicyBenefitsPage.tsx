import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import * as insights from "../../services/insightsService";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { usePolicySelection } from "../../hooks/usePolicySelection";
import { localIsoDate } from "../../utils/format";
import { POLICY_TYPES } from "../../components/intelligence/labels";
import BenefitUsageTracker from "./BenefitUsageTracker";
import "./policy-benefits.css";

const reasonLabels: Record<string, string> = {
  vigencia_no_consta: "No consta la vigencia de un documento.",
  documento_sin_confirmar: "Hay un documento pendiente de confirmar.",
  alcance_de_modificacion_no_consta:
    "No consta el alcance de una modificación contractual.",
  documento_modificado_no_disponible:
    "No está disponible el documento modificado.",
  fuentes_del_mismo_tipo_sin_precedencia:
    "Hay documentos contradictorios sin precedencia confirmada.",
};
const money = (amount: string, currency: string | null) =>
  `${new Intl.NumberFormat("es-CR", { maximumFractionDigits: 2 }).format(Number(amount))} ${currency ?? "(moneda no registrada)"}`;
const benefitLimit = (amount: string, benefit: insurance.ContractBenefit) =>
  benefit.unit && !benefit.currency
    ? `${amount} ${benefit.unit}`
    : money(amount, benefit.currency);

export default function PolicyBenefitsPage() {
  const selection = usePolicySelection();
  const { authorized } = useAuth();
  const [asOf, setAsOf] = useState(localIsoDate());
  const [showDate, setShowDate] = useState(false);
  const [resolution, setResolution] =
    useState<insurance.BenefitResolution | null>(null);
  const [selected, setSelected] = useState<
    | (insurance.ContractBenefit & {
        conditions?: insurance.BenefitResolution["benefits"][number]["conditions"];
        citation?: insurance.BenefitResolution["benefits"][number]["citation"];
      })
    | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);
  const [refreshMessage, setRefreshMessage] = useState<string | null>(null);
  const policy = selection.policies?.find(
    (item) => item.id === selection.policyId,
  );
  useEffect(() => {
    if (!selected) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSelected(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [selected]);

  useEffect(() => {
    if (!selection.policyId) return;
    let cancelled = false;
    const policyId = selection.policyId;
    // Esta lectura usa únicamente resultados contractuales persistidos.
    Promise.resolve().then(() => {
      if (cancelled) return;
      setBusy(true);
      setError(null);
      setResolution(null);
      setSelected(null);
      void authorized((token) =>
        insurance.resolvePolicyBenefits(policyId, asOf, token),
      )
        .then((result) => {
          if (!cancelled) setResolution(result);
        })
        .catch((cause) => {
          if (!cancelled && !(cause instanceof StaleSessionError))
            setError(
              describeApiError(cause, "No pudimos consultar los beneficios."),
            );
        })
        .finally(() => {
          if (!cancelled) setBusy(false);
        });
    });
    return () => {
      cancelled = true;
    };
  }, [selection.policyId, asOf, authorized]);

  const contracted =
    resolution?.benefits.filter(
      (item) => item.status === "contracted_documented" && item.contracted,
    ) ?? [];
  const pending =
    resolution?.benefits.filter(
      (item) =>
        item.status === "conflict" ||
        item.status === "contract_not_established",
    ) ?? [];
  const trackedCount = contracted.filter(
    (item) => item.tracking?.registeredCount,
  ).length;

  async function refreshGuidance() {
    if (!selection.policyId || !selection.versionId) return;
    setRefreshBusy(true);
    setRefreshMessage(null);
    try {
      await authorized((token) => insights.refreshPolicyInsights(token, selection.policyId, selection.versionId));
      const result = await authorized((token) => insurance.resolvePolicyBenefits(selection.policyId, asOf, token));
      setResolution(result);
      setRefreshMessage("Orientación actualizada.");
    } catch (cause) {
      if (!(cause instanceof StaleSessionError)) setRefreshMessage(describeApiError(cause, "No se pudo actualizar la orientación."));
    } finally { setRefreshBusy(false); }
  }

  return (
    <main className="insurance-page phase-page benefits-page">
      <h1>Mis beneficios</h1>
      <p>
        Conozca los servicios que cubre su seguro, cuánto puede utilizar y qué
        requisitos debe cumplir para aprovechar sus beneficios.
      </p>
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
            value={selection.policyId}
            onChange={(event) => selection.selectPolicy(event.target.value)}
          >
            {selection.policies.map((item) => (
              <option key={item.id} value={item.id}>
                {POLICY_TYPES[item.policyType] ?? item.policyType} ·{" "}
                {item.insurerName ?? "Aseguradora no registrada"} ·{" "}
                {item.productName ? `${item.productName} · ` : ""}
                {item.policyNumberMasked}
              </option>
            ))}
          </select>
        </label>
      )}
      {policy && (
        <>
          <section className="benefits-policy" aria-label="Seguro seleccionado">
            <span>{POLICY_TYPES[policy.policyType] ?? policy.policyType}</span>
            <h2>{policy.insurerName ?? "Aseguradora no registrada"}</h2>
            {policy.productName && <p>{policy.productName}</p>}
            <p>
              Póliza {policy.policyNumberMasked} · Estado: {policy.status}
            </p>
            {policy.startDate && (
              <p>
                Desde {policy.startDate}
                {policy.endDate ? ` hasta ${policy.endDate}` : ""}
              </p>
            )}
          </section>
          <button
            className="benefits-date-toggle"
            type="button"
            onClick={() => setShowDate(!showDate)}
            aria-expanded={showDate}
          >
            Consultar beneficios para otra fecha
          </button>
          {showDate && (
            <label className="benefits-date">
              Fecha de consulta
              <input
                type="date"
                value={asOf}
                onChange={(event) => setAsOf(event.target.value)}
              />
            </label>
          )}
          {busy && <p role="status">Consultando beneficios documentados…</p>}
          {error && (
            <div role="alert">
              {error}{" "}
              <button type="button" onClick={() => setAsOf(localIsoDate())}>
                Reintentar para hoy
              </button>
            </div>
          )}
          {resolution && (
            <>
              {resolution.sources.status !== "resolved_sources" && (
                <div className="benefits-notice" role="status">
                  La información contractual para esta fecha requiere
                  confirmación. No podemos asegurar que todas las condiciones
                  estén vigentes.
                </div>
              )}
              {resolution.sources.conflicts.map((item, index) => (
                <div className="benefits-notice" role="alert" key={index}>
                  {reasonLabels[item.reason] ?? item.reason}
                </div>
              ))}
              {resolution.sources.uncertain.map((item) => (
                <div className="benefits-notice" key={item.id}>
                  {reasonLabels[item.reason] ?? item.reason}
                </div>
              ))}
              {(contracted.length > 0 || pending.length > 0) && (
                <div className="benefits-summary">
                  {contracted.length > 0 && (
                    <div>
                      <strong>{contracted.length}</strong>
                      <span>Beneficios contratados identificados</span>
                    </div>
                  )}
                  {pending.length > 0 && (
                    <div>
                      <strong>{pending.length}</strong>
                      <span>Beneficios pendientes de confirmar</span>
                    </div>
                  )}
                  {trackedCount > 0 && (
                    <div>
                      <strong>{trackedCount}</strong>
                      <span>Beneficios con seguimiento personal</span>
                    </div>
                  )}
                </div>
              )}
              {contracted.length === 0 ? (
                <div className="benefits-empty">
                  <p>
                    {resolution.benefits.length === 0
                      ? "Todavía no tenemos información sobre los beneficios de su seguro. Analice el documento de su póliza para conocer las coberturas y condiciones identificadas."
                      : "Todavía no tenemos beneficios contratados confirmados para esta fecha. El análisis de la póliza puede estar pendiente o no contener información suficiente."}
                  </p>
                  <Link to={`/asegurado/polizas/${policy.id}/analisis`}>
                    Analizar mi póliza
                  </Link>
                </div>
              ) : (
                <section aria-label="Beneficios contratados">
                  <h2>Beneficios documentados</h2>
                  <div className="benefits-grid">
                    {contracted.map(
                      ({ contracted: benefit, conditions, tracking }) =>
                        benefit && (
                          <article className="benefits-card" key={benefit.id}>
                            <span
                              className="benefits-card__icon"
                              aria-hidden="true"
                            >
                              ✦
                            </span>
                            <h3>{benefit.name}</h3>
                            {benefit.service && <p>{benefit.service}</p>}
                            {benefit.coveragePercent != null && (
                              <p className="benefits-card__value">
                                Cobertura documentada: {benefit.coveragePercent}{" "}
                                %
                              </p>
                            )}
                            {benefit.limitAmount != null && (
                              <p className="benefits-card__value">
                                Límite registrado:{" "}
                                {benefitLimit(benefit.limitAmount, benefit)}
                              </p>
                            )}
                            {tracking && (
                              <p>
                                {tracking.quantityUsed}{" "}
                                {benefit.unit ?? "unidades"} registradas por
                                usted
                              </p>
                            )}
                            {tracking && !benefit.frequency && <p>Consumo no confirmado: el contrato no establece un período de consumo.</p>}
                            <button
                              type="button"
                              onClick={() =>
                              setSelected({ ...benefit, conditions, citation: contracted.find((item) => item.contracted?.id === benefit.id)?.citation })
                              }
                            >
                              Ver condiciones <span aria-hidden="true">→</span>
                            </button>
                          </article>
                        ),
                    )}
                  </div>
                </section>
              )}
              {pending.length > 0 && (
                <section className="benefits-pending">
                  <h2>Información pendiente de confirmar</h2>
                  <p>
                    {pending.length} beneficio(s) requieren revisión
                    contractual. No se presentan como contratados.
                  </p>
                </section>
              )}
              {contracted.some((item) => item.guidance?.length) && <section className="benefits-guidance" aria-label="Orientación del análisis">
                <h2>Orientación relacionada con sus beneficios</h2>
                <p>Esta orientación procede del análisis guardado de la póliza; revise las citas antes de usarla. La aseguradora confirma cómo se aplica a su caso.</p>
                <button type="button" disabled={refreshBusy} onClick={() => void refreshGuidance()}>{refreshBusy ? "Actualizando…" : "Actualizar orientación"}</button>
                {refreshMessage && <p role="status">{refreshMessage}</p>}
                {contracted.flatMap((item) => (item.guidance ?? []).map((point, index) => <article key={`${item.contracted?.id}-${point.kind}-${index}`}><h3>{item.contracted?.name} · {point.kind === "coverage" ? "Cobertura" : "Restricción"}</h3><p>{point.statement}</p>{point.citations.map((citation, citationIndex) => <blockquote key={citationIndex}>{citation.quote}{citation.pageNumber ? ` · Página ${citation.pageNumber}` : " · Página no encontrada en el análisis"}</blockquote>)}</article>))}
              </section>}
            </>
          )}
        </>
      )}
      {selected && (
        <div
          className="benefits-overlay"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSelected(null);
          }}
        >
          <section
            className="benefits-detail"
            role="dialog"
            aria-modal="true"
            aria-label={`Condiciones de ${selected.name}`}
          >
            <button
              className="benefits-close"
              type="button"
              autoFocus
              onClick={() => setSelected(null)}
              aria-label="Cerrar detalle"
            >
              ×
            </button>
            <h2>{selected.name}</h2>
            <p>
              Beneficio documentado como contratado ·{" "}
              {policy?.insurerName ?? "Seguro seleccionado"}
            </p>
            {selected.service && <p>{selected.service}</p>}
            <div className="benefits-detail__grid">
              {selected.coveragePercent != null && (
                <div>
                  <span>Cobertura documentada</span>
                  <strong>{selected.coveragePercent} %</strong>
                </div>
              )}
              {selected.limitAmount != null && (
                <div>
                  <span>Límite registrado</span>
                  <strong>
                    {benefitLimit(selected.limitAmount, selected)}
                  </strong>
                </div>
              )}
              {selected.sublimitAmount != null && (
                <div>
                  <span>Sublímite</span>
                  <strong>
                    {benefitLimit(selected.sublimitAmount, selected)}
                  </strong>
                </div>
              )}
              {selected.deductibleAmount != null && (
                <div>
                  <span>Deducible</span>
                  <strong>
                    {money(selected.deductibleAmount, selected.currency)}
                  </strong>
                </div>
              )}
              {selected.copayAmount != null && (
                <div>
                  <span>Copago</span>
                  <strong>
                    {money(selected.copayAmount, selected.currency)}
                  </strong>
                </div>
              )}
              {selected.coinsurancePercent != null && (
                <div>
                  <span>Coaseguro</span>
                  <strong>{selected.coinsurancePercent} %</strong>
                </div>
              )}
            </div>
            {selected.frequency && (
              <p>Período registrado: {selected.frequency}</p>
            )}
            {(selected.effectiveFrom || selected.effectiveTo) && (
              <p>
                Vigencia del beneficio:{" "}
                {selected.effectiveFrom ?? "sin inicio registrado"} –{" "}
                {selected.effectiveTo ?? "sin fin registrado"}
              </p>
            )}
            {selected.conditions && selected.conditions.length > 0 && (
              <section>
                <h3>Requisitos y restricciones documentados</h3>
                <ul>
                  {selected.conditions.map((condition) => (
                    <li key={condition.id}>
                      <strong>{condition.title}</strong> · página{" "}
                      {condition.sourcePage}{condition.documentName ? ` · ${condition.documentName}` : " · Documento fuente no encontrado"}
                      <blockquote>{condition.sourceQuote}</blockquote>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {(!selected.conditions || selected.conditions.length === 0) && (
              <p>
                No hay requisitos o restricciones vinculados de forma
                verificable a este beneficio en los registros disponibles.
                Confirme las condiciones con su aseguradora.
              </p>
            )}
            <h3>Origen de la información</h3>
            <p>{selected.citation?.documentName ?? "Documento contractual"} · página {selected.citation?.page ?? selected.sourcePage}</p>
            <blockquote>{selected.citation?.quote ?? selected.sourceQuote}</blockquote>
            <p>Vigencia citada: {selected.citation?.effectiveFrom ?? "No encontrada en el documento"} – {selected.citation?.effectiveTo ?? "No encontrada en el documento"}</p>
            <BenefitUsageTracker
              policyId={selection.policyId}
              benefit={selected}
            />
            {selected.service && (
              <div>
                <Link
                  to={`/asegurado/proveedores?service=${encodeURIComponent(selected.service)}`}
                >
                  Buscar proveedor
                </Link>
                <p>
                  El directorio no confirma que un proveedor pertenezca a la red
                  de su seguro.
                </p>
              </div>
            )}
            {selected.service && <Link to={`/asegurado/copilot?policyId=${encodeURIComponent(selection.policyId)}&versionId=${encodeURIComponent(selection.versionId)}&benefitId=${encodeURIComponent(selected.id)}`}>Consultar a SeguroChat</Link>}
            <Link to={`/asegurado/polizas/${selection.policyId}`}>
              Consultar documento de la póliza
            </Link>
          </section>
        </div>
      )}
    </main>
  );
}
