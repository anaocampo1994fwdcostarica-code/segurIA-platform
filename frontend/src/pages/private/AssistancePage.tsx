import {
  filterProviders,
  provinceOf,
} from "../../components/private/providerDirectory";
import * as catalogs from "../../services/catalogService";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { Link, useLocation, useSearchParams } from "react-router-dom";
import { Alert, Button, Card, FormField } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useAuth } from "../../auth/useAuth";
import { useResource } from "../../hooks/useResource";
import { useAction } from "../../hooks/useAction";
import * as assistance from "../../services/assistanceService";
import { formatDate } from "../../utils/format";
import territories from "../../data/costaRicaTerritories.json";

function ProviderTerritoryFields({
  details,
}: {
  details?: assistance.AssistanceProvider["details"];
}) {
  const [province, setProvince] = useState(details?.provinceCode ?? "");
  const [canton, setCanton] = useState(details?.cantonCode ?? "");
  const [district, setDistrict] = useState(details?.districtCode ?? "");
  const provinces = [...new Set(territories.map((item) => item.provinceCode))];
  const cantons = [
    ...new Set(
      territories
        .filter((item) => item.provinceCode === province)
        .map((item) => item.cantonCode),
    ),
  ];
  return (
    <>
      <label>
        Provincia
        <select
          name="provinceCode"
          value={province}
          onChange={(event) => {
            setProvince(event.target.value);
            setCanton("");
            setDistrict("");
          }}
        >
          <option value="">Por confirmar</option>
          {provinces.map((code) => (
            <option key={code} value={code}>
              {territories.find((item) => item.provinceCode === code)?.province}
            </option>
          ))}
        </select>
      </label>
      <label>
        Cantón
        <select
          name="cantonCode"
          value={canton}
          disabled={!province}
          onChange={(event) => {
            setCanton(event.target.value);
            setDistrict("");
          }}
        >
          <option value="">Por confirmar</option>
          {cantons.map((code) => (
            <option key={code} value={code}>
              {territories.find((item) => item.cantonCode === code)?.canton}
            </option>
          ))}
        </select>
      </label>
      <label>
        Distrito
        <select
          name="districtCode"
          value={district}
          disabled={!canton}
          onChange={(event) => setDistrict(event.target.value)}
        >
          <option value="">Por confirmar</option>
          {territories
            .filter((item) => item.cantonCode === canton)
            .map((item) => (
              <option key={item.districtCode} value={item.districtCode}>
                {item.district}
              </option>
            ))}
        </select>
      </label>
    </>
  );
}

/** Sugerencias de catálogo: complementan los valores ya usados, nunca impiden texto libre. */
const loadCatalogs = async (token: string) => {
  const labels = async (code: catalogs.CatalogCode) =>
    (await catalogs.listCatalog(token, code)).items.map((item) => item.label);
  const [province, category, specialty, service] = await Promise.all([
    labels("province"),
    labels("provider_category"),
    labels("specialty"),
    labels("service"),
  ]);
  return { province, category, specialty, service };
};
const merged = (own: string[], catalog: string[] = []) =>
  [...new Set([...own, ...catalog])].sort((a, b) =>
    a.localeCompare(b, "es-CR"),
  );

const typeName: Record<string, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

