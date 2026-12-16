import { useMemo, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  ScreenHeader,
} from "../../components/design-system";
import Icon from "../../components/private/Icon";
import LoadState from "../../components/intelligence/LoadState";
import { useResource } from "../../hooks/useResource";
import * as insurance from "../../services/insuranceService";
import * as assistance from "../../services/assistanceService";
import territories from "../../data/costaRicaTerritories.json";
import { formatDate } from "../../utils/format";
import "../../styles/provider-network.css";

const categories = [
  [
    "general",
    "Medicina general",
    "✚",
    /medicina general|consulta general|médico general/i,
  ],
  [
    "specialists",
    "Especialidades médicas",
    "♙",
    /especialista|especialidad|cardiolog|dermatolog|pediatr|ginecolog/i,
  ],
  ["psychology", "Psicología", "◉", /psicolog/i],
  ["psychiatry", "Psiquiatría", "◈", /psiquiatr/i],
  [
    "therapy",
    "Terapia física y rehabilitación",
    "◇",
    /terapia física|fisioterap|rehabilitac/i,
  ],
  ["laboratory", "Laboratorios clínicos", "♧", /laboratorio|análisis clínic/i],
  [
    "imaging",
    "Diagnóstico por imágenes",
    "▣",
    /imagen|radiolog|ultrason|resonancia|tomograf/i,
  ],
  ["hospital", "Hospitales y clínicas", "▤", /hospital|clínica/i],
  ["dentistry", "Odontología", "◌", /odontolog|dental/i],
  ["pharmacy", "Farmacias", "✳", /farmacia|farmacéutic/i],
] as const;

const modeLabel = {
  direct: "Pago directo",
  reimbursement: "Pago por reembolso",
  both: "Pago directo y por reembolso",
  unknown: "Por confirmar",
};
const text = (value?: string | null) => value?.trim() || "Por confirmar";
const unique = (values: string[]) => [
  ...new Map(values.map((value) => [value, value])).values(),
];
const locationName = (
  code?: string | null,
  field?: "provinceCode" | "cantonCode" | "districtCode",
) =>
  territories.find((item) => item[field ?? "districtCode"] === code)?.[
    field === "provinceCode"
      ? "province"
      : field === "cantonCode"
        ? "canton"
        : "district"
  ];
const telHref = (phone: string) => {
  const normalized = phone.replace(/[^+\d]/g, "");
  return /^\+?\d{8,15}$/.test(normalized) ? `tel:${normalized}` : null;
};
const mailHref = (email: string) =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? `mailto:${email}` : null;
const loadMedicalProviders = (token: string) =>
  assistance.getProviders(token, { policyType: "medical" });

