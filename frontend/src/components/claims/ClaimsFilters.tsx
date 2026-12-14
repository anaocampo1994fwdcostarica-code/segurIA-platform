import { Button, FormField } from "../design-system";
import { SelectField } from "./ClaimField";
import {
  CARE_TYPES,
  CARE_TYPE_LABELS,
  CLAIM_STATUS_LABELS,
} from "./claimLabels";
import type { ClaimStatus } from "../../services/claimsService";
import { NO_FILTERS, hasFilters, type ClaimFilterState } from "./claimRules";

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
  const set = (key: keyof ClaimFilterState) => (value: string) =>
    onChange({ ...filters, [key]: value });
  return (
    <form
      className="claims-filters"
      role="search"
      aria-label="Buscar y filtrar reembolsos"
      onSubmit={(event) => event.preventDefault()}
    >
      <FormField
        className="claims-filters__search"
        label="Buscar"
        type="search"
        placeholder="Buscar por número de seguimiento, tipo de atención o proveedor"
        value={filters.q}
        onChange={(event) => set("q")(event.target.value)}
      />
      <div className="claims-filters__grid">
        <SelectField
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
    </form>
  );
}
