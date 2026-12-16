import { useEffect, useRef, useState } from "react";
import { Button, ScreenHeader } from "../../components/design-system";
import Icon from "../../components/private/Icon";
import LoadState from "../../components/intelligence/LoadState";
import { useResource } from "../../hooks/useResource";
import * as insurance from "../../services/insuranceService";
import * as assistance from "../../services/assistanceService";
import territories from "../../data/costaRicaTerritories.json";
import { formatMoney } from "../../utils/format";
import "../../styles/provider-network.css";

const text = (value?: string | null) => value?.trim() ?? "";
const validPhone = (value: string) => {
  const normalized = value.replace(/[^+\d]/g, "");
  return /^\+?\d{8,15}$/.test(normalized) ? `tel:${normalized}` : null;
};
const unique = (values: string[]) => [...new Set(values)];
const providerType = (provider: assistance.AssistanceProvider) =>
  `${provider.category} ${provider.specialty ?? ""}`.toLocaleLowerCase("es-CR");
const iconFor = (provider: assistance.AssistanceProvider) => {
  const category = providerType(provider);
  if (/laboratorio/.test(category)) return "document";
  if (/hospital|clínica|centro médico/.test(category)) return "building";
  if (/psicolog/.test(category)) return "care-psychology";
  if (/fisioterap|terapia/.test(category)) return "care-physiotherapy";
  return "health";
};
const locationName = (
  code: string | null | undefined,
  field: "provinceCode" | "cantonCode" | "districtCode",
) => {
  const row = territories.find((item) => item[field] === code);
  return field === "provinceCode"
    ? row?.province
    : field === "cantonCode"
      ? row?.canton
      : row?.district;
};
// A nivel de módulo: useResource vuelve a consultar cada vez que cambia su función, y una función creada
// dentro del componente cambia en cada render (bucle infinito de consultas).
const loadMedicalProviders = (token: string) =>
  assistance.getProviders(token, { policyType: "medical" });