export default function InsuredProviderPage() {
  const [params] = useSearchParams();
  const policiesResource = useResource(
    insurance.listPolicies,
    "No pudimos cargar sus pólizas.",
  );
  const providersResource = useResource(
    loadMedicalProviders,
    "No pudimos cargar los proveedores.",
  );
  const policies = useMemo(
    () =>
      (policiesResource.data?.policies ?? []).filter(
        (policy) => policy.policyType === "medical",
      ),
    [policiesResource.data],
  );
  const [chosenPolicy, setChosenPolicy] = useState(
    params.get("policyId") ?? "",
  );
  const policy =
    policies.find((item) => item.id === chosenPolicy) ?? policies[0];
  const linked = Boolean(policy?.insurerOrganizationId);
  const [draftQuery, setDraftQuery] = useState(params.get("service") ?? "");
  const [query, setQuery] = useState(params.get("service") ?? "");
  const [category, setCategory] = useState("");
  const [province, setProvince] = useState("");
  const [canton, setCanton] = useState("");
  const [district, setDistrict] = useState("");
  const [mode, setMode] = useState("");
  const [selected, setSelected] =
    useState<assistance.AssistanceProvider | null>(null);
  const [contact, setContact] = useState<assistance.AssistanceProvider | null>(
    null,
  );
  const provinceOptions = unique(territories.map((item) => item.provinceCode));
  const cantonOptions = unique(
    territories
      .filter((item) => item.provinceCode === province)
      .map((item) => item.cantonCode),
  );
  const districtOptions = territories.filter(
    (item) => item.cantonCode === canton,
  );
  const allProviders = providersResource.data?.providers ?? [];
  const providers = allProviders.filter((provider) => {
    if (provider.policyType && provider.policyType !== "medical") return false;
    if (linked && provider.organizationId !== policy?.insurerOrganizationId)
      return false;
    const searchable =
      `${provider.name} ${provider.category} ${provider.specialty ?? ""} ${provider.services.join(" ")} ${provider.location ?? ""} ${provider.serviceArea ?? ""} ${provider.details?.address ?? ""}`.toLocaleLowerCase(
        "es-CR",
      );
    const chosenCategory = categories.find(([key]) => key === category);
    const payment = provider.details?.paymentMode ?? "unknown";
    return (
      (!query ||
        searchable.includes(query.trim().toLocaleLowerCase("es-CR"))) &&
      (!chosenCategory || chosenCategory[3].test(searchable)) &&
      (!province || provider.details?.provinceCode === province) &&
      (!canton || provider.details?.cantonCode === canton) &&
      (!district || provider.details?.districtCode === district) &&
      (!mode || payment === mode)
    );
  });
  const firstContact = (provider: assistance.AssistanceProvider) =>
    provider.contacts.find(
      (item) =>
        item.isActive &&
        ((item.phone && telHref(item.phone)) ||
          (item.email && mailHref(item.email))),
    );
  const context = (provider: assistance.AssistanceProvider) => {
    const value = new URLSearchParams();
    if (policy) value.set("policyId", policy.id);
    value.set("providerId", provider.id);
    value.set("provider", provider.name);
    if (provider.services[0]) value.set("service", provider.services[0]);
    return value.toString();
  };
  const clear = () => {
    setDraftQuery("");
    setQuery("");
    setCategory("");
    setProvince("");
    setCanton("");
    setDistrict("");
    setMode("");
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setQuery(draftQuery);
  };

  return (
    <div className="phase-page dashboard-page provider-network">
      <ScreenHeader
        title="Red de atención"
        description="Encuentre proveedores, servicios, ubicaciones y medios de contacto relacionados con su seguro."
        icon={<Icon name="providers" />}
      />
      <Card className="provider-network__policy">
        <span>MI SEGURO MÉDICO</span>
        <h2>
          {linked ? text(policy?.insurerName) : "Sin aseguradora vinculada"}
        </h2>
        {policies.length > 0 ? (
          <label>
            Póliza elegida
            <select
              value={policy?.id ?? ""}
              onChange={(event) => setChosenPolicy(event.target.value)}
            >
              {policies.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.policyNumberMasked} · {text(item.insurerName)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <p>No hay una póliza médica registrada.</p>
        )}
        <p>
          Tipo: Seguro médico · Plan: {text(policy?.productName)} · Estado:{" "}
          {linked
            ? "Aseguradora vinculada en SegurIA"
            : "Vínculo con aseguradora no confirmado"}
        </p>
        {!linked && (
          <p>
            El nombre de una aseguradora en un documento no confirma un
            convenio. El directorio general puede no incluir proveedores
            disponibles para su póliza.
          </p>
        )}
      </Card>
      <section aria-labelledby="provider-care-title">
        <h2 id="provider-care-title">¿Qué tipo de atención necesita?</h2>
        <p>
          Estos son tipos de servicio del directorio; su cobertura depende de la
          póliza.
        </p>
        <div className="provider-network__categories">
          {categories.map(([key, label, icon]) => (
            <button
              type="button"
              key={key}
              className={category === key ? "selected" : ""}
              aria-pressed={category === key}
              onClick={() => setCategory(category === key ? "" : key)}
            >
              <span aria-hidden="true">{icon}</span>
              {label}
            </button>
          ))}
        </div>
      </section>
      <Card>
        <h2>Encuentre un proveedor</h2>
        <form onSubmit={submit} className="provider-network__form">
          <label className="wide">
            Buscar médico, clínica, especialidad, servicio o ubicación
            <input
              value={draftQuery}
              onChange={(event) => setDraftQuery(event.target.value)}
              maxLength={100}
              placeholder="Nombre, especialidad o zona"
            />
          </label>
          <label>
            Provincia
            <select
              value={province}
              onChange={(event) => {
                setProvince(event.target.value);
                setCanton("");
                setDistrict("");
              }}
            >
              <option value="">Todas</option>
              {provinceOptions.map((value) => (
                <option key={value} value={value}>
                  {locationName(value, "provinceCode")}
                </option>
              ))}
            </select>
          </label>
          <label>
            Cantón
            <select
              value={canton}
              disabled={!province}
              onChange={(event) => {
                setCanton(event.target.value);
                setDistrict("");
              }}
            >
              <option value="">Todos</option>
              {cantonOptions.map((value) => (
                <option key={value} value={value}>
                  {locationName(value, "cantonCode")}
                </option>
              ))}
            </select>
          </label>
          <label>
            Distrito
            <select
              value={district}
              disabled={!canton}
              onChange={(event) => setDistrict(event.target.value)}
            >
              <option value="">Todos</option>
              {districtOptions.map((item) => (
                <option key={item.districtCode} value={item.districtCode}>
                  {item.district}
                </option>
              ))}
            </select>
          </label>
          <label>
            Modalidad de atención
            <select
              value={mode}
              onChange={(event) => setMode(event.target.value)}
            >
              <option value="">Todas</option>
              <option value="direct">Pago directo</option>
              <option value="reimbursement">Pago por reembolso</option>
              <option value="both">Ambas</option>
              <option value="unknown">Por confirmar</option>
            </select>
          </label>
          <div className="provider-network__actions">
            <Button type="submit">Buscar proveedores</Button>
            <Button type="button" variant="secondary" onClick={clear}>
              Limpiar filtros
            </Button>
          </div>
        </form>
      </Card>
      {providersResource.error || !providersResource.data ? (
        <LoadState
          error={providersResource.error}
          label="Cargando proveedores"
          onRetry={() => void providersResource.reload()}
        />
      ) : (
        <section aria-live="polite">
          <h2>
            {providers.length}{" "}
            {providers.length === 1
              ? "proveedor encontrado"
              : "proveedores encontrados"}
          </h2>
          {providers.length === 0 && (
            <p>
              No hay proveedores que coincidan con los filtros o con una
              aseguradora médica vinculada. Puede limpiar los filtros o
              consultar a su aseguradora.
            </p>
          )}
          <div className="provider-network__results">
            {providers.map((provider) => {
              const reachable = firstContact(provider);
              return (
                <article
                  className="provider-network__provider"
                  key={provider.id}
                >
                  <div>
                    <h3>{provider.name}</h3>
                    {!provider.policyType && <p>ramo no especificado</p>}
                    <p>
                      {text(provider.specialty ?? provider.category)} ·{" "}
                      {provider.services.join(", ") ||
                        "Servicios por confirmar"}
                    </p>
                  </div>
                  <ul>
                    <li>Aseguradora: {text(provider.organizationName)}</li>
                    <li>
                      Ubicación:{" "}
                      {[
                        locationName(
                          provider.details?.provinceCode,
                          "provinceCode",
                        ),
                        locationName(
                          provider.details?.cantonCode,
                          "cantonCode",
                        ),
                        locationName(
                          provider.details?.districtCode,
                          "districtCode",
                        ),
                      ]
                        .filter(Boolean)
                        .join(", ") || text(provider.location)}
                    </li>
                    <li>
                      Modalidad:{" "}
                      {modeLabel[provider.details?.paymentMode ?? "unknown"]}
                    </li>
                    <li>Teléfono: {text(reachable?.phone)}</li>
                    <li>
                      {provider.details?.appointmentRequired === true
                        ? "Atención previa cita"
                        : provider.details?.appointmentRequired === false
                          ? "Atención sin cita registrada"
                          : "Cita previa: por confirmar"}
                    </li>
                    <li>
                      Preautorización:{" "}
                      {text(provider.details?.preauthorization) ===
                      "Por confirmar"
                        ? "consultar condiciones"
                        : provider.details?.preauthorization}
                    </li>
                    <li>
                      Actualizado: {formatDate(provider.source.updatedAt)}
                    </li>
                  </ul>
                  <div className="provider-network__actions">
                    <Button type="button" onClick={() => setSelected(provider)}>
                      Ver información
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setContact(provider)}
                    >
                      Contactar
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}
      <details className="provider-network__guide">
        <summary>¿Cómo puedo utilizar mi seguro?</summary>
        <p>
          <strong>Pago directo:</strong> la aseguradora gestiona con el
          proveedor el pago cubierto y usted paga la parte que le corresponde.
        </p>
        <p>
          <strong>Pago por reembolso:</strong> usted paga y luego presenta la
          solicitud.
        </p>
        <p>
          <strong>Por confirmar:</strong> no hay información suficiente;
          consulte al proveedor o a su aseguradora.
        </p>
      </details>
      <p className="provider-network__note">
        Los proveedores de demostración son ficticios y no representan convenios
        reales.
      </p>
      {(selected || contact) &&
        (() => {
          const provider = selected ?? contact!;
          const reachable = firstContact(provider);
          const phone = reachable?.phone ? telHref(reachable.phone) : null;
          const email = reachable?.email ? mailHref(reachable.email) : null;
          const details = provider.details;
          return (
            <div
              className="provider-network__backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setSelected(null);
                  setContact(null);
                }
              }}
            >
              <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="provider-detail-title"
                className="provider-network__dialog"
              >
                <button
                  type="button"
                  className="provider-network__close"
                  aria-label="Cerrar detalle"
                  onClick={() => {
                    setSelected(null);
                    setContact(null);
                  }}
                >
                  ×
                </button>
                <h2 id="provider-detail-title">{provider.name}</h2>
                {!provider.policyType && <p>ramo no especificado</p>}
                <p>{text(provider.specialty ?? provider.category)}</p>
                {contact && !phone && !email && (
                  <Alert tone="info">
                    Este proveedor no tiene medios de contacto confirmados.
                  </Alert>
                )}
                <dl>
                  <dt>Aseguradora</dt>
                  <dd>{text(provider.organizationName)}</dd>
                  <dt>Planes asociados</dt>
                  <dd>
                    {details?.plans?.length
                      ? details.plans.join(", ")
                      : "No confirmados"}
                  </dd>
                  <dt>Especialidades y servicios</dt>
                  <dd>{provider.services.join(", ") || "Por confirmar"}</dd>
                  <dt>Dirección y ubicación</dt>
                  <dd>{text(details?.address ?? provider.location)}</dd>
                  <dt>Horario</dt>
                  <dd>{text(details?.hours)}</dd>
                  <dt>Teléfono</dt>
                  <dd>{text(reachable?.phone)}</dd>
                  <dt>Correo</dt>
                  <dd>{text(reachable?.email)}</dd>
                  <dt>Sitio web</dt>
                  <dd>
                    {details?.website ? (
                      <a
                        href={details.website}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Visitar sitio
                      </a>
                    ) : (
                      "Por confirmar"
                    )}
                  </dd>
                  <dt>Modalidad</dt>
                  <dd>{modeLabel[details?.paymentMode ?? "unknown"]}</dd>
                  <dt>Requisitos</dt>
                  <dd>{text(details?.requirements)}</dd>
                  <dt>Preautorización</dt>
                  <dd>{text(details?.preauthorization)}</dd>
                  <dt>Tarifa reconocida</dt>
                  <dd>
                    {details?.recognizedRate &&
                    details.recognizedRate.effectiveUntil >=
                      new Date().toISOString().slice(0, 10)
                      ? `${details.recognizedRate.currency} ${details.recognizedRate.amount}`
                      : "No registrada o no vigente"}
                  </dd>
                  <dt>Fuente y actualización</dt>
                  <dd>
                    {provider.source.name} ·{" "}
                    {formatDate(provider.source.updatedAt)}
                  </dd>
                </dl>
                <div className="provider-network__actions">
                  {phone && <a href={phone}>Llamar</a>}
                  {email && <a href={email}>Enviar correo</a>}
                  <Link to={`/asegurado/beneficios?${context(provider)}`}>
                    Consultar mis beneficios
                  </Link>
                  <Link to={`/asegurado/estimar-costos?${context(provider)}`}>
                    Estimar costos
                  </Link>
                  <Link to={`/asegurado/preanalisis?${context(provider)}`}>
                    Preanálisis de cobertura
                  </Link>
                </div>
              </section>
            </div>
          );
        })()}
    </div>
  );
}
