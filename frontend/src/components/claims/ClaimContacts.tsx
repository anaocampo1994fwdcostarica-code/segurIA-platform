import type { EmailContact } from "../../services/claimsService";
import { isSafeEmail, safePhone } from "./claimRules";

/** Contactos de la aseguradora tal como están registrados; nunca se completan datos. */
export default function ClaimContacts({
  contacts,
  onUseEmail,
}: {
  contacts: EmailContact[];
  onUseEmail?: (email: string) => void;
}) {
  return (
    <ul className="claims-contacts">
      {contacts.map((contact, index) => (
        <li key={`${contact.email ?? contact.name ?? "contacto"}-${index}`}>
          <strong>{contact.name ?? contact.providerName ?? "Contacto"}</strong>
          {contact.role && <span>{contact.role}</span>}
          {contact.phone && (
            <span>
              Teléfono:{" "}
              <a href={`tel:${safePhone(contact.phone)}`}>{contact.phone}</a>
            </span>
          )}
          {contact.email && (
            <span>
              Correo:{" "}
              {isSafeEmail(contact.email) ? (
                <a href={`mailto:${contact.email.trim()}`}>{contact.email}</a>
              ) : (
                contact.email
              )}
            </span>
          )}
          {onUseEmail && contact.email && isSafeEmail(contact.email) && (
            <button
              type="button"
              className="claims-link-button"
              onClick={() => onUseEmail(contact.email as string)}
            >
              Usar este correo
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
