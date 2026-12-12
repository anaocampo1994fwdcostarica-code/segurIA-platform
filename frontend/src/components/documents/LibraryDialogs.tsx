import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Alert, Button } from "../design-system";
import ClaimDialog from "../claims/ClaimDialog";
import type { ClaimTracking } from "../../services/claimsService";
import {
  DOC_CATEGORIES,
  DOC_CATEGORY_LABELS,
  type DocCategory,
} from "../../types/documentLibrary";
import { claimLabel } from "./libraryFormat";

/** Devuelve un mensaje de error para mostrar dentro del diálogo, o null si todo salió bien. */
type Submit<T> = (value: T) => Promise<string | null>;

function DialogForm({
  title,
  description,
  confirmLabel,
  danger = false,
  disabled = false,
  onClose,
  onSubmit,
  children,
}: {
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  disabled?: boolean;
  onClose: () => void;
  onSubmit: () => Promise<string | null>;
  children?: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const message = await onSubmit();
    // Si salió bien, el padre cierra el diálogo; si no, se queda con el mensaje visible.
    setBusy(false);
    if (message) setError(message);
  }
  return (
    <ClaimDialog
      title={title}
      description={description}
      onClose={onClose}
      locked={busy}
    >
      <form className="dl-dialog-form" onSubmit={(event) => void submit(event)}>
        {children}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="claims-dialog__actions">
          <Button
            type="button"
            variant="secondary"
            onClick={onClose}
            disabled={busy}
          >
            Cancelar
          </Button>
          <Button
            type="submit"
            variant={danger ? "danger" : "primary"}
            loading={busy}
            disabled={disabled}
          >
            {confirmLabel}
          </Button>
        </div>
      </form>
    </ClaimDialog>
  );
}

export function RenameDialog({
  current,
  onClose,
  onSubmit,
}: {
  current: string;
  onClose: () => void;
  onSubmit: Submit<string>;
}) {
  const id = useId();
  const [name, setName] = useState(current);
  return (
    <DialogForm
      title="Renombrar documento"
      confirmLabel="Guardar nombre"
      onClose={onClose}
      onSubmit={() => onSubmit(name.trim())}
      disabled={!name.trim()}
    >
      <div className="dl-field">
        <label htmlFor={id}>Nombre visible</label>
        <input
          id={id}
          type="text"
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
    </DialogForm>
  );
}

export function CategoryDialog({
  current,
  onClose,
  onSubmit,
}: {
  current: DocCategory | null;
  onClose: () => void;
  onSubmit: Submit<DocCategory | null>;
}) {
  const id = useId();
  const [value, setValue] = useState<DocCategory | "">(current ?? "");
  return (
    <DialogForm
      title="Cambiar categoría"
      confirmLabel="Guardar categoría"
      onClose={onClose}
      onSubmit={() => onSubmit(value || null)}
    >
      <div className="dl-field">
        <label htmlFor={id}>Categoría</label>
        <select
          id={id}
          value={value}
          onChange={(event) => setValue(event.target.value as DocCategory | "")}
        >
          <option value="">Sin categoría</option>
          {DOC_CATEGORIES.filter((item) => item !== "consolidado").map(
            (item) => (
              <option key={item} value={item}>
                {DOC_CATEGORY_LABELS[item]}
              </option>
            ),
          )}
        </select>
      </div>
    </DialogForm>
  );
}

export function DeleteDialog({
  name,
  onClose,
  onSubmit,
}: {
  name: string;
  onClose: () => void;
  onSubmit: () => Promise<string | null>;
}) {
  return (
    <DialogForm
      title="Eliminar documento"
      description={`¿Eliminar «${name}» de su biblioteca? Esta acción no se puede deshacer.`}
      confirmLabel="Eliminar"
      danger
      onClose={onClose}
      onSubmit={onSubmit}
    />
  );
}

export function ConsolidateDialog({
  documents,
  pages,
  onClose,
  onSubmit,
}: {
  documents: number;
  pages: number;
  onClose: () => void;
  onSubmit: Submit<string>;
}) {
  const id = useId();
  const [name, setName] = useState("");
  return (
    <DialogForm
      title="Unificar en un solo PDF"
      description={`Se unirán ${documents} ${documents === 1 ? "documento" : "documentos"} con ${pages} ${pages === 1 ? "página" : "páginas"}. Sus originales no cambian.`}
      confirmLabel="Unificar"
      onClose={onClose}
      onSubmit={() => onSubmit(name.trim())}
    >
      <div className="dl-field">
        <label htmlFor={id}>Nombre del PDF unificado (opcional)</label>
        <input
          id={id}
          type="text"
          maxLength={120}
          value={name}
          placeholder="Por ejemplo: Expediente de reembolso"
          onChange={(event) => setName(event.target.value)}
        />
      </div>
    </DialogForm>
  );
}

export function AssociateDialog({
  names,
  claims,
  defaultClaimId,
  onClose,
  onSubmit,
}: {
  names: string[];
  claims: ClaimTracking[];
  defaultClaimId: string;
  onClose: () => void;
  onSubmit: Submit<string>;
}) {
  const id = useId();
  const [claimId, setClaimId] = useState(defaultClaimId);
  const summary =
    names.length === 1
      ? `«${names[0]}»`
      : `${names.length} documentos seleccionados`;
  return (
    <DialogForm
      title="Asociar a un reembolso"
      description={`Se asociará ${summary} al reembolso que elija.`}
      confirmLabel="Asociar"
      onClose={onClose}
      onSubmit={() => onSubmit(claimId)}
      disabled={!claimId}
    >
      {claims.length === 0 ? (
        <Alert tone="info">
          Aún no tiene reembolsos a los que asociar documentos.
        </Alert>
      ) : (
        <div className="dl-field">
          <label htmlFor={id}>Reembolso</label>
          <select
            id={id}
            value={claimId}
            onChange={(event) => setClaimId(event.target.value)}
          >
            <option value="">Elija un reembolso</option>
            {claims.map((claim) => (
              <option key={claim.id} value={claim.id}>
                {claimLabel(claim)}
              </option>
            ))}
          </select>
        </div>
      )}
    </DialogForm>
  );
}
