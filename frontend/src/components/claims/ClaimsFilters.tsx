import { useId, useState } from "react";
import { Button, FormField } from "../design-system";
import Icon from "../private/Icon";
import { SelectField } from "./ClaimField";
import {
  CARE_TYPES,
  CARE_TYPE_LABELS,
  CLAIM_STATUS_LABELS,
} from "./claimLabels";
import type { ClaimStatus } from "../../services/claimsService";
import { periodRange } from "./claimDisplay";
import {
  NO_FILTERS,
  hasFilters,
  type ClaimFilterState,
  type ClaimPeriod,
} from "./claimRules";

// «Aprobado» y «Aprobado parcial» comparten texto: se ofrece una sola opción de cada nombre.
const STATUS_OPTIONS = (
  Object.keys(CLAIM_STATUS_LABELS) as ClaimStatus[]
).filter((key) => key !== "partially_approved");

export default function ClaimsFilters({
  filters,
  insurers,
  onChange,
}: {
  filters: ClaimFilterState;
  insurers: string[];
  onChange: (next: ClaimFilterState) => void;
}) {
  const periodId = useId();
  const searchId = useId();
  const moreId = useId();
  const [moreOpen, setMoreOpen] = useState(false);
  const set = (key: keyof ClaimFilterState) => (value: string) =>
    onChange({ ...filters, [key]: value });
  const extra = [filters.careType, filters.insurer].filter(Boolean).length;

  /** Los periodos fijos alimentan los mismos campos Desde/Hasta que el rango personalizado. */
  function changePeriod(period: ClaimPeriod) {
    if (period === "" || period === "custom")
      onChange({
        ...filters,
        period,
        ...(period === "" && { from: "", to: "" }),
      });
    else onChange({ ...filters, period, ...periodRange(period) });
  }

  return (
    <form
      className="claims-filters"
      role="search"
      aria-label="Buscar y filtrar reembolsos"
      onSubmit={(event) => event.preventDefault()}
    >
      <div className="claims-filters__row">
        <SelectField
          className="claims-filters__state"
          label="Estado"
          value={filters.state}
          onChange={(event) => set("state")(event.target.value)}
        >
          <option value="">Todos</option>
          <option value="group:pending">Pendientes</option>
          <option value="group:preparing">Pendientes de presentar</option>
          <option value="group:open">En trámite</option>
          <option value="group:approved_pending">
            Aprobados pendientes de pago
          </option>
          <option value="group:paid">Pagados</option>
          {STATUS_OPTIONS.map((key) => (
            <option key={key} value={key}>
              {CLAIM_STATUS_LABELS[key]}
            </option>
          ))}
        </SelectField>
        <div className="ds-field claims-filters__period">
          <label htmlFor={periodId}>Periodo</label>
          <div className="claims-iconfield">
            <Icon name="calendar" />
            <select
              id={periodId}
              className="ds-input claims-select"
              value={filters.period}
              onChange={(event) =>
                changePeriod(event.target.value as ClaimPeriod)
              }
            >
              <option value="">Todo el tiempo</option>
              <option value="3m">Últimos 3 meses</option>
              <option value="6m">Últimos 6 meses</option>
              <option value="12m">Últimos 12 meses</option>
              <option value="custom">Rango personalizado</option>
            </select>
          </div>
        </div>
        <div className="ds-field claims-filters__search">
          <label htmlFor={searchId}>Buscar</label>
          <div className="claims-iconfield">
            <Icon name="search" />
            <input
              id={searchId}
              className="ds-input"
              type="search"
              placeholder="Buscar por servicio o número de solicitud"
              value={filters.q}
              onChange={(event) => set("q")(event.target.value)}
            />
          </div>
        </div>
      </div>
      <div className="claims-filters__more-bar">
        <button
          type="button"
          className="claims-filters__toggle"
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen((open) => !open)}
        >
          <Icon name="filter" />
          Más filtros
          {extra > 0 && (
            <span className="claims-filters__count">({extra})</span>
          )}
          <Icon name={moreOpen ? "chevronUp" : "chevronDown"} />
        </button>
        {hasFilters(filters) && (
          <Button
            type="button"
            variant="ghost"
            className="claims-filters__clear"
            onClick={() => onChange(NO_FILTERS)}
          >
            Limpiar filtros
          </Button>
        )}
      </div>
      <div id={moreId} className="claims-filters__grid" hidden={!moreOpen}>
        <SelectField
          label="Tipo de atención"
          value={filters.careType}
          onChange={(event) => set("careType")(event.target.value)}
        >
          <option value="">Todos</option>
          {CARE_TYPES.map((key) => (
            <option key={key} value={key}>
              {CARE_TYPE_LABELS[key]}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Aseguradora"
          value={filters.insurer}
          onChange={(event) => set("insurer")(event.target.value)}
        >
          <option value="">Todas</option>
          {insurers.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </SelectField>
      </div>
      {filters.period === "custom" && (
        <div className="claims-filters__grid">
          <FormField
            label="Desde"
            type="date"
            max={filters.to || undefined}
            value={filters.from}
            onChange={(event) => set("from")(event.target.value)}
          />
          <FormField
            label="Hasta"
            type="date"
            min={filters.from || undefined}
            value={filters.to}
            onChange={(event) => set("to")(event.target.value)}
          />
        </div>
      )}
    </form>
  );
}
