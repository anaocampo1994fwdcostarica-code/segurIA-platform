// Preanálisis de cobertura: ¿mi situación concreta podría estar cubierta y qué debo hacer y presentar?
// Aplica lo que el PDF de la póliza ya dice (lectura local, sin IA); no aprueba ni rechaza nada.
import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { policyTypeLabel } from "../../components/intelligence/labels";
import PreanalysisWorkspace from "../../components/preanalysis/PreanalysisWorkspace";
import { ScreenHeader } from "../../components/design-system";
import { useResource } from "../../hooks/useResource";
import * as insurance from "../../services/insuranceService";
import * as pre from "../../services/preanalysisService";
import "./preanalysis.css";

const NOT_IN_DOCUMENT = "No consta en el documento";

export default function PreAnalysisPage() {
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
  const [setups, setSetups] = useState<
    Record<string, pre.PreanalysisSetup | null>
  >({});
  const [loaded, setLoaded] = useState(false);

  // Cada póliza se lee una vez para no elegir en silencio una incompleta habiendo otra lista.
  useEffect(() => {
    if (!policies) return;
    let cancelled = false;
    void Promise.all(
      policies.map((policy) =>
        authorized((token) =>
          pre.getPreanalysisSetup(token, policy.id, policy.currentVersion!.id),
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

  return (
    <main className="insurance-page phase-page pre-page">
      <ScreenHeader
        title="Preanálisis de cobertura"
        description="Antes de recibir atención médica o solicitar un reembolso, conozca las condiciones, requisitos y pasos que debe seguir según su seguro."
        icon="⌕"
      />
      {setup?.demo && (
        <p className="pre-fine">
          Propuesta interactiva con información ficticia
        </p>
      )}
      {list.error && <p role="alert">{list.error}</p>}
      {!policies && !list.error && <p role="status">Cargando sus seguros…</p>}
      {policies?.length === 0 && (
        <div className="pre-card pre-notice">
          <p>Aún no hay pólizas con documento para consultar.</p>
          <Link to="/asegurado/polizas">Analizar mi póliza</Link>
        </div>
      )}
      {policy && !loaded && <p role="status">Leyendo sus pólizas…</p>}
      {policy && loaded && (
        <>
          <section className="pre-policy" aria-label="Seguro seleccionado">
            <span>
              MI SEGURO {policyTypeLabel(policy.policyType).toUpperCase()}
            </span>
            <h2>
              {data?.insurer?.value ?? policy.insurerName ?? NOT_IN_DOCUMENT}
            </h2>
            <p>
              Póliza{" "}
              {data?.policyNumber?.value ??
                (policy.policyNumberMasked !== "Sin confirmar"
                  ? policy.policyNumberMasked
                  : NOT_IN_DOCUMENT)}
            </p>
            {policies && policies.length > 1 && (
              <label className="pre-policy__picker">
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
          {setup && !setup.readable && (
            <div className="pre-card pre-notice" role="status">
              <h2>No pudimos leer el texto de su póliza</h2>
              <p>
                El documento no tiene texto que podamos leer (por ejemplo, está
                escaneado), así que no hay condiciones que consultar.
              </p>
              <Link
                to={`/asegurado/polizas/${policy.id}/analisis?versionId=${encodeURIComponent(setup.versionId)}`}
              >
                Revisar en Analizar mi póliza
              </Link>
            </div>
          )}
          {setup && setup.readable && (
            <PreanalysisWorkspace
              key={`${setup.policyId}-${setup.versionId}`}
              setup={setup}
              initialService={params.get("serviceKey") ?? ""}
            />
          )}
          {!setup && (
            <div className="pre-card pre-notice" role="alert">
              <p>
                No pudimos leer esta póliza. Intente de nuevo o revise el
                documento.
              </p>
              <Link to={`/asegurado/polizas/${policy.id}`}>Ver la póliza</Link>
            </div>
          )}
        </>
      )}
      <p className="pre-fine pre-disclaimer">
        Orientación basada en su documento. No aprueba ni garantiza cobertura;
        la decisión corresponde a la aseguradora.
      </p>
    </main>
  );
}
