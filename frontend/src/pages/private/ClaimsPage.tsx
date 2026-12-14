import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Alert, Button, Card } from "../../components/design-system";
import ClaimDetail from "../../components/claims/ClaimDetail";
import ClaimsErrorBoundary from "../../components/claims/ClaimsErrorBoundary";
import ClaimsFilters from "../../components/claims/ClaimsFilters";
import {
  EMPTY_SUMMARY,
  NO_FILTERS,
  hasFilters,
  type ClaimFilterState,
} from "../../components/claims/claimRules";
import ClaimsList from "../../components/claims/ClaimsList";
import ClaimsSummaryCards from "../../components/claims/ClaimsSummaryCards";
import { filterFromParam } from "../../components/claims/claimGroups";
import NewClaimDialog, {
  type NewClaimPrefill,
} from "../../components/claims/NewClaimDialog";
import { matchCareType } from "../../components/claims/claimLabels";
import LoadState from "../../components/intelligence/LoadState";
import { useResource } from "../../hooks/useResource";
import * as claims from "../../services/claimsService";
import "../../components/claims/claims-center.css";

const PREFILL_KEYS = ["policyId", "title", "eventDate", "description"];
const DESKTOP = "(min-width: 60rem)";

const listOwnPolicies = (token: string) => claims.listOwnPolicies(token);
const loadSummary = (token: string) => claims.getClaimsSummary(token);

/** Datos que trae el preanálisis: solo rellenan el formulario, nunca guardan nada. */
function readPrefill(params: URLSearchParams): NewClaimPrefill | null {
  if (!PREFILL_KEYS.some((key) => params.has(key))) return null;
  const date = params.get("eventDate") ?? "";
  const careType = matchCareType(params.get("title"));
  return {
    ...(params.get("policyId") && { policyId: params.get("policyId") ?? "" }),
    ...(careType && { careType }),
    ...(/^\d{4}-\d{2}-\d{2}$/.test(date) && { eventDate: date }),
    ...(params.get("description") && {
      description: (params.get("description") ?? "").slice(0, 2000),
    }),
  };
}

