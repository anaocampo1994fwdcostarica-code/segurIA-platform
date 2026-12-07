import { Alert, Button, Spinner } from "../design-system";

/** Estado de carga o de error con reintento mientras no hay datos que mostrar. */
export default function LoadState({
  error,
  label,
  onRetry,
}: {
  error: string | null;
  label: string;
  onRetry: () => void;
}) {
  if (!error)
    return (
      <div className="ai-loading">
        <Spinner label={label} />
        <span aria-hidden="true">{label}…</span>
      </div>
    );
  return (
    <div className="private-portal__error">
      <Alert tone="error">{error}</Alert>
      <Button type="button" variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}
