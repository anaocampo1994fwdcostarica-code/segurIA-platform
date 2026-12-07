// Inicio de cada portal (tarea 1.6). Solo estructura y orientación: sin datos simulados ni
// módulos de fases posteriores (pólizas, documentos, IA, reembolsos, finanzas).
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Alert, Button, Card, Spinner } from "../../components/design-system";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import type { UserOrganization } from "../../types/auth";

function PortalIntro({
  title,
  lead,
  upcoming,
  children,
}: {
  title: string;
  lead: string;
  upcoming: readonly string[];
  children?: ReactNode;
}) {
  const { user } = useAuth();
  return (
    <div className="private-portal">
      <Card className="private-portal__intro">
        <p className="private-portal__eyebrow">
          {user ? `Hola, ${user.fullName}` : "Bienvenido"}
        </p>
        <h1>{title}</h1>
        <p>{lead}</p>
        {children}
      </Card>
      <Card className="private-portal__upcoming">
        <h2>Próximas funciones</h2>
        <p>
          Estas secciones se habilitarán en las siguientes fases del proyecto.
        </p>
        <ul>
          {upcoming.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

export function InsuredHomePage() {
  return (
    <PortalIntro
      title="Su espacio de asegurado"
      lead="Aquí podrá organizar y comprender la información de sus seguros. Su información es privada: solo usted puede acceder a ella."
      upcoming={[
        "Seguimiento de reembolsos e indemnizaciones",
        "Finanzas de sus seguros",
        "Asistencia y proveedores",
      ]}
    >
      <p>
        <a href="/asegurado/polizas">Ir a Mis pólizas</a> ·{" "}
        <a href="/asegurado/documentos">Ir a Mis documentos</a>
      </p>
    </PortalIntro>
  );
}

type OrganizationState =
  | { status: "loading" }
  | { status: "ready"; organization: UserOrganization | null }
  | { status: "error"; message: string };

export function InsurerHomePage() {
  const { fetchIdentity } = useAuth();
  const [state, setState] = useState<OrganizationState>({ status: "loading" });
  const mounted = useRef(true);

  async function load() {
    setState({ status: "loading" });
    try {
      const identity = await fetchIdentity();
      if (mounted.current)
        setState({ status: "ready", organization: identity.organization });
    } catch (error) {
      if (!mounted.current || error instanceof StaleSessionError) return;
      setState({
        status: "error",
        message: describeApiError(
          error,
          "No pudimos cargar su aseguradora. Intente nuevamente.",
        ),
      });
    }
  }

  useEffect(() => {
    mounted.current = true;
    void Promise.resolve().then(() => load());
    return () => {
      mounted.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- una consulta al montar.
  }, []);

  return (
    <PortalIntro
      title="Portal de aseguradora"
      lead="Gestione la información institucional de su organización. No tiene acceso a pólizas, documentos ni datos privados de los asegurados."
      upcoming={[
        "Productos y condiciones institucionales",
        "Documentos institucionales",
        "Contactos de atención",
      ]}
    >
      {state.status === "loading" && (
        <div aria-live="polite">
          <Spinner label="Cargando su aseguradora" />
        </div>
      )}
      {state.status === "error" && (
        <div className="private-portal__error">
          <Alert tone="error">{state.message}</Alert>
          <Button type="button" variant="secondary" onClick={() => load()}>
            Reintentar
          </Button>
        </div>
      )}
      {state.status === "ready" &&
        (state.organization?.isActive ? (
          <p className="private-portal__organization">
            Aseguradora: <strong>{state.organization.name}</strong>
          </p>
        ) : (
          <Alert tone="warning">
            Su cuenta no está asociada a una aseguradora activa. Contacte al
            administrador de la plataforma.
          </Alert>
        ))}
    </PortalIntro>
  );
}

export function AdminHomePage() {
  return (
    <PortalIntro
      title="Administración de la plataforma"
      lead="Administre organizaciones aseguradoras y el acceso de sus gestores. La administración no incluye acceso al contenido privado de los asegurados."
      upcoming={[
        "Organizaciones aseguradoras",
        "Gestores y asignación de acceso",
        "Estado técnico de la plataforma",
      ]}
    />
  );
}
