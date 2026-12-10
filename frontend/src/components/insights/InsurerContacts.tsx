// HU-33: contactos de la aseguradora de la póliza del trámite. Provienen del directorio
// institucional, no del análisis con IA.
import type { InsurerContact } from "../../services/insightsService";
import { formatDate } from "../../utils/format";
import { Badge } from "../design-system";

export default function InsurerContacts({
  contacts,
}: {
  contacts: InsurerContact[];
}) {
  return (
    <section className="ai-stack" aria-label="Contactos de su aseguradora">
      <h3>Contactos de su aseguradora</h3>
      {contacts.length === 0 ? (
        <p>
          No hay contactos vigentes publicados para la aseguradora de esta
          póliza. Consulte los medios indicados en su póliza.
        </p>
      ) : (
        // Una red grande no se despliega entera: el titular la abre cuando la necesita.
        <details open={contacts.length <= 3}>
          <summary>Contactos publicados ({contacts.length})</summary>
          <ul>
            {contacts.map((contact) => (
              <li key={contact.id}>
                <strong>{contact.name}</strong>
                {contact.role && ` · ${contact.role}`} · {contact.providerName}
                {contact.dataOrigin === "synthetic" && (
                  <>
                    {" "}
                    <Badge tone="warning">Dato sintético de prueba</Badge>
                  </>
                )}
                <p>
                  {contact.phone && (
                    <>
                      Teléfono:{" "}
                      <a href={`tel:${contact.phone}`}>{contact.phone}</a>
                    </>
                  )}
                  {contact.phone && contact.email && " · "}
                  {contact.email && (
                    <>
                      Correo:{" "}
                      <a href={`mailto:${contact.email}`}>{contact.email}</a>
                    </>
                  )}
                </p>
                <p className="ds-note">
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
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}
