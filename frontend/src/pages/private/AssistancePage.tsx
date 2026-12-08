import { useCallback, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { Alert, Badge, Button, Card } from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import { policyTypeLabel } from "../../components/intelligence/labels";
import { useAuth } from "../../auth/useAuth";
import { useResource } from "../../hooks/useResource";
import { useAction } from "../../hooks/useAction";
import * as assistance from "../../services/assistanceService";

const typeName: Record<string, string> = {
  medical: "Médico",
  auto: "Automóvil",
  life: "Vida",
  travel: "Viaje",
  home: "Hogar",
};

export default function AssistancePage() {
  const { user } = useAuth();
  const manager = user?.role === "insurer_manager";
  const [policyType, setPolicyType] = useState("");
  const [providerQuery, setProviderQuery] = useState("");
  const [providerCategory, setProviderCategory] = useState("");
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
            q: providerQuery,
            category: providerCategory,
          }),
    [manager, providerQuery, providerCategory],
  );
  const loadManaged = useCallback(
    (token: string) => assistance.listManagedProviders(token),
    [],
  );
  const overviewResource = useResource(
    manager ? null : loadOverview,
    "No pudimos cargar la asistencia.",
  );
  const directoryResource = useResource(
    manager ? loadManaged : loadDirectory,
    "No pudimos cargar el directorio.",
  );
  const action = useAction();
  const [message, setMessage] = useState<string | null>(null);
  const providers = (
    directoryResource.data?.providers ??
    overviewResource.data?.overview.providers ??
    []
  ).filter((provider) => {
    const query =
      `${provider.name} ${provider.category} ${provider.specialty ?? ""} ${provider.serviceArea ?? ""} ${provider.location ?? ""} ${provider.services.join(" ")}`.toLocaleLowerCase();
    return (
      (!manager ||
        !providerQuery ||
        query.includes(providerQuery.toLocaleLowerCase())) &&
      (!manager || !providerCategory || provider.category === providerCategory)
    );
  });

  async function addProvider(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const value = {
      name: String(data.get("name")),
      dataOrigin: String(data.get("dataOrigin")),
      category: String(data.get("category")),
      specialty: String(data.get("specialty") || "") || null,
      services: String(data.get("services"))
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      location: String(data.get("location") || "") || null,
      serviceArea: String(data.get("serviceArea") || "") || null,
      sourceName: String(data.get("sourceName")),
      sourceUrl: String(data.get("sourceUrl") || "") || null,
      sourceUpdatedAt: String(data.get("sourceUpdatedAt")),
      effectiveFrom: String(data.get("effectiveFrom")),
      visibility: String(data.get("visibility")),
      verificationConfirmed: data.get("verificationConfirmed") === "on",
    };
    setMessage(null);
    const saved = await action.run(
      (token) => assistance.createProvider(token, value),
      "No se pudo registrar el proveedor.",
    );
    if (saved) {
      form.reset();
      setMessage("Proveedor registrado con la fuente indicada.");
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
    <main className="phase-page dashboard-page">
      <header>
        <p className="phase-muted">
          {manager
            ? "SegurIA Business"
            : "Orientación según información disponible"}
        </p>
        <h1>{manager ? "Proveedores y contactos" : "SegurIA Asistencia"}</h1>
        <p>
          {manager
            ? "Mantenga el directorio de su organización y sus fuentes vigentes."
            : "Consulte guías verificadas, proveedores autorizados y referencias de sus pólizas."}
        </p>
      </header>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      {!manager && (
        <Card className="assistance-emergency">
          <h2>Emergencias en Costa Rica: 911</h2>
          <p>
            Ante una emergencia, contacte primero al 911. SegurIA no es un
            servicio de emergencias, no despacha asistencia y no diagnostica.
          </p>
        </Card>
      )}
      {manager && (
        <Card>
          <h2>Registrar proveedor institucional</h2>
          <form
            className="phase-form"
            onSubmit={(event) => void addProvider(event)}
          >
            <label>
              Nombre
              <input name="name" required maxLength={160} />
            </label>
            <label>
              Categoría
              <input name="category" required maxLength={40} />
            </label>
            <label>
              Especialidad
              <input name="specialty" maxLength={100} />
            </label>
            <label>
              Servicios separados por coma
              <input name="services" />
            </label>
            <label>
              Ubicación
              <input name="location" maxLength={300} />
            </label>
            <label>
              Zona de servicio
              <input name="serviceArea" maxLength={160} />
            </label>
            <label>
              Nombre de la fuente
              <input name="sourceName" required maxLength={160} />
            </label>
            <label>
              URL de la fuente
              <input name="sourceUrl" type="url" />
            </label>
            <label>
              Fuente actualizada
              <input name="sourceUpdatedAt" type="date" required />
            </label>
            <label>
              Tipo de información
              <select name="dataOrigin" required>
                <option value="institutional">Institucional</option>
                <option value="synthetic">Sintética de prueba</option>
              </select>
            </label>
            <label>
              Vigente desde
              <input name="effectiveFrom" type="date" required />
            </label>
            <label className="verification-check">
              <input name="verificationConfirmed" type="checkbox" required />
              Confirmo que la fuente y su vigencia fueron verificadas por la
              organización.
            </label>
            <label>
              Visibilidad
              <select name="visibility">
                <option value="insured">Asegurados autorizados</option>
                <option value="organization">Solo organización</option>
              </select>
            </label>
            <Button type="submit" disabled={action.busy}>
              Guardar proveedor
            </Button>
          </form>
        </Card>
      )}
      {!manager && (
        <Card>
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
                {overview.guides.map((guide) => (
                  <article className="dashboard-info-card" key={guide.id}>
                    <h3>{guide.title}</h3>
                    <p>{guide.content}</p>
                    <small>
                      {guide.source ? (
                        <>
                          Fuente: {guide.source.name}
                          {guide.source.publisher
                            ? ` · ${guide.source.publisher}`
                            : ""}
                          {guide.source.verifiedAt
                            ? ` · verificada ${new Date(guide.source.verifiedAt).toLocaleDateString("es-CR")}`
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
                  </article>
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
      <Card>
        <div className="phase-heading-row">
          <div>
            <h2>
              {manager
                ? "Directorio de la organización"
                : "Proveedores autorizados"}
            </h2>
            <p className="phase-muted">
              Los datos incluyen fuente, fecha de actualización y vigencia.
            </p>
          </div>
          {!manager && (
            <Link to="/asegurado/proveedores">Abrir directorio</Link>
          )}
        </div>
        <div className="phase-filters">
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
        {directoryResource.error && !providers.length && (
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
              <Badge
                tone={
                  provider.dataOrigin === "synthetic" ? "warning" : "success"
                }
              >
                {provider.dataOrigin === "synthetic"
                  ? "Datos sintéticos de prueba"
                  : "Información institucional"}
              </Badge>
              {provider.dataOrigin === "institutional" && (
                <small>
                  Fuente confirmada por personal de la organización; SegurIA no
                  realiza una verificación independiente.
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
                · actualizada {provider.source.updatedAt} · verificada{" "}
                {new Date(provider.source.verifiedAt).toLocaleDateString(
                  "es-CR",
                )}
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
                      · <a href={`mailto:${contact.email}`}>{contact.email}</a>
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
                    · actualizada {contact.source.updatedAt} · verificada{" "}
                    {new Date(contact.source.verifiedAt).toLocaleDateString(
                      "es-CR",
                    )}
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
                    Función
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
                    Fuente
                    <input name="contactSource" required maxLength={160} />
                  </label>
                  <label>
                    URL
                    <input name="contactSourceUrl" type="url" />
                  </label>
                  <label>
                    Fuente actualizada
                    <input name="contactSourceUpdatedAt" type="date" required />
                  </label>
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
              )}
            </article>
          ))}
        </div>
        {providers.length === 0 && !directoryResource.error && (
          <p>
            No hay proveedores con datos institucionales verificados y vigentes.
          </p>
        )}
      </Card>
      {!manager && overview && (
        <ul>
          {overview.limitations.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      )}
    </main>
  );
}