export default function InsuredProviderPage() {
  const policyResource = useResource(
    insurance.listPolicies,
    "No pudimos cargar sus pólizas.",
  );
  const providerResource = useResource(
    loadMedicalProviders,
    "No pudimos cargar los proveedores.",
  );
  const policies = (policyResource.data?.policies ?? []).filter(
    (item) => item.policyType === "medical",
  );
  const [policyId, setPolicyId] = useState("");
  const policy = policies.find((item) => item.id === policyId) ?? policies[0];
  const insurerId = policy?.insurerOrganizationId ?? undefined;
  const allProviders = providerResource.data?.providers ?? [];
  const linkedProviders = insurerId
    ? allProviders.filter(
        (provider) =>
          provider.organizationId === insurerId &&
          (!provider.policyType || provider.policyType === "medical"),
      )
    : [];
  const specialties = unique(
    linkedProviders
      .flatMap((p) => [p.specialty, ...p.services])
      .filter((v): v is string => Boolean(text(v))),
  ).sort((a, b) => a.localeCompare(b, "es"));
  const provinces = unique(territories.map((item) => item.provinceCode));
  const [draft, setDraft] = useState({
    q: "",
    province: "",
    canton: "",
    district: "",
    specialty: "",
  });
  const [filters, setFilters] = useState(draft);
  const [sort, setSort] = useState("asc");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const detailsRef = useRef<HTMLElement>(null);
  const selected = linkedProviders.find((p) => p.id === selectedId) ?? null;
  const selectedAddress = text(selected?.details?.address);
  const cantons = unique(
    territories
      .filter((t) => t.provinceCode === draft.province)
      .map((t) => t.cantonCode),
  );
  const districts = territories.filter((t) => t.cantonCode === draft.canton);
  const results = (() => {
    const query = filters.q.trim().toLocaleLowerCase("es-CR");
    return linkedProviders
      .filter((provider) => {
        const haystack =
          `${provider.name} ${provider.category} ${provider.specialty ?? ""} ${provider.services.join(" ")} ${provider.details?.address ?? ""}`.toLocaleLowerCase(
            "es-CR",
          );
        return (
          (!query || haystack.includes(query)) &&
          (!filters.province ||
            provider.details?.provinceCode === filters.province) &&
          (!filters.canton ||
            provider.details?.cantonCode === filters.canton) &&
          (!filters.district ||
            provider.details?.districtCode === filters.district) &&
          (!filters.specialty ||
            provider.specialty === filters.specialty ||
            provider.services.includes(filters.specialty))
        );
      })
      .sort(
        (a, b) =>
          a.name.localeCompare(b.name, "es", { sensitivity: "base" }) *
          (sort === "asc" ? 1 : -1),
      );
  })();
  const pageSize = 5;
  const pageCount = Math.max(1, Math.ceil(results.length / pageSize));
  const visibleResults = results.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    if (selected) {
      detailsRef.current?.focus();
      closeRef.current?.focus();
    }
  }, [selected]);

  function closeDetails() {
    setSelectedId(null);
    requestAnimationFrame(() => selectedRef.current?.focus());
  }
  function clear() {
    const empty = {
      q: "",
      province: "",
      canton: "",
      district: "",
      specialty: "",
    };
    setDraft(empty);
    setFilters(empty);
    setPage(1);
  }

  return (
    <main className="provider-directory">
      <ScreenHeader
        title="Red de atención"
        description="Encuentre los proveedores de salud que pertenecen a su red según su póliza."
        icon={<Icon name="providers" />}
      />
      {!insurerId && (
        <p className="provider-directory__notice" role="note">
          Su póliza aún no tiene una aseguradora confirmada; estos proveedores
          son del directorio general y no necesariamente pertenecen a su red.
        </p>
      )}
      <form
        className="provider-directory__filters"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters(draft);
          setPage(1);
        }}
        aria-label="Filtros de proveedores"
      >
        {policies.length > 1 && (
          <label>
            Póliza
            <select
              aria-label="Póliza"
              value={policy?.id ?? ""}
              onChange={(e) => {
                setPolicyId(e.target.value);
                setSelectedId(null);
                setPage(1);
              }}
            >
              {policies.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.policyNumberMasked} ·{" "}
                  {p.insurerName ?? "Sin aseguradora confirmada"}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="provider-directory__search">
          <span>Buscar por nombre</span>
          <span className="provider-directory__input-icon">
            <Icon name="search" />
            <input
              placeholder="Médico, clínica, hospital o centro médico"
              value={draft.q}
              onChange={(e) => setDraft((v) => ({ ...v, q: e.target.value }))}
            />
          </span>
        </label>
        <label>
          Provincia
          <select
            value={draft.province}
            onChange={(e) =>
              setDraft((v) => ({
                ...v,
                province: e.target.value,
                canton: "",
                district: "",
              }))
            }
          >
            <option value="">Todas</option>
            {provinces.map((code) => (
              <option key={code} value={code}>
                {locationName(code, "provinceCode")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Cantón
          <select
            disabled={!draft.province}
            value={draft.canton}
            onChange={(e) =>
              setDraft((v) => ({ ...v, canton: e.target.value, district: "" }))
            }
          >
            <option value="">Todos</option>
            {cantons.map((code) => (
              <option key={code} value={code}>
                {locationName(code, "cantonCode")}
              </option>
            ))}
          </select>
        </label>
        <label>
          Distrito
          <select
            disabled={!draft.canton}
            value={draft.district}
            onChange={(e) =>
              setDraft((v) => ({ ...v, district: e.target.value }))
            }
          >
            <option value="">Todos</option>
            {districts.map((item) => (
              <option key={item.districtCode} value={item.districtCode}>
                {item.district}
              </option>
            ))}
          </select>
        </label>
        <label>
          Especialidad
          <select
            value={draft.specialty}
            onChange={(e) =>
              setDraft((v) => ({ ...v, specialty: e.target.value }))
            }
          >
            <option value="">Todas</option>
            {specialties.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <div className="provider-directory__buttons">
          <Button type="button" variant="secondary" onClick={clear}>
            Limpiar filtros
          </Button>
          <Button type="submit">
            <Icon name="search" /> Buscar
          </Button>
        </div>
      </form>
      {insurerId && providerResource.data && (
        <div className="provider-directory__results-head">
          <h2>Resultados ({results.length} proveedores)</h2>
          <label>
            Ordenar por
            <select
              aria-label="Ordenar por"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value);
                setPage(1);
              }}
            >
              <option value="asc">Nombre A–Z</option>
              <option value="desc">Nombre Z–A</option>
            </select>
          </label>
        </div>
      )}
      {!insurerId && policyResource.data ? (
        <p className="provider-directory__empty">
          El directorio estará disponible cuando se confirme la aseguradora de
          su póliza.
        </p>
      ) : policyResource.error || !policyResource.data ? (
        <LoadState
          error={policyResource.error}
          label="Cargando pólizas"
          onRetry={() => void policyResource.reload()}
        />
      ) : providerResource.error || !providerResource.data ? (
        <LoadState
          error={providerResource.error}
          label="Cargando proveedores"
          onRetry={() => void providerResource.reload()}
        />
      ) : results.length === 0 ? (
        <p className="provider-directory__empty">
          No encontramos proveedores con estos filtros. Pruebe con otra
          provincia o especialidad.
        </p>
      ) : (
        <div
          className={`provider-directory__layout${selected ? " has-selection" : ""}`}
        >
          <div className="provider-directory__table-wrap">
            <table className="provider-directory__table">
              <caption>Proveedores de salud y servicios disponibles</caption>
              <thead>
                <tr>
                  <th scope="col">Proveedor</th>
                  <th scope="col">Especialidad / Servicios</th>
                  <th scope="col">Ubicación</th>
                  <th scope="col">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {visibleResults.map((provider) => {
                  const p = locationName(
                    provider.details?.provinceCode,
                    "provinceCode",
                  );
                  const c = locationName(
                    provider.details?.cantonCode,
                    "cantonCode",
                  );
                  return (
                    <tr
                      key={provider.id}
                      tabIndex={0}
                      className={provider.id === selectedId ? "selected" : ""}
                      onClick={(event) => {
                        selectedRef.current =
                          event.currentTarget.querySelector<HTMLButtonElement>(
                            ".provider-directory__view",
                          );
                        setSelectedId(provider.id);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          selectedRef.current =
                            event.currentTarget.querySelector<HTMLButtonElement>(
                              ".provider-directory__view",
                            );
                          setSelectedId(provider.id);
                        }
                      }}
                    >
                      <th scope="row">
                        <span className="provider-directory__name">
                          <Icon name={iconFor(provider) as "health"} />
                          <span>
                            {provider.name}
                            <small className="provider-directory__badge">
                              En red
                            </small>
                          </span>
                        </span>
                      </th>
                      <td>
                        {[provider.specialty, ...provider.services]
                          .filter(Boolean)
                          .join(", ")}
                      </td>
                      <td>
                        {p || c ? (
                          <>
                            <Icon name="providers" />{" "}
                            {[p, c].filter(Boolean).join(", ")}
                          </>
                        ) : (
                          text(provider.location)
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="provider-directory__view"
                          onClick={(event) => {
                            selectedRef.current = event.currentTarget;
                            setSelectedId(provider.id);
                          }}
                        >
                          Ver detalle <Icon name="chevronRight" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {selected && (
            <aside
              ref={detailsRef}
              tabIndex={-1}
              className="provider-directory__detail"
              aria-labelledby="provider-detail-title"
            >
              <button
                ref={closeRef}
                className="provider-directory__close"
                type="button"
                aria-label="Cerrar detalle"
                onClick={closeDetails}
              >
                ×
              </button>
              <div className="provider-directory__detail-title">
                <Icon name={iconFor(selected) as "health"} />
                <div>
                  <h2 id="provider-detail-title">{selected.name}</h2>
                  <span className="provider-directory__badge">En red</span>
                </div>
              </div>
              <dl>
                <div>
                  <dt>Especialidades / Servicios</dt>
                  <dd>
                    {[selected.specialty, ...selected.services]
                      .filter(Boolean)
                      .join(", ")}
                  </dd>
                </div>
                {selectedAddress && (
                  <div>
                    <dt>Dirección</dt>
                    <dd>{selectedAddress}</dd>
                  </div>
                )}
                {selected.contacts
                  .filter((c) => c.isActive && validPhone(text(c.phone)))
                  .map((c) => (
                    <div key={c.id}>
                      <dt>Teléfono</dt>
                      <dd>
                        <a href={validPhone(text(c.phone))!}>{c.phone}</a>
                      </dd>
                    </div>
                  ))}
                {text(selected.details?.hours) && (
                  <div>
                    <dt>Horario de atención</dt>
                    <dd>{selected.details?.hours}</dd>
                  </div>
                )}
                {selected.details?.paymentMode &&
                  selected.details.paymentMode !== "unknown" && (
                    <div>
                      <dt>Modalidad de pago</dt>
                      <dd>
                        {selected.details.paymentMode === "direct"
                          ? "Pago directo"
                          : selected.details.paymentMode === "reimbursement"
                            ? "Reembolso"
                            : "Pago directo o reembolso"}
                      </dd>
                    </div>
                  )}
                {selected.details?.recognizedRate &&
                  selected.details.recognizedRate.effectiveUntil >=
                    new Date().toISOString().slice(0, 10) && (
                    <div>
                      <dt>Tarifa reconocida</dt>
                      <dd>
                        {formatMoney(
                          String(selected.details.recognizedRate.amount),
                          selected.details.recognizedRate.currency,
                        )}
                      </dd>
                    </div>
                  )}
              </dl>
              {selectedAddress && (
                <a
                  className="provider-directory__map"
                  href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(selectedAddress)}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Ver en el mapa
                </a>
              )}
            </aside>
          )}
        </div>
      )}
      {providerResource.data && insurerId && results.length > 0 && (
        <nav
          className="provider-directory__pagination"
          aria-label="Paginación de proveedores"
        >
          <span>
            Mostrando {(page - 1) * pageSize + 1} –{" "}
            {Math.min(page * pageSize, results.length)} de {results.length}{" "}
            proveedores
          </span>
          {pageCount > 1 && (
            <span className="provider-directory__page-controls">
              <Button
                type="button"
                variant="secondary"
                disabled={page === 1}
                aria-label="Página anterior"
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Anterior
              </Button>
              <span aria-current="page">
                Página {page} de {pageCount}
              </span>
              <Button
                type="button"
                variant="secondary"
                aria-label="Página siguiente"
                disabled={page === pageCount}
                onClick={() =>
                  setPage((value) => Math.min(pageCount, value + 1))
                }
              >
                Siguiente
              </Button>
            </span>
          )}
        </nav>
      )}
      <p className="provider-directory__note">
        Los proveedores de demostración son ficticios y no representan convenios
        reales.
      </p>
    </main>
  );
}
