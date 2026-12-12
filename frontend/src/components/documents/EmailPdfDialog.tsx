import { useId, useState } from "react";
import { Alert, Button, FormField } from "../design-system";
import ClaimContacts from "../claims/ClaimContacts";
import ClaimDialog from "../claims/ClaimDialog";
import { SelectField, TextAreaField } from "../claims/ClaimField";
import {
  MAILTO_BODY_LIMIT,
  buildMailto,
  isSafeEmail,
} from "../claims/claimRules";
import { useResource } from "../../hooks/useResource";
import { getProviders } from "../../services/assistanceService";
import type { LibraryDocument } from "../../types/documentLibrary";
import { documentName, pdfFilename } from "./libraryFormat";

const DEFAULT_SUBJECT = "Solicitud de reembolso";
const DEFAULT_MESSAGE =
  "Estimados señores: Adjunto la documentación correspondiente a mi solicitud de reembolso por atención médica. Agradezco confirmar la recepción de los documentos e indicar el número de seguimiento asignado a mi solicitud. Saludos cordiales.";
const OTHER = "other";

const loadProviders = (token: string) => getProviders(token);

/**
 * Prepara un correo para el programa de la persona (mailto). SegurIA no envía nada ni adjunta el
 * PDF, y nunca inventa destinatarios: solo ofrece contactos publicados por la aseguradora.
 */
export default function EmailPdfDialog({
  doc,
  onDownload,
  onClose,
}: {
  doc: LibraryDocument;
  /** Devuelve el mensaje de error o null si la descarga comenzó. */
  onDownload: (filename: string) => Promise<string | null>;
  onClose: () => void;
}) {
  const hintId = useId();
  const resource = useResource(
    loadProviders,
    "No pudimos consultar los contactos.",
  );
  const providers = resource.data?.providers ?? [];
  const insurers = [
    ...new Map(
      providers
        .filter((provider) => provider.organizationName)
        .map((provider) => [
          provider.organizationId,
          provider.organizationName as string,
        ]),
    ),
  ];

  const [choice, setChoice] = useState<string | null>(null);
  const [insurerText, setInsurerText] = useState("");
  const [to, setTo] = useState("");
  // Un destinatario tomado de un contacto no debe sobrevivir a un cambio de aseguradora.
  const [fromContact, setFromContact] = useState(false);
  const [subject, setSubject] = useState(DEFAULT_SUBJECT);
  const [body, setBody] = useState(DEFAULT_MESSAGE);
  const [filename, setFilename] = useState(pdfFilename(documentName(doc)));
  const [downloading, setDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  // Si ya escribió la aseguradora antes de llegar los contactos, se conserva lo escrito.
  const selected = choice ?? (insurerText ? OTHER : "");
  const contactsOf = (organizationId: string) =>
    providers
      .filter((provider) => provider.organizationId === organizationId)
      .flatMap((provider) =>
        provider.contacts
          .filter((contact) => contact.email && isSafeEmail(contact.email))
          .map(({ name, role, phone, email }) => ({
            name,
            role,
            phone,
            email,
            providerName: provider.name,
          })),
      );
  const contacts = contactsOf(selected);
  const valid = isSafeEmail(to);
  const tooLong = encodeURIComponent(body).length > MAILTO_BODY_LIMIT;

  function chooseInsurer(value: string) {
    setChoice(value);
    if (to.trim() && !fromContact) return;
    // Solo se completa con un contacto de reembolsos de la aseguradora elegida.
    const official = contactsOf(value).find((contact) =>
      /reembols/i.test(contact.role ?? ""),
    );
    setTo(official?.email?.trim() ?? "");
    setFromContact(Boolean(official));
  }

  async function download() {
    setDownloading(true);
    setDownloadError(null);
    const name = pdfFilename(filename.trim() || documentName(doc));
    setDownloadError(await onDownload(name));
    setDownloading(false);
  }

  return (
    <ClaimDialog
      title="Enviar por correo"
      description="Usted envía el mensaje desde su propio correo. SegurIA no envía correos ni confirma su recepción."
      onClose={onClose}
      wide
    >
      <div className="claims-form claims-form--single">
        <Alert tone="warning" title="El correo no adjunta el PDF">
          Descargue el PDF y adjúntelo usted al mensaje antes de enviarlo.
        </Alert>

        {insurers.length > 0 && (
          <SelectField
            label="Aseguradora"
            value={selected}
            onChange={(event) => chooseInsurer(event.target.value)}
          >
            <option value="">Elija su aseguradora</option>
            {insurers.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
            <option value={OTHER}>Otra (la escribo)</option>
          </SelectField>
        )}
        {(insurers.length === 0 || selected === OTHER) && (
          <FormField
            label={insurers.length ? "Nombre de la aseguradora" : "Aseguradora"}
            type="text"
            maxLength={120}
            value={insurerText}
            onChange={(event) => setInsurerText(event.target.value)}
          />
        )}

        {!resource.data && !resource.error && (
          <p className="claims-fine" role="status">
            Buscando contactos publicados…
          </p>
        )}
        {resource.error && (
          <p className="claims-fine" role="status">
            No pudimos consultar los contactos. Escriba el correo a mano.
          </p>
        )}
        {resource.data && insurers.length === 0 && (
          <p className="claims-fine">
            No hay contactos publicados. Escriba el correo que su aseguradora le
            indicó.
          </p>
        )}
        {contacts.length > 0 && (
          <div className="claims-callout">
            <p>Contactos publicados por la aseguradora:</p>
            <ClaimContacts
              contacts={contacts}
              onUseEmail={(email) => {
                setTo(email.trim());
                setFromContact(true);
              }}
            />
          </div>
        )}

        <FormField
          label="Correo del destinatario"
          type="email"
          autoComplete="off"
          placeholder="correo@aseguradora.com"
          error={to.trim() && !valid ? "Ingrese un correo válido." : undefined}
          value={to}
          onChange={(event) => {
            setTo(event.target.value);
            setFromContact(false);
          }}
        />
        <FormField
          label="Asunto"
          type="text"
          maxLength={200}
          placeholder="Solicitud de reembolso – Consulta de psicología"
          value={subject}
          onChange={(event) => setSubject(event.target.value)}
        />
        <TextAreaField
          label="Mensaje"
          rows={6}
          value={body}
          hint={
            tooLong
              ? "El mensaje es demasiado largo y se recortará al abrir el correo."
              : undefined
          }
          onChange={(event) => setBody(event.target.value)}
        />
        <FormField
          label="Nombre del PDF"
          type="text"
          maxLength={116}
          hint="Con este nombre se descargará el archivo que debe adjuntar."
          value={filename}
          onChange={(event) => setFilename(event.target.value)}
        />
        {downloadError && <Alert tone="error">{downloadError}</Alert>}

        <div className="claims-dialog__actions">
          <Button
            type="button"
            variant="secondary"
            loading={downloading}
            onClick={() => void download()}
          >
            Descargar PDF
          </Button>
          {valid ? (
            <a
              className="ds-button ds-button--primary ds-button--md claims-linkbutton"
              href={buildMailto(to, subject, body)}
            >
              Abrir correo electrónico
            </a>
          ) : (
            <Button type="button" disabled aria-describedby={hintId}>
              Abrir correo electrónico
            </Button>
          )}
        </div>
        {!valid && (
          <p id={hintId} className="claims-fine">
            Escriba un correo de destinatario válido para abrir el mensaje.
          </p>
        )}
      </div>
    </ClaimDialog>
  );
}
