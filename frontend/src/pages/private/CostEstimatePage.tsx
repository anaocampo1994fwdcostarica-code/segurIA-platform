// Estimar costos: los parámetros salen del PDF de la póliza (solo lectura, con página) y el cálculo
// lo hace el servidor de forma determinista, sin IA. Solo la explicación opcional del resultado
// puede usar un modelo, y únicamente cuando la persona la pide.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import CostExplanation from "../../components/cost/CostExplanation";
import CostWorkspace from "../../components/cost/CostWorkspace";
import { ScreenHeader } from "../../components/design-system";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useResource } from "../../hooks/useResource";
import * as costs from "../../services/costService";
import * as insurance from "../../services/insuranceService";
import "./cost-estimate.css";

const NOT_IN_DOCUMENT = "No consta en el documento";

export default function CostEstimatePage() {
  const { authorized } = useAuth();
  const [params] = useSearchParams();
  const list = useResource(
    insurance.listPolicies,
    "No pudimos cargar sus pólizas.",
  );
  const policies = useMemo(
    () => list.data?.policies.filter((item) => item.currentVersion) ?? null,
    [list.data],
  );
  const [chosen, setChosen] = useState(params.get("policyId") ?? "");
  const [setups, setSetups] = useState<Record<string, costs.CostSetup | null>>(
    {},
  );
  const [loaded, setLoaded] = useState(false);

  // Cada póliza se lee una vez para no elegir en silencio una incompleta habiendo otra lista.
  useEffect(() => {
    if (!policies) return;
    let cancelled = false;
    void Promise.all(
      policies.map((policy) =>
        authorized((token) =>
          costs.getCostSetup(token, policy.id, policy.currentVersion!.id),
        )
          .then((setup) => [policy.id, setup] as const)
          .catch((cause) => {
            if (cause instanceof StaleSessionError) throw cause;
            return [policy.id, null] as const;
          }),
      ),
    )
      .then((entries) => {
        if (cancelled) return;
        setSetups(Object.fromEntries(entries));
        setLoaded(true);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [policies, authorized]);

  const ranked = useMemo(() => {
    if (!policies) return [];
    const score = (id: string) => {
      const setup = setups[id];
      return !setup
        ? 0
        : setup.services.length === 0
          ? 1
          : setup.analysis.confirmed
            ? 3
            : 2;
    };
    return [...policies].sort((a, b) => score(b.id) - score(a.id));
  }, [policies, setups]);
  const policy =
    policies?.find((item) => item.id === chosen) ?? ranked[0] ?? null;
  const setup = policy ? setups[policy.id] : null;
  const data = setup?.documentData;
  const number = data?.policyNumber?.value ?? null;

  return (
    <main className="insurance-page phase-page cost-page">
      <ScreenHeader
        title="Estimar costos"
        description="Descubra cuánto podría cubrir su seguro antes de recibir atención médica."
        icon="₡"
      />
      {setup?.demo && <p className="cost-fine">Ejemplo con datos ficticios</p>}
      {list.error && <p role="alert">{list.error}</p>}
      {!policies && !list.error && <p role="status">Cargando sus seguros…</p>}
      {policies?.length === 0 && (
        <div className="cost-card cost-missing">
          <p>Aún no hay pólizas con documento para estimar costos.</p>
          <Link to="/asegurado/polizas">Analizar mi póliza</Link>
        </div>
      )}
      {policy && !loaded && <p role="status">Leyendo sus pólizas…</p>}
      {policy && loaded && (
        <>
          <section className="cost-policy" aria-label="Seguro seleccionado">
            <span>
              MI SEGURO {policyTypeLabel(policy.policyType).toUpperCase()}
            </span>
            <h2>
              {data?.insurer?.value ?? policy.insurerName ?? NOT_IN_DOCUMENT}
            </h2>
            <p>
              Póliza{" "}
              {number ??
                (policy.policyNumberMasked !== "Sin confirmar"
                  ? policy.policyNumberMasked
                  : NOT_IN_DOCUMENT)}
            </p>
            {policies && policies.length > 1 && (
              <label className="cost-policy__picker">
                <span className="a11y-sr-only">Cambiar de seguro</span>
                <select
                  value={policy.id}
                  onChange={(event) => setChosen(event.target.value)}
                >
                  {ranked.map((item) => (
                    <option key={item.id} value={item.id}>
                      {setups[item.id]?.documentData?.insurer?.value ??
                        item.insurerName ??
                        item.currentVersion?.document.filename}
                      {" · "}
                      {setups[item.id]?.documentData?.policyNumber?.value ??
                        item.policyNumberMasked}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </section>
          {setup ? (
            <CostWorkspace
              key={`${setup.policyId}-${setup.versionId}`}
              setup={setup}
              initialServiceKey={params.get("serviceKey") ?? ""}
              // La explicación con IA es una acción explícita sobre un cálculo ya hecho (los montos son del cálculo).
              renderExplanation={(calculationId) => (
                <CostExplanation
                  key={calculationId}
                  policyId={setup.policyId}
                  calculationId={calculationId}
                />
              )}
            />
          ) : (
            <div className="cost-card cost-missing" role="alert">
              <p>
                No pudimos leer esta póliza. Intente de nuevo o revise el
                documento.
              </p>
              <Link to={`/asegurado/polizas/${policy.id}`}>Ver la póliza</Link>
            </div>
          )}
        </>
      )}
      <p className="cost-fine cost-consent">
        El cálculo no usa inteligencia artificial; solo la explicación, si usted
        la pide.{" "}
        <Link to="/asegurado/privacidad">
          Consultar o revocar mi consentimiento de IA
        </Link>
      </p>
    </main>
  );
}