function useDebounced(value: string, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export default function ClaimsPage() {
  return (
    <ClaimsErrorBoundary>
      <ClaimsPageContent />
    </ClaimsErrorBoundary>
  );
}

function ClaimsPageContent() {
  const [params, setParams] = useSearchParams();
  const selectedId = params.get("reembolso");
  // El inicio puede pedir un grupo de estados con «?estado=».
  const [filters, setFilterState] = useState<ClaimFilterState>(() => ({
    ...NO_FILTERS,
    state: filterFromParam(params.get("estado")),
  }));
  const [prefill] = useState(() => readPrefill(params));
  const [creating, setCreating] = useState(prefill !== null);
  const [notice, setNotice] = useState<string | null>(null);
  const debouncedQ = useDebounced(filters.q.trim());

  // Los datos de prellenado se consumen una sola vez y salen de la dirección.
  useEffect(() => {
    if (!PREFILL_KEYS.some((key) => params.has(key))) return;
    const next = new URLSearchParams(params);
    PREFILL_KEYS.forEach((key) => next.delete(key));
    setParams(next, { replace: true });
  }, [params, setParams]);

  const select = useCallback(
    (id: string | null) => {
      const next = new URLSearchParams(params);
      if (id) next.set("reembolso", id);
      else next.delete("reembolso");
      setParams(next, { replace: true });
    },
    [params, setParams],
  );

  /** Al cambiar el estado a mano, la dirección deja de imponer el filtro. */
  function setFilters(next: ClaimFilterState) {
    setFilterState(next);
    if (params.has("estado") && next.state !== filters.state) {
      const rest = new URLSearchParams(params);
      rest.delete("estado");
      setParams(rest, { replace: true });
    }
  }

  const policiesResource = useResource(
    listOwnPolicies,
    "No pudimos cargar sus pólizas.",
  );
  const summaryResource = useResource(
    loadSummary,
    "No pudimos cargar los indicadores. Si el servidor se acaba de actualizar, puede que falte reiniciarlo.",
  );
  const policies = policiesResource.data?.policies;
  // El servidor filtra por el identificador de la aseguradora; el selector muestra su nombre.
  const insurerId =
    (policies ?? []).find((p) => p.insurerName === filters.insurer)
      ?.insurerOrganizationId ?? undefined;
  const insurers = useMemo(
    () =>
      [
        ...new Set((policies ?? []).map((p) => p.insurerName).filter(Boolean)),
      ].sort() as string[],
    [policies],
  );

  const loadList = useCallback(
    (token: string) =>
      claims.listClaims(token, {
        ...(debouncedQ && { q: debouncedQ }),
        ...(filters.state.startsWith("group:")
          ? { group: filters.state.slice(6) as claims.ClaimGroupName }
          : filters.state && { status: filters.state as claims.ClaimStatus }),
        ...(insurerId && { insurerId }),
        ...(filters.careType && {
          careType: filters.careType as claims.CareType,
        }),
        ...(filters.from && { from: filters.from }),
        ...(filters.to && { to: filters.to }),
      }),
    [
      debouncedQ,
      filters.state,
      filters.careType,
      filters.from,
      filters.to,
      insurerId,
    ],
  );
  const listResource = useResource(
    loadList,
    "No pudimos cargar sus reembolsos. Si el servidor se acaba de actualizar, puede que falte reiniciarlo.",
  );
  const items = listResource.data?.claims;

  const loadDetail = useCallback(
    (token: string) =>
      selectedId ? claims.getClaim(token, selectedId) : Promise.reject(),
    [selectedId],
  );
  const detailResource = useResource(
    selectedId ? loadDetail : null,
    "No pudimos abrir este reembolso. Puede que ya no exista.",
  );
  const detail = detailResource.data?.claim ?? null;

  // En pantallas anchas se abre el primer reembolso, como en la captura de referencia.
  useEffect(() => {
    if (selectedId || !items?.length) return;
    if (
      typeof window.matchMedia === "function" &&
      window.matchMedia(DESKTOP).matches
    )
      select(items[0]?.id ?? null);
  }, [selectedId, items, select]);

  async function refreshAll() {
    await Promise.all([
      listResource.reload(),
      summaryResource.reload(),
      detailResource.reload(),
    ]);
  }
  function onChanged(updated: claims.ClaimTracking) {
    // Si la persona ya abrió otro reembolso, esta respuesta no debe pisar su detalle.
    if (updated.id === selectedId) detailResource.setData({ claim: updated });
    void refreshAll();
  }
  async function onCreated(claim: claims.ClaimTracking) {
    setCreating(false);
    setNotice("Reembolso registrado.");
    select(claim.id);
    await Promise.all([listResource.reload(), summaryResource.reload()]);
  }

  const summary = summaryResource.data?.summary ?? EMPTY_SUMMARY;
  const filtered = hasFilters(filters);
  const policy = policies?.find((p) => p.id === detail?.policyId);

  return (
    <div className="claims-page">
      <header className="claims-head">
        <div>
          <h1>Mis reembolsos</h1>
          <p className="claims-lead">
            Organice sus solicitudes, consulte sus pagos y lleve el control del
            dinero recuperado de su seguro.
          </p>
        </div>
        <Button type="button" onClick={() => setCreating(true)}>
          + Nuevo reembolso
        </Button>
      </header>
      <p className="claims-note">
        SegurIA no tramita ni aprueba reembolsos: usted registra aquí lo que su
        aseguradora le comunica.
      </p>
      {notice && (
        <Alert tone="success">
          {notice}{" "}
          <button
            type="button"
            className="claims-link-button"
            onClick={() => setNotice(null)}
          >
            Cerrar aviso
          </button>
        </Alert>
      )}
      {summaryResource.error && !summaryResource.data ? (
        <LoadState
          error={summaryResource.error}
          label="Cargando indicadores"
          onRetry={() => void summaryResource.reload()}
        />
      ) : (
        <ClaimsSummaryCards summary={summary} />
      )}
      <Card className="claims-toolbar">
        <ClaimsFilters
          filters={filters}
          insurers={insurers}
          onChange={setFilters}
        />
      </Card>
      <div className="claims-layout" data-view={selectedId ? "detail" : "list"}>
        <section className="claims-listing" aria-label="Reembolsos">
          {!items ? (
            <LoadState
              error={listResource.error}
              label="Cargando reembolsos"
              onRetry={() => void listResource.reload()}
            />
          ) : items.length === 0 ? (
            <div className="claims-empty">
              {filtered ? (
                <>
                  <p>No hay reembolsos con esos filtros.</p>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setFilters(NO_FILTERS)}
                  >
                    Limpiar filtros
                  </Button>
                </>
              ) : (
                <p>
                  Aún no tiene reembolsos registrados. Pulse «+ Nuevo reembolso»
                  para anotar el primero.
                </p>
              )}
            </div>
          ) : (
            <ClaimsList
              items={items}
              selectedId={selectedId}
              onSelect={select}
            />
          )}
        </section>
        <section
          className="claims-detail-pane"
          aria-label="Detalle del reembolso"
        >
          {!selectedId ? (
            <p className="claims-empty">
              Seleccione un reembolso para ver su detalle.
            </p>
          ) : detail ? (
            <ClaimDetail
              key={detail.id}
              claim={detail}
              policy={policy}
              onChanged={onChanged}
              onNotice={setNotice}
              onBack={() => select(null)}
            />
          ) : (
            <div className="claims-empty">
              <LoadState
                error={detailResource.error}
                label="Cargando el reembolso"
                onRetry={() => void detailResource.reload()}
              />
              {detailResource.error && (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => select(null)}
                >
                  Volver a la lista
                </Button>
              )}
            </div>
          )}
        </section>
      </div>
      {creating && (
        <NewClaimDialog
          policies={policies ?? null}
          policiesError={policiesResource.error}
          prefill={prefill ?? undefined}
          onRetryPolicies={() => void policiesResource.reload()}
          onClose={() => setCreating(false)}
          onCreated={(claim) => void onCreated(claim)}
        />
      )}
    </div>
  );
}
