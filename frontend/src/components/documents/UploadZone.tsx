import { useId, useRef, useState, type DragEvent } from "react";
import { Alert, Button } from "../design-system";
import type { UploadItem } from "./useUploadQueue";
import { formatSize, MAX_FILE_LABEL } from "./libraryFormat";

const STATUS_LABEL: Record<UploadItem["status"], string> = {
  ready: "Listo para subir",
  uploading: "Subiendo…",
  done: "Cargado",
  error: "No se cargó",
};

export default function UploadZone({
  items,
  running,
  onAdd,
  onRename,
  onRemove,
  onStart,
  onClearFinished,
}: {
  items: UploadItem[];
  running: boolean;
  onAdd: (files: File[]) => void;
  onRename: (id: string, name: string) => void;
  onRemove: (id: string) => void;
  onStart: () => void;
  onClearFinished: () => void;
}) {
  const inputId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const ready = items.filter((item) => item.status === "ready").length;
  const done = items.filter((item) => item.status === "done").length;
  const failed = items.filter((item) => item.status === "error").length;
  const total = items.filter((item) => item.status !== "error").length;

  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    onAdd(Array.from(event.dataTransfer.files));
  }

  return (
    <section className="dl-card dl-upload" aria-labelledby={`${inputId}-title`}>
      <h2 id={`${inputId}-title`}>Cargar documentos</h2>
      <div
        className={`dl-drop${dragging ? " dl-drop--active" : ""}`}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={drop}
      >
        <p>Arrastre sus archivos aquí o</p>
        <input
          ref={input}
          id={inputId}
          className="dl-visually-hidden"
          type="file"
          multiple
          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
          onChange={(event) => {
            onAdd(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <label htmlFor={inputId} className="dl-drop__button">
          Seleccionar archivos
        </label>
        <p className="dl-muted">
          PDF, JPG, JPEG o PNG · hasta {MAX_FILE_LABEL} por archivo
        </p>
      </div>

      {items.length > 0 && (
        <>
          <ul className="dl-queue" aria-label="Archivos por cargar">
            {items.map((item) => (
              <li
                key={item.id}
                className={`dl-queue__item dl-queue__item--${item.status}`}
              >
                <div className="dl-queue__field">
                  <label htmlFor={`${item.id}-name`}>Nombre visible</label>
                  <input
                    id={`${item.id}-name`}
                    type="text"
                    maxLength={120}
                    value={item.displayName}
                    disabled={item.status !== "ready"}
                    onChange={(event) => onRename(item.id, event.target.value)}
                  />
                  <p className="dl-muted">
                    {item.file.name} · {formatSize(item.file.size)}
                  </p>
                </div>
                <div className="dl-queue__state">
                  <span className="dl-queue__status">
                    {STATUS_LABEL[item.status]}
                  </span>
                  {item.message &&
                    item.status !== "uploading" &&
                    item.message !== "Cargado." && (
                      <p
                        className={
                          item.status === "error" ? "dl-error-text" : "dl-muted"
                        }
                        role={item.status === "error" ? "alert" : undefined}
                      >
                        {item.message}
                      </p>
                    )}
                  {item.status !== "uploading" && item.status !== "done" && (
                    <button
                      type="button"
                      className="dl-link-button"
                      onClick={() => onRemove(item.id)}
                      aria-label={`Quitar ${item.file.name} de la lista`}
                    >
                      Quitar
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
          {running && (
            <p className="dl-muted" role="status">
              Subiendo {Math.min(done + 1, total)} de {total} archivos…
            </p>
          )}
          {!running && done > 0 && ready === 0 && (
            <Alert tone={failed ? "warning" : "success"}>
              {done === 1
                ? "Se cargó 1 documento."
                : `Se cargaron ${done} documentos.`}
              {failed > 0 && " Revise los archivos que no se cargaron."}
            </Alert>
          )}
          <div className="dl-actions">
            {(running || ready > 0) && (
              <Button
                type="button"
                onClick={onStart}
                disabled={running || ready === 0}
                loading={running}
              >
                {ready === 1
                  ? "Confirmar nombre y subir"
                  : `Confirmar nombres y subir ${ready} archivos`}
              </Button>
            )}
            {done > 0 && !running && (
              <Button type="button" variant="ghost" onClick={onClearFinished}>
                Limpiar cargados
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
