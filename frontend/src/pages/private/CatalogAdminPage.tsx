// Administración de catálogos: SegurIA gestiona los globales y cada aseguradora los suyos.
// No hay borrado: los elementos se desactivan.
import { useCallback, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/useAuth";
import {
  Alert,
  Badge,
  Button,
  Card,
  FormField,
} from "../../components/design-system";
import LoadState from "../../components/intelligence/LoadState";
import { useAction } from "../../hooks/useAction";
import { useResource } from "../../hooks/useResource";
import * as catalogs from "../../services/catalogService";
import { formatDate } from "../../utils/format";

interface CatalogInfo {
  label: string;
  help: string;
  codeExample: string;
  labelExample: string;
  globalOnly?: boolean;
  parent?: catalogs.CatalogCode;
  labelName?: string;
  valueName?: string;
}

const NOT_USED_YET = "Todavía no se usa en ningún formulario.";

const CATALOGS: Record<catalogs.CatalogCode, CatalogInfo> = {
  product_category: {
    label: "Categorías de producto",
    help: "Opciones del campo «Categoría» al crear un producto.",
    codeExample: "colectivo",
    labelExample: "Colectivo",
  },
  provider_category: {
    label: "Tipos de proveedor",
    help: "Sugerencias al registrar un proveedor; se admite texto libre.",
    codeExample: "clinica",
    labelExample: "Clínica",
  },
  specialty: {
    label: "Especialidades",
    help: "Sugerencias al registrar un proveedor; se admite texto libre.",
    codeExample: "medicina-general",
    labelExample: "Medicina general",
  },
  service: {
    label: "Servicios",
    help: "Sugerencias al registrar un proveedor; se admite texto libre.",
    codeExample: "consulta-general",
    labelExample: "Consulta general",
  },
  province: {
    label: "Provincias",
    help: "Filtro y sugerencias de ubicación del directorio de proveedores.",
    codeExample: "san-jose",
    labelExample: "San José",
    globalOnly: true,
  },
  canton: {
    label: "Cantones",
    help: `Cada cantón pertenece a una provincia. Registre solo datos con fuente. ${NOT_USED_YET}`,
    codeExample: "codigo-del-canton",
    labelExample: "Nombre del cantón",
    globalOnly: true,
    parent: "province",
  },
  district: {
    label: "Distritos",
    help: `Cada distrito pertenece a un cantón. Registre solo datos con fuente. ${NOT_USED_YET}`,
    codeExample: "codigo-del-distrito",
    labelExample: "Nombre del distrito",
    globalOnly: true,
    parent: "canton",
  },
  document_type: {
    label: "Tipos de documento",
    help: NOT_USED_YET,
    codeExample: "constancia",
    labelExample: "Constancia",
  },
  procedure_type: {
    label: "Tipos de trámite",
    help: NOT_USED_YET,
    codeExample: "inclusion",
    labelExample: "Inclusión de dependiente",
  },
  expense_category: {
    label: "Categorías de gasto",
    help: NOT_USED_YET,
    codeExample: "farmacia",
    labelExample: "Farmacia",
  },
  payment_method: {
    label: "Medios de pago",
    help: NOT_USED_YET,
    codeExample: "transferencia",
    labelExample: "Transferencia bancaria",
    globalOnly: true,
  },
  public_faq: {
    label: "Preguntas frecuentes públicas",
    help: "Se publican en la página de inicio, visibles sin iniciar sesión.",
    codeExample: "como-registrarme",
    labelExample: "¿Cómo me registro?",
    globalOnly: true,
    labelName: "Pregunta",
    valueName: "Respuesta",
  },
  public_contact: {
    label: "Contacto comercial público",
    help: "Se publica en «Soluciones empresariales», visible sin iniciar sesión. El primero en orden recibe el botón «Contactar».",
    codeExample: "correo-comercial",
    labelExample: "Correo",
    globalOnly: true,
    labelName: "Medio de contacto",
    valueName: "Teléfono, correo o enlace",
  },
};

const text = (data: FormData, name: string) =>
  String(data.get(name) ?? "").trim() || null;

export default function CatalogAdminPage() {
  const { user } = useAuth();
  const area: catalogs.CatalogArea =
    user?.role === "platform_admin" ? "admin" : "organization";
  const available = (Object.keys(CATALOGS) as catalogs.CatalogCode[]).filter(
    (code) => area === "admin" || !CATALOGS[code].globalOnly,
  );
  const [catalog, setCatalog] =
    useState<catalogs.CatalogCode>("product_category");
  const [editing, setEditing] = useState<catalogs.CatalogItem | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const info = CATALOGS[catalog];

  const loadItems = useCallback(
    (token: string) => catalogs.listManagedCatalog(token, area, catalog),
    [area, catalog],
  );
  const items = useResource(loadItems, "No pudimos cargar el catálogo.");
  const loadParents = useCallback(
    (token: string) => catalogs.listCatalog(token, info.parent!),
    [info.parent],
  );
  const parents = useResource(
    info.parent ? loadParents : null,
    "No pudimos cargar los elementos superiores.",
  );
  const action = useAction();
  const parentName = (id: string | null) =>
    parents.data?.items.find((item) => item.id === id)?.label;

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const input = {
      label: String(data.get("label") ?? "").trim(),
      value: info.valueName ? text(data, "value") : undefined,
      sortOrder: Number(data.get("sortOrder") || 0),
      sourceName: text(data, "sourceName"),
      sourceUrl: text(data, "sourceUrl"),
      sourceUpdatedAt: text(data, "sourceUpdatedAt"),
    };
    setMessage(null);
    const saved = await action.run(
      (token) =>
        editing
          ? catalogs.updateCatalogItem(token, area, catalog, editing.id, input)
          : catalogs.createCatalogItem(token, area, catalog, {
              ...input,
              code: String(data.get("code") ?? "").trim(),
              ...(info.parent && { parentId: String(data.get("parentId")) }),
            }),
      "No se pudo guardar. Revise los datos y que el código no esté repetido.",
    );
    if (saved) {
      form.reset();
      setMessage(editing ? "Elemento actualizado." : "Elemento creado.");
      setEditing(null);
      await items.reload();
    }
  }

  async function toggle(item: catalogs.CatalogItem) {
    setMessage(null);
    const saved = await action.run(
      (token) =>
        catalogs.updateCatalogItem(token, area, catalog, item.id, {
          isActive: !item.isActive,
        }),
      "No se pudo cambiar el estado.",
    );
    if (saved) await items.reload();
  }

  return (
    <div className="phase-page dashboard-page">
      <header>
        <p className="phase-muted">
          {area === "admin" ? "Administración de SegurIA" : "SegurIA Business"}
        </p>
        <h1>Catálogos</h1>
        <p>
          {area === "admin"
            ? "Administre las listas globales que usa toda la plataforma."
            : "Administre las listas de su organización. Las listas globales de SegurIA ya están disponibles y no se editan aquí."}
        </p>
      </header>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {message && <Alert tone="success">{message}</Alert>}
      <Card>
        <label className="phase-filters">
          Catálogo
          <select
            value={catalog}
            aria-describedby="catalog-help"
            onChange={(event) => {
              setCatalog(event.target.value as catalogs.CatalogCode);
              setEditing(null);
              setMessage(null);
              action.setError(null);
            }}
          >
            {available.map((code) => (
              <option key={code} value={code}>
                {CATALOGS[code].label}
              </option>
            ))}
          </select>
        </label>
        <p id="catalog-help">{info.help}</p>
      </Card>
      <Card>
        <h2>{editing ? "Editar elemento" : "Agregar elemento"}</h2>
        <form
          key={`${catalog}-${editing?.id ?? "new"}`}
          className="phase-form"
          onSubmit={(event) => void save(event)}
        >
          {!editing && (
            <FormField
              label="Código"
              name="code"
              required
              maxLength={40}
              pattern="[A-Za-z0-9][A-Za-z0-9_.\-]*"
              placeholder={`Ejemplo: ${info.codeExample}`}
              hint="Identificador corto sin espacios ni tildes. No cambia después."
            />
          )}
          {info.parent && !editing && (
            <label>
              {info.parent === "province" ? "Provincia" : "Cantón"}
              <select name="parentId" required defaultValue="">
                <option value="" disabled>
                  Seleccione una opción
                </option>
                {parents.data?.items.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          <FormField
            label={info.labelName ?? "Nombre"}
            name="label"
            required
            maxLength={200}
            defaultValue={editing?.label}
            placeholder={`Ejemplo: ${info.labelExample}`}
          />
          {info.valueName && (
            <label>
              {info.valueName}
              <textarea
                name="value"
                required
                maxLength={2000}
                rows={3}
                defaultValue={editing?.value ?? ""}
              />
            </label>
          )}
          <FormField
            label="Orden"
            name="sortOrder"
            type="number"
            min={0}
            max={100000}
            defaultValue={editing?.sortOrder ?? 0}
            hint="Los números menores aparecen primero."
          />
          <FormField
            label="Fuente (opcional)"
            name="sourceName"
            maxLength={160}
            defaultValue={editing?.source?.name}
            placeholder="Ejemplo: documento interno aprobado"
            hint="Sin fuente, el dato se considera sin verificar."
          />
          <FormField
            label="Enlace de la fuente (opcional)"
            name="sourceUrl"
            type="url"
            maxLength={500}
            defaultValue={editing?.source?.url ?? ""}
            placeholder="https://"
          />
          <FormField
            label="Fecha de la fuente (opcional)"
            name="sourceUpdatedAt"
            type="date"
            defaultValue={editing?.source?.updatedAt ?? ""}
          />
          <div className="provider-form__actions">
            <Button type="submit" disabled={action.busy}>
              {editing ? "Guardar cambios" : "Agregar"}
            </Button>
            {editing && (
              <Button
                type="button"
                variant="secondary"
                onClick={() => setEditing(null)}
              >
                Cancelar edición
              </Button>
            )}
          </div>
        </form>
      </Card>
      <Card>
        <h2>{info.label}</h2>
        {!items.data ? (
          <LoadState
            error={items.error}
            label="Cargando catálogo"
            onRetry={() => void items.reload()}
          />
        ) : items.data.items.length === 0 ? (
          <p>
            Este catálogo está vacío. Agregue el primer elemento con el
            formulario.
          </p>
        ) : (
          <div className="dashboard-cards">
            {items.data.items.map((item) => (
              <article className="dashboard-info-card" key={item.id}>
                <h3>{item.label}</h3>
                <p>
                  <Badge tone={item.isActive ? "success" : "warning"}>
                    {item.isActive ? "Activo" : "Inactivo"}
                  </Badge>
                </p>
                {item.value && <p>{item.value}</p>}
                <p className="phase-muted">
                  Código {item.code} · orden {item.sortOrder}
                  {parentName(item.parentId) &&
                    ` · ${parentName(item.parentId)}`}
                </p>
                <p className="phase-muted">
                  {item.source
                    ? `Fuente: ${item.source.name}${item.source.updatedAt ? ` · ${formatDate(item.source.updatedAt)}` : ""}`
                    : "Sin fuente: dato sin verificar."}
                </p>
                <div className="provider-form__actions">
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label={`Editar ${item.label}`}
                    onClick={() => setEditing(item)}
                  >
                    Editar
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    aria-label={`${item.isActive ? "Desactivar" : "Reactivar"} ${item.label}`}
                    disabled={action.busy}
                    onClick={() => void toggle(item)}
                  >
                    {item.isActive ? "Desactivar" : "Reactivar"}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
