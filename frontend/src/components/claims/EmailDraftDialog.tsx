import { useCallback, useState } from "react";
import { Alert, Button, FormField } from "../design-system";
import * as claims from "../../services/claimsService";
import { useResource } from "../../hooks/useResource";
import LoadState from "../intelligence/LoadState";
import ClaimContacts from "./ClaimContacts";
import ClaimDialog from "./ClaimDialog";
import { TextAreaField } from "./ClaimField";
import { EMAIL, MAILTO_BODY_LIMIT, buildMailto } from "./claimRules";
import { NO_EXPEDIENT, useLatestExpedient } from "./useLatestExpedient";

function DraftForm({
  claim,
  draft,
}: {
  claim: claims.ClaimTracking;
  draft: claims.ClaimEmailDraft;
}) {
  const expedient = useLatestExpedient(claim.id, true);
  const [to, setTo] = useState(draft.recipient?.email ?? "");
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [copied, setCopied] = useState<string | null>(null);
  const valid = EMAIL.test(to.trim());
  const tooLong = body.length > MAILTO_BODY_LIMIT;
  const withEmail = draft.contacts.filter((contact) => contact.email);

  async function copy() {
    try {
      await navigator.clipboard.writeText(body);
      setCopied("Mensaje copiado.");
    } catch {
      setCopied("No pudimos copiar el mensaje. Selecciónelo y cópielo a mano.");
    }
  }

  return (
    <div className="claims-form claims-form--single">
      <Alert tone="warning" title="Abrir el correo no envía la solicitud">
        Abrir el correo no significa que la solicitud fue enviada. Adjunte usted
        el PDF y envíe el mensaje desde su propio correo. Después pulse
        «Registrar envío».
      </Alert>
      {draft.recipient ? (
        <p className="claims-fine">
          Destinatario registrado:{" "}
          {draft.recipient.name ?? "Contacto de reembolsos"}
          {draft.recipient.role ? ` (${draft.recipient.role})` : ""}.
        </p>
      ) : (
        <div className="claims-callout">
          <p>
            Su aseguradora aún no tiene registrado un contacto oficial de
            reembolsos en SegurIA.
            {withEmail.length > 0
              ? " Estos son los contactos disponibles:"
              : " Escriba el correo que su aseguradora le indicó."}
          </p>
          {draft.contacts.length > 0 && (
            <ClaimContacts contacts={draft.contacts} onUseEmail={setTo} />
          )}
        </div>
      )}
      <FormField
        label="Destinatario"
        type="email"
        autoComplete="off"
        placeholder="correo@aseguradora.com"
        error={to.trim() && !valid ? "Ingrese un correo válido." : undefined}
        value={to}
        onChange={(event) => setTo(event.target.value)}
      />
      <FormField
        label="Asunto"
        maxLength={200}
        value={subject}
        onChange={(event) => setSubject(event.target.value)}
      />
      <TextAreaField
        label="Mensaje"
        rows={9}
        value={body}
        hint={
          tooLong
            ? `El mensaje supera los ${MAILTO_BODY_LIMIT} caracteres: al abrir el correo se recortará. Use «Copiar mensaje completo» y péguelo en su correo.`
            : undefined
        }
        onChange={(event) => setBody(event.target.value)}
      />
      <div className="claims-dialog__section">
        <Button
          type="button"
          variant="secondary"
          disabled={!expedient.latest || expedient.busy}
          loading={expedient.busy}
          onClick={() => void expedient.download()}
        >
          Descargar expediente consolidado
        </Button>
        {expedient.loading && (
          <p className="claims-fine">Buscando el expediente…</p>
        )}
        {!expedient.loading && !expedient.latest && !expedient.loadError && (
          <p className="claims-fine">{NO_EXPEDIENT}</p>
        )}
        {expedient.loadError && (
          <p className="claims-fine" role="alert">
            {expedient.loadError}
          </p>
        )}
        {expedient.downloadError && (
          <p className="claims-fine" role="alert">
            {expedient.downloadError}
          </p>
        )}
      </div>
      <div className="claims-dialog__actions">
        <Button type="button" variant="ghost" onClick={() => void copy()}>
          Copiar mensaje completo
        </Button>
        {valid ? (
          <a
            className="ds-button ds-button--primary ds-button--md claims-linkbutton"
            href={buildMailto(to, subject, body)}
          >
            Abrir correo electrónico
          </a>
        ) : (
          <Button type="button" disabled aria-describedby="claims-mail-hint">
            Abrir correo electrónico
          </Button>
        )}
      </div>
      {!valid && (
        <p id="claims-mail-hint" className="claims-fine">
          Escriba un correo de destinatario válido para abrir el mensaje.
        </p>
      )}
      <p className="claims-fine" role="status">
        {copied}
      </p>
    </div>
  );
}

export default function EmailDraftDialog({
  claim,
  onClose,
}: {
  claim: claims.ClaimTracking;
  onClose: () => void;
}) {
  const load = useCallback(
    (token: string) => claims.getClaimEmailDraft(token, claim.id),
    [claim.id],
  );
  const resource = useResource(
    load,
    "No pudimos preparar el borrador del correo.",
  );
  return (
    <ClaimDialog
      title="Preparar correo de reembolso"
      description="Revise y ajuste el mensaje. SegurIA no envía correos: usted lo envía desde su propio correo."
      onClose={onClose}
      wide
    >
      {resource.data ? (
        <DraftForm claim={claim} draft={resource.data.draft} />
      ) : (
        <LoadState
          error={resource.error}
          label="Preparando el borrador"
          onRetry={() => void resource.reload()}
        />
      )}
    </ClaimDialog>
  );
}