export default function AssistancePage() {
  const [params] = useSearchParams();
  const { user } = useAuth();
  const manager = user?.role === "insurer_manager";
  const directory = useLocation().pathname.endsWith("/proveedores");
  const [guideQuery, setGuideQuery] = useState("");
  const [policyType, setPolicyType] = useState("");
  const [providerQuery, setProviderQuery] = useState("");
  const [providerCategory, setProviderCategory] = useState("");
  const [organization, setOrganization] = useState("");
  const [province, setProvince] = useState("");
  const [specialty, setSpecialty] = useState("");
  const [service, setService] = useState(
    (params.get("service") ?? "").slice(0, 160),
  );
  const loadOverview = useCallback(
    (token: string) =>
      assistance.getAssistance(
        token,
        policyType
          ? (policyType as "medical" | "auto" | "life" | "travel" | "home")
          : undefined,
      ),
    [policyType],
  );
  const loadDirectory = useCallback(
    (token: string) =>
      manager
        ? assistance.listManagedProviders(token)
        : assistance.getProviders(token, {
            service: params.get("service") ?? undefined,
          }),
    [manager, params],
  );
  const loadManaged = useCallback(
    (token: string) => assistance.listManagedProviders(token),
    [],
  );
  const overviewResource = useResource(
    manager || directory ? null : loadOverview,
    "No pudimos cargar la asistencia.",
  );
  const directoryResource = useResource(
    manager ? loadManaged : directory ? loadDirectory : null,
    "No pudimos cargar el directorio.",
  );
  const catalogResource = useResource(
    manager || directory ? loadCatalogs : null,
    "No pudimos cargar los catálogos.",
  );
  const suggestions = catalogResource.data;
  const provinceNames = suggestions?.province ?? [];
  const action = useAction();
  const [message, setMessage] = useState<string | null>(null);
  const [duplicateProvider, setDuplicateProvider] = useState<string | null>(
    null,
  );
  const [editingProvider, setEditingProvider] =
    useState<assistance.AssistanceProvider | null>(null);
  const providerFormTitle = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (editingProvider) providerFormTitle.current?.focus();
  }, [editingProvider]);
  const directoryRows = directoryResource.data?.providers ?? [];
  const providers = filterProviders(
    directoryRows,
    {
      name: providerQuery,
      category: providerCategory,
      organization,
      province,
      specialty,
      service,
    },
    provinceNames,
  );
  const insurerOptions = [
    ...new Map(
      directoryRows
        .filter((row) => row.organizationName)
        .map((row) => [row.organizationId, row.organizationName!]),
    ).entries(),
  ];
  const provinces = [
    ...new Set(
      directoryRows
        .map((row) => provinceOf(row, provinceNames))
        .filter(Boolean),
    ),
  ].sort();
  const specialties = [
    ...new Set(
      directoryRows
        .map((row) => row.specialty)
        .filter((value): value is string => Boolean(value)),
    ),
  ].sort();
  const services = [
    ...new Set(directoryRows.flatMap((row) => row.services)),
  ].sort();
  const organizationProviders = directoryResource.data?.providers ?? [];
  const orgOptions = {
    names: [
      ...new Set(organizationProviders.map((provider) => provider.name)),
    ].sort(),
    categories: [
      ...new Set(organizationProviders.map((provider) => provider.category)),
    ].sort(),
    specialties: [
      ...new Set(
        organizationProviders
          .map((provider) => provider.specialty)
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort(),
    services: [
      ...new Set(
        organizationProviders.flatMap((provider) => provider.services),
      ),
    ].sort(),
    areas: [
      ...new Set(
        organizationProviders
          .map((provider) => provider.serviceArea)
          .filter((value): value is string => Boolean(value)),
      ),
    ].sort(),
  };

  async function addProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const name = String(data.get("name")).trim();
    if (
      organizationProviders.some(
        (provider) =>
          provider.id !== editingProvider?.id &&
          provider.name.trim().toLocaleLowerCase("es-CR") ===
            name.toLocaleLowerCase("es-CR"),
      )
    ) {
      setDuplicateProvider(
        "Este proveedor ya está en la red de su organización. Revíselo en el directorio para reutilizar la ficha o gestionar sus contactos.",
      );
      return;
    }
    setDuplicateProvider(null);
    const value = {
      name,
      dataOrigin: String(data.get("dataOrigin")),
      category: String(data.get("category")),
      policyType: String(data.get("policyType") || "") || null,
      details: {
        provinceCode: String(data.get("provinceCode") || "") || null,
        cantonCode: String(data.get("cantonCode") || "") || null,
        districtCode: String(data.get("districtCode") || "") || null,
        address: String(data.get("address") || "") || null,
        hours: String(data.get("hours") || "") || null,
        website: String(data.get("website") || "") || null,
        paymentMode: String(data.get("paymentMode") || "unknown"),
        appointmentRequired:
          data.get("appointmentRequired") === "yes"
            ? true
            : data.get("appointmentRequired") === "no"
              ? false
              : null,
        preauthorization: String(data.get("preauthorization") || "") || null,
        requirements: String(data.get("requirements") || "") || null,
        plans: String(data.get("plans") || "")
          .split(",")
          .map((item) => item.trim())
          .filter(Boolean),
        recognizedRate:
          data.get("rateAmount") && data.get("rateUntil")
            ? {
                amount: Number(data.get("rateAmount")),
                currency: String(data.get("rateCurrency") || "CRC"),
                effectiveUntil: String(data.get("rateUntil")),
              }
            : null,
      },
      specialty: String(data.get("specialty") || "") || null,
      services: [
        ...new Set(
          [
            ...data.getAll("services").map(String),
            ...String(data.get("newServices") ?? "").split(","),
          ]
            .map((item) => item.trim())
            .filter(Boolean),
        ),
      ],
      location: String(data.get("location") || "") || null,
      serviceArea: String(data.get("serviceArea") || "") || null,
      sourceName: String(data.get("sourceName")),
      sourceUrl: String(data.get("sourceUrl") || "") || null,
      sourceUpdatedAt: String(data.get("sourceUpdatedAt")),
      effectiveFrom: String(data.get("effectiveFrom")),
      effectiveUntil: String(data.get("effectiveUntil") || "") || null,
      visibility: String(data.get("visibility")),
      verificationConfirmed: data.get("verificationConfirmed") === "on",
    };
    setMessage(null);
    const saved = await action.run(
      (token) =>
        editingProvider
          ? assistance.updateProvider(token, editingProvider.id, {
              name: value.name,
              category: value.category,
              policyType: value.policyType,
              details: value.details,
              specialty: value.specialty,
              services: value.services,
              location: value.location,
              serviceArea: value.serviceArea,
              sourceName: value.sourceName,
              sourceUrl: value.sourceUrl,
              sourceUpdatedAt: value.sourceUpdatedAt,
              effectiveFrom: value.effectiveFrom,
              effectiveUntil: value.effectiveUntil,
              visibility: value.visibility,
              verificationConfirmed: true,
            })
          : assistance.createProvider(token, value),
      editingProvider
        ? "No se pudo actualizar el proveedor."
        : "No se pudo registrar el proveedor.",
    );
    if (saved) {
      form.reset();
      setMessage(
        editingProvider
          ? "Se actualizó la ficha del proveedor."
          : "Proveedor registrado con la fuente indicada.",
      );
      setEditingProvider(null);
      await directoryResource.reload();
    }
  }
  async function addContact(
    event: FormEvent<HTMLFormElement>,
    providerId: string,
  ) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = {
      name: String(data.get("contactName")),
      role: String(data.get("role") || "") || null,
      phone: String(data.get("phone") || "") || null,
      email: String(data.get("email") || "") || null,
      sourceName: String(data.get("contactSource")),
      sourceUrl: String(data.get("contactSourceUrl") || "") || null,
      sourceUpdatedAt: String(data.get("contactSourceUpdatedAt")),
      verificationConfirmed: data.get("contactVerificationConfirmed") === "on",
    };
    const saved = await action.run(
      (token) => assistance.createProviderContact(token, providerId, value),
      "No se pudo registrar el contacto.",
    );
    if (saved) {
      form.reset();
      await directoryResource.reload();
    }
  }

  async function setProviderStatus(provider: assistance.AssistanceProvider) {
    const saved = await action.run(
      (token) =>
        assistance.updateProvider(token, provider.id, {
          status: provider.status === "active" ? "inactive" : "active",
        }),
      "No se pudo actualizar el proveedor.",
    );
    if (saved) await directoryResource.reload();
  }

  async function setContactStatus(
    providerId: string,
    contact: assistance.AssistanceContact,
  ) {
    const saved = await action.run(
      (token) =>
        assistance.updateProviderContact(token, providerId, contact.id, {
          isActive: !contact.isActive,
        }),
      "No se pudo actualizar el contacto.",
    );
    if (saved) await directoryResource.reload();
  }

  const overview = overviewResource.data?.overview;
  return (
    <div className="phase-page dashboard-page">
      <header>
        <p className="phase-muted">
          {manager
            ? "SegurIA Business"
            : "Orientación según información disponible"}
        </p>
        <h1>
          {manager
            ? "Proveedores y contactos"
            : directory
              ? "Directorio de proveedores"
              : "SegurIA Asistencia"}
        </h1>
        <p>
          {manager
            ? "Mantenga el directorio de su organización y sus fuentes vigentes."
            : "Consulte guías verificadas, proveedores autorizados y referencias de sus pólizas."}
        </p>
      </header>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {!manager && !directory && (
        <Card className="assistance-emergency">
          {/* El servidor define el aviso; el 911 queda como respaldo de seguridad. */}
          <h2>
            Emergencias en Costa Rica:{" "}
            {overviewResource.data?.overview.emergency?.number ?? "911"}
          </h2>
          <p>
            {overviewResource.data?.overview.emergency?.instruction ??
              "Ante una emergencia, contacte primero al 911. SegurIA no es un servicio de emergencias, no despacha asistencia y no diagnostica."}
          </p>
        </Card>
      )}
      {manager && (
        <Card>
          <h2 id="provider-form-title" ref={providerFormTitle} tabIndex={-1}>
            {editingProvider ? "Editar proveedor" : "Registrar proveedor"}
          </h2>
          <form
            key={editingProvider?.id ?? "new-provider"}
            className="phase-form"
            onSubmit={(event) => void addProvider(event)}
          >
            <fieldset className="provider-form__section">
              <legend>1. Información del proveedor</legend>
              <label>
                Nombre del proveedor
                <input
                  name="name"
                  defaultValue={editingProvider?.name}
                  list="provider-names"
                  required
                  maxLength={160}
                  autoComplete="off"
                  aria-describedby="provider-name-help"
                />
                <datalist id="provider-names">
                  {orgOptions.names.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </label>
              <small id="provider-name-help">
                Si ya figura en la red, selecciónelo en el directorio para
                reutilizar su ficha.
              </small>
              <label>
                Tipo de proveedor
                <input
                  name="category"
                  defaultValue={editingProvider?.category}
                  list="provider-types"
                  required
                  maxLength={40}
                />
                <datalist id="provider-types">
                  {merged(orgOptions.categories, suggestions?.category).map(
                    (option) => (
                      <option key={option} value={option} />
                    ),
                  )}
                </datalist>
              </label>
              <label>
                Ramo del proveedor
                <select
                  name="policyType"
                  defaultValue={editingProvider?.policyType ?? ""}
                >
                  <option value="">Sin clasificar</option>
                  <option value="medical">Médico</option>
                  <option value="auto">Automóvil</option>
                  <option value="life">Vida</option>
                  <option value="travel">Viaje</option>
                  <option value="home">Hogar</option>
                </select>
              </label>
              <label>
                Especialidad del proveedor
                <input
                  name="specialty"
                  defaultValue={editingProvider?.specialty ?? ""}
                  list="provider-specialties"
                  maxLength={100}
                />
                <datalist id="provider-specialties">
                  {merged(orgOptions.specialties, suggestions?.specialty).map(
                    (option) => (
                      <option key={option} value={option} />
                    ),
                  )}
                </datalist>
              </label>
              <label>
                Servicios disponibles
                <select
                  name="services"
                  multiple
                  defaultValue={editingProvider?.services ?? []}
                  size={Math.min(5, Math.max(2, orgOptions.services.length))}
                  aria-describedby="provider-services-help"
                >
                  {orgOptions.services.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
                <small id="provider-services-help">
                  Puede elegir varios servicios con Ctrl o Command. Las opciones
                  proceden de esta organización.
                </small>
              </label>
              <FormField
                name="newServices"
                label="Agregar otros servicios, separados por coma"
                list="provider-service-catalog"
                placeholder="Ejemplo: consulta general, laboratorio"
                defaultValue={editingProvider?.services
                  .filter((service) => !orgOptions.services.includes(service))
                  .join(", ")}
              />
              <datalist id="provider-service-catalog">
                {suggestions?.service.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </fieldset>
            <fieldset className="provider-form__section">
              <legend>2. Ubicación y cobertura</legend>
              <datalist id="provider-locations">
                {merged(
                  directoryRows.flatMap((row) =>
                    row.location ? [row.location] : [],
                  ),
                  [...provinceNames],
                ).map((location) => (
                  <option key={location} value={location} />
                ))}
              </datalist>
              <label>
                Ubicación del proveedor
                <input
                  name="location"
                  list="provider-locations"
                  defaultValue={editingProvider?.location ?? ""}
                  maxLength={300}
                  placeholder="Provincia, cantón o dirección"
                />
              </label>
              <label>
                Área de atención
                <input
                  name="serviceArea"
                  defaultValue={editingProvider?.serviceArea ?? ""}
                  list="provider-areas"
                  maxLength={160}
                />
                <datalist id="provider-areas">
                  {orgOptions.areas.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
              </label>
              <p>
                Ingrese únicamente ubicaciones confirmadas por su organización.
              </p>
              <ProviderTerritoryFields
                key={editingProvider?.id ?? "new"}
                details={editingProvider?.details}
              />
              <label>
                Dirección confirmada
                <input
                  name="address"
                  maxLength={300}
                  defaultValue={editingProvider?.details?.address ?? ""}
                />
              </label>
              <label>
                Horario confirmado
                <input
                  name="hours"
                  maxLength={300}
                  defaultValue={editingProvider?.details?.hours ?? ""}
                />
              </label>
              <label>
                Sitio web
                <input
                  name="website"
                  type="url"
                  defaultValue={editingProvider?.details?.website ?? ""}
                />
              </label>
              <label>
                Modalidad de atención
                <select
                  name="paymentMode"
                  defaultValue={
                    editingProvider?.details?.paymentMode ?? "unknown"
                  }
                >
                  <option value="unknown">Por confirmar</option>
                  <option value="direct">Pago directo</option>
                  <option value="reimbursement">Pago por reembolso</option>
                  <option value="both">Ambas</option>
                </select>
              </label>
              <label>
                Atención previa cita
                <select
                  name="appointmentRequired"
                  defaultValue={
                    editingProvider?.details?.appointmentRequired === true
                      ? "yes"
                      : editingProvider?.details?.appointmentRequired === false
                        ? "no"
                        : "unknown"
                  }
                >
                  <option value="unknown">Por confirmar</option>
                  <option value="yes">Sí</option>
                  <option value="no">No</option>
                </select>
              </label>
              <label>
                Preautorización documentada
                <input
                  name="preauthorization"
                  maxLength={300}
                  defaultValue={
                    editingProvider?.details?.preauthorization ?? ""
                  }
                />
              </label>
              <label>
                Requisitos documentados
                <textarea
                  name="requirements"
                  maxLength={1000}
                  defaultValue={editingProvider?.details?.requirements ?? ""}
                />
              </label>
              <label>
                Planes confirmados (separados por coma)
                <input
                  name="plans"
                  defaultValue={
                    editingProvider?.details?.plans?.join(", ") ?? ""
                  }
                />
              </label>
              <label>
                Tarifa reconocida (si está confirmada)
                <input
                  name="rateAmount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  defaultValue={
                    editingProvider?.details?.recognizedRate?.amount ?? ""
                  }
                />
              </label>
              <label>
                Moneda
                <select
                  name="rateCurrency"
                  defaultValue={
                    editingProvider?.details?.recognizedRate?.currency ?? "CRC"
                  }
                >
                  <option value="CRC">CRC</option>
                  <option value="USD">USD</option>
                </select>
              </label>
              <label>
                Vigencia de tarifa
                <input
                  name="rateUntil"
                  type="date"
                  defaultValue={
                    editingProvider?.details?.recognizedRate?.effectiveUntil ??
                    ""
                  }
                />
              </label>
            </fieldset>
            <fieldset className="provider-form__section">
              <legend>3. Información y vigencia</legend>
              <label>
                Origen de la información
                <input
                  name="sourceName"
                  defaultValue={editingProvider?.source.name}
                  required
                  maxLength={160}
                />
              </label>
              <label>
                Enlace de referencia
                <input
                  name="sourceUrl"
                  defaultValue={editingProvider?.source.url ?? ""}
                  type="url"
                />
              </label>
              {!editingProvider && (
                <label>
                  Procedencia de la información
                  <select name="dataOrigin" required>
                    <option value="institutional">Institucional</option>
                    <option value="synthetic">Sintética de prueba</option>
                  </select>
                </label>
              )}
              <FormField
                name="sourceUpdatedAt"
                label="Última actualización"
                type="date"
                defaultValue={editingProvider?.source.updatedAt}
                required
              />
              <FormField
                name="effectiveFrom"
                label="Fecha de inicio de vigencia"
                type="date"
                defaultValue={editingProvider?.effectiveFrom}
                required
              />
              <FormField
                name="effectiveUntil"
                label="Fin de vigencia (opcional)"
                type="date"
                defaultValue={editingProvider?.effectiveUntil ?? ""}
              />
            </fieldset>
            <fieldset className="provider-form__section">
              <legend>4. Permisos de consulta</legend>
              <label>
                ¿Quién puede ver esta información?
                <select
                  name="visibility"
                  defaultValue={editingProvider?.visibility}
                >
                  <option value="insured">Asegurados autorizados</option>
                  <option value="organization">Solo organización</option>
                </select>
              </label>
              <label className="verification-check">
                <input name="verificationConfirmed" type="checkbox" required />
                Confirmo que la fuente y su vigencia fueron verificadas por la
                organización.
              </label>
              {duplicateProvider && (
                <Alert tone="warning">{duplicateProvider}</Alert>
              )}
              <div className="provider-form__actions">
                <Button type="submit" disabled={action.busy}>
                  {editingProvider ? "Guardar cambios" : "Guardar proveedor"}
                </Button>
                {editingProvider && (
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setEditingProvider(null)}
                  >
                    Cancelar edición
                  </Button>
                )}
              </div>
            </fieldset>
          </form>
        </Card>
      )}
      {!manager && !directory && (
        <Card>
          <FormField
            label="Buscar en las preguntas frecuentes"
            value={guideQuery}
            onChange={(event) => setGuideQuery(event.target.value)}
          />
          <Link to="/asegurado/proveedores">Abrir directorio</Link>
          <label className="phase-filters">
            Filtrar guías por seguro
            <select
              value={policyType}
              onChange={(event) => setPolicyType(event.target.value)}
            >
              <option value="">Todos</option>
              {Object.entries(typeName).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {overview ? (
            <>
              {overview.policies.length > 0 && (
                <p>
                  Pólizas relacionadas:{" "}
                  {overview.policies
                    .map(
                      (policy) =>
                        `${typeName[policy.policyType] ?? policy.policyType}${policy.insurerName ? ` · ${policy.insurerName}` : ""}`,
                    )
                    .join("; ")}
                </p>
              )}
              <div className="dashboard-cards">
                {overview.guides
                  .filter((guide) =>
                    `${guide.title} ${guide.content}`
                      .toLocaleLowerCase("es-CR")
                      .includes(guideQuery.toLocaleLowerCase("es-CR")),
                  )
                  .map((guide) => (
                    <details
                      className="dashboard-info-card assistance-faq"
                      key={guide.id}
                    >
                      <summary>{guide.title}</summary>
                      <p>{guide.content}</p>
                      <small>
                        {guide.source ? (
                          <>
                            Fuente: {guide.source.name}
                            {guide.source.publisher
                              ? ` · ${guide.source.publisher}`
                              : ""}
                            {guide.source.verifiedAt
                              ? ` · verificada ${formatDate(guide.source.verifiedAt)}`
                              : ""}
                            {guide.source.referenceUrl && (
                              <>
                                {" "}
                                ·{" "}
                                <a
                                  href={guide.source.referenceUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  Consultar fuente
                                </a>
                              </>
                            )}
                          </>
                        ) : (
                          "Fuente no disponible; contenido no mostrado como verificado."
                        )}
                      </small>
                    </details>
                  ))}
              </div>
              {overview.guides.length === 0 && (
                <p>
                  No hay guías verificadas disponibles para este tipo de seguro.
                </p>
              )}
            </>
          ) : (
            <LoadState
              error={overviewResource.error}
              label="Cargando guías verificadas"
              onRetry={() => void overviewResource.reload()}
            />
          )}
        </Card>
      )}
      {(manager || directory) && (
        <Card>
          <div className="phase-heading-row">
            <div>
              <h2>
                {manager ? "Red de proveedores" : "Proveedores autorizados"}
              </h2>
              <p className="phase-muted">
                Los datos incluyen fuente, fecha de actualización y vigencia.
              </p>
            </div>
            {!manager && !directory && (
              <Link to="/asegurado/proveedores">Abrir directorio</Link>
            )}
          </div>
          {directoryRows.some((row) => row.dataOrigin === "synthetic") && (
            <Alert tone="info">
              Directorio de demostración: incluye proveedores y contactos
              inventados. No acredita convenios ni verificaciones reales.
            </Alert>
          )}
          <div className="phase-filters">
            <label>
              Aseguradora
              <select
                value={organization}
                onChange={(event) => setOrganization(event.target.value)}
              >
                <option value="">Todas las autorizadas</option>
                {insurerOptions.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {provinceNames.length > 0 && (
              <label>
                Provincia
                <select
                  value={province}
                  onChange={(event) => setProvince(event.target.value)}
                >
                  <option value="">Todas las disponibles</option>
                  {provinces.map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              Especialidad
              <select
                value={specialty}
                onChange={(event) => setSpecialty(event.target.value)}
              >
                <option value="">Todas las especialidades</option>
                {specialties.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo de servicio
              <select
                value={service}
                onChange={(event) => setService(event.target.value)}
              >
                <option value="">Todos los servicios</option>
                {services.map((value) => (
                  <option key={value} value={value}>
                    {value}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Buscar proveedor
              <input
                value={providerQuery}
                onChange={(event) => setProviderQuery(event.target.value)}
                maxLength={100}
                placeholder="Nombre, especialidad o zona"
              />
            </label>
            <label>
              Categoría
              <select
                value={providerCategory}
                onChange={(event) => setProviderCategory(event.target.value)}
              >
                <option value="">Todas</option>
                {[
                  ...new Set(
                    (directoryResource.data?.providers ?? []).map(
                      (item) => item.category,
                    ),
                  ),
                ]
                  .sort()
                  .map((category) => (
                    <option key={category} value={category}>
                      {policyTypeLabel(category)}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {catalogResource.error && (
            <div className="private-portal__error">
              <Alert tone="warning">
                No pudimos cargar los catálogos. Puede usar el directorio sin el
                filtro de provincia.
              </Alert>
              <Button
                type="button"
                variant="secondary"
                aria-label="Reintentar la carga de catálogos"
                onClick={() => void catalogResource.reload()}
              >
                Reintentar
              </Button>
            </div>
          )}
          {suggestions && provinceNames.length === 0 && (
            <p className="phase-muted">
              El catálogo de provincias está vacío, por eso no se ofrece ese
              filtro.
            </p>
          )}
          {(directoryResource.error || !directoryResource.data) && (
            <LoadState
              error={directoryResource.error}
              label="Cargando proveedores"
              onRetry={() => void directoryResource.reload()}
            />
          )}
          <div className="dashboard-cards">
            {providers.map((provider) => (
              <article className="dashboard-info-card" key={provider.id}>
                <h3>{provider.name}</h3>
                {!provider.policyType && <p>ramo no especificado</p>}
                {provider.organizationName && (
                  <p>{provider.organizationName}</p>
                )}
                {provider.dataOrigin === "institutional" && (
                  <small>
                    Fuente confirmada por personal de la organización; SegurIA
                    no realiza una verificación independiente.
                  </small>
                )}
                <p>
                  {policyTypeLabel(provider.category)}
                  {provider.specialty ? ` · ${provider.specialty}` : ""}
                </p>
                <p>
                  {provider.services.length
                    ? provider.services.join(" · ")
                    : "Servicios no detallados"}
                  {provider.location ? ` · ${provider.location}` : ""}
                  {provider.serviceArea ? ` · ${provider.serviceArea}` : ""}
                </p>
                <small>
                  Fuente: {provider.source.name}
                  {provider.source.url && (
                    <>
                      {" "}
                      ·{" "}
                      <a
                        href={provider.source.url}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Consultar
                      </a>
                    </>
                  )}{" "}
                  · actualizada {formatDate(provider.source.updatedAt)} ·
                  verificada {formatDate(provider.source.verifiedAt)}
                </small>
                {provider.contacts.map((contact) => (
                  <p key={contact.id}>
                    <strong>{contact.name}</strong>
                    {contact.role && ` · ${contact.role}`}
                    {contact.phone && (
                      <>
                        {" "}
                        · <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                      </>
                    )}
                    {contact.email && (
                      <>
                        {" "}
                        ·{" "}
                        <a href={`mailto:${contact.email}`}>{contact.email}</a>
                      </>
                    )}
                    <small>
                      Fuente: {contact.source.name}
                      {contact.source.url && (
                        <>
                          {" "}
                          ·{" "}
                          <a
                            href={contact.source.url}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Consultar
                          </a>
                        </>
                      )}{" "}
                      · actualizada {formatDate(contact.source.updatedAt)} ·
                      verificada {formatDate(contact.source.verifiedAt)}
                    </small>
                    {manager && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() =>
                          void setContactStatus(provider.id, contact)
                        }
                      >
                        {contact.isActive
                          ? "Desactivar contacto"
                          : "Reactivar contacto"}
                      </Button>
                    )}
                  </p>
                ))}
                {manager && (
                  <form
                    className="phase-inline"
                    onSubmit={(event) => void addContact(event, provider.id)}
                  >
                    <label>
                      Nombre del contacto
                      <input name="contactName" required maxLength={120} />
                    </label>
                    <label>
                      Cargo o función
                      <input name="role" maxLength={100} />
                    </label>
                    <label>
                      Teléfono
                      <input name="phone" type="tel" />
                    </label>
                    <label>
                      Correo
                      <input name="email" type="email" />
                    </label>
                    <label>
                      Origen de la información
                      <input name="contactSource" required maxLength={160} />
                    </label>
                    <label>
                      Enlace de referencia
                      <input name="contactSourceUrl" type="url" />
                    </label>
                    <FormField
                      name="contactSourceUpdatedAt"
                      label="Última actualización de la fuente"
                      type="date"
                      required
                    />
                    <label className="verification-check">
                      <input
                        name="contactVerificationConfirmed"
                        type="checkbox"
                        required
                      />
                      Confirmo que verifiqué este contacto.
                    </label>
                    <Button
                      type="submit"
                      variant="secondary"
                      disabled={action.busy}
                    >
                      Añadir contacto
                    </Button>
                  </form>
                )}
                {manager && (
                  <div className="provider-form__actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setDuplicateProvider(null);
                        setEditingProvider(provider);
                      }}
                    >
                      Editar proveedor
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => void setProviderStatus(provider)}
                    >
                      {provider.status === "active"
                        ? "Desactivar proveedor"
                        : "Reactivar proveedor"}
                    </Button>
                  </div>
                )}
              </article>
            ))}
          </div>
          {directoryResource.data && providers.length === 0 && (
            <p>
              No hay proveedores con datos institucionales verificados y
              vigentes.
            </p>
          )}
        </Card>
      )}
      {!manager && overview && (
        <ul>
          {overview.limitations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
