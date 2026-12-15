// CostAdvisor en el catálogo M05: el mismo formulario, datos y cálculo de «Estimar costos».
// Es determinista y no usa IA, por lo que no depende del consentimiento.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import * as costs from "../../services/costService";
import CostExplanation from "./CostExplanation";
import CostWorkspace from "./CostWorkspace";
import "../../pages/private/cost-estimate.css";

export default function CostAdvisorPanel({
  policyId,
  versionId,
  onCalculated,
}: {
  policyId: string;
  versionId: string;
  onCalculated?: () => void;
}) {
  const { authorized } = useAuth();
  const key = `${policyId}-${versionId}`;
  // La respuesta se guarda con su póliza y versión: nunca se muestra la de otra selección.
  const [loaded, setLoaded] = useState<{
    key: string;
    setup: costs.CostSetup | null;
  } | null>(null);

  useEffect(() => {
    if (!policyId || !versionId) return;
    let cancelled = false;
    void authorized((token) =>
      costs.getCostSetup(token, policyId, versionId),
    ).then(
      (setup) => {
        if (!cancelled) setLoaded({ key, setup });
      },
      (cause) => {
        if (!cancelled && !(cause instanceof StaleSessionError))
          setLoaded({ key, setup: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [authorized, policyId, versionId, key]);

  const content = () => {
    if (!policyId || !versionId) return <p>Seleccione una póliza propia.</p>;
    if (loaded?.key !== key) return <p role="status">Leyendo su póliza…</p>;
    if (!loaded.setup)
      return (
        <p role="alert">
          No pudimos leer esta póliza. Intente de nuevo o{" "}
          <Link to={`/asegurado/polizas/${policyId}`}>revise el documento</Link>
          .
        </p>
      );
    return (
      <CostWorkspace
        key={key}
        setup={loaded.setup}
        onCalculated={onCalculated}
        renderExplanation={(calculationId) => (
          <CostExplanation
            key={calculationId}
            policyId={policyId}
            calculationId={calculationId}
            onExplained={onCalculated}
          />
        )}
      />
    );
  };
  return (
    <>
      <p>
        Usa los mismos datos y el mismo cálculo que Estimar costos. La IA solo
        explica el resultado si usted lo pide.
      </p>
      {content()}
    </>
  );
}
