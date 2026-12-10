import {
  useEffect,
  useId,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import {
  formatFileSize,
  MAX_PDF_LABEL,
  MAX_PDF_TECHNICAL,
  validatePdfFile,
} from "./pdfFile";
import { openPdf } from "./pdfEngine";

export type PdfPickerStatus = "idle" | "saving" | "saved";

interface PdfFilePickerProps {
  name?: string;
  label?: string;
  required?: boolean;
  /** Estado de la acción de guardado del formulario; se anuncia en una región aria-live. */
  status?: PdfPickerStatus;
  /** Notifica el archivo válido elegido (o null al quitarlo o rechazarlo). */
  onFileChange?: (file: File | null) => void;
  showPageCount?: boolean;
}

/** Selector accesible de PDF con arrastrar y soltar; el backend sigue siendo la autoridad. */
export default function PdfFilePicker({
  name = "file",
  label = "Documento PDF",
  required = false,
  status = "idle",
  onFileChange,
  showPageCount = false,
}: PdfFilePickerProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [pageCount, setPageCount] = useState<{
    file: File;
    count: number;
  } | null>(null);
  const notify = useRef(onFileChange);
  useEffect(() => {
    notify.current = onFileChange;
  }, [onFileChange]);

  useEffect(() => {
    const form = input.current?.form;
    if (!form) return;
    const reset = () => {
      setFile(null);
      setError(null);
    };
    form.addEventListener("reset", reset);
    return () => form.removeEventListener("reset", reset);
  }, []);

  useEffect(() => {
    let active = true;
    if (showPageCount && file && typeof file.arrayBuffer === "function") {
      void file
        .arrayBuffer()
        .then((buffer) => openPdf(new Uint8Array(buffer)))
        .then(async (pdf) => {
          if (active) setPageCount({ file, count: pdf.numPages });
          await pdf.destroy();
        })
        .catch(() => {
          if (active) setPageCount(null);
        });
    }
    return () => {
      active = false;
    };
  }, [file, showPageCount]);

  function update(next: File | null, message: string | null) {
    setFile(next);
    setError(message);
    notify.current?.(next);
  }
  function accept(candidate?: File) {
    if (!candidate) return;
    const problem = validatePdfFile(candidate);
    if (problem) {
      if (input.current) input.current.value = "";
      update(null, problem);
    } else update(candidate, null);
  }
  function drop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files[0];
    if (!dropped || !input.current) return;
    try {
      const transfer = new DataTransfer();
      transfer.items.add(dropped);
      input.current.files = transfer.files;
    } catch {
      // Sin DataTransfer editable: se valida igualmente, pero el formulario no recibiría el archivo.
    }
    accept(dropped);
  }
  function open() {
    input.current?.click();
  }
  function zoneKey(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      open();
    }
  }
  function clear() {
    if (input.current) input.current.value = "";
    update(null, null);
  }

  const describedBy = `${id}-help${error ? ` ${id}-error` : ""}`;
  return (
    <div className="pdf-picker">
      <span id={`${id}-label`} className="pdf-picker__label">
        {label}
      </span>
      <input
        ref={input}
        className="pdf-picker__input"
        name={name}
        type="file"
        tabIndex={-1}
        accept="application/pdf,.pdf"
        aria-labelledby={`${id}-label`}
        required={required}
        onChange={(event) => accept(event.currentTarget.files?.[0])}
      />
      {file ? (
        <div className="pdf-picker__selected">
          <span className="pdf-picker__icon" aria-hidden="true">
            PDF
          </span>
          <span className="pdf-picker__copy">
            <strong className="pdf-picker__name" title={file.name}>
              {file.name}
            </strong>
            <span>{formatFileSize(file.size)}</span>
          </span>
          <span className="pdf-picker__actions">
            <button
              className="pdf-picker__action"
              type="button"
              onClick={open}
              aria-label={`Sustituir archivo: ${file.name}`}
            >
              Sustituir
            </button>
            <button
              className="pdf-picker__action"
              type="button"
              onClick={clear}
              aria-label={`Quitar archivo: ${file.name}`}
            >
              Quitar
            </button>
          </span>
        </div>
      ) : (
        <div
          className={`pdf-picker__zone${dragging ? " pdf-picker__zone--drag" : ""}`}
          role="button"
          tabIndex={0}
          aria-label={`Seleccionar archivo para ${label}`}
          aria-describedby={describedBy}
          onClick={open}
          onKeyDown={zoneKey}
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={drop}
        >
          <span className="pdf-picker__icon" aria-hidden="true">
            PDF
          </span>
          <span className="pdf-picker__copy">
            <strong>Arrastre su PDF aquí</strong>
            <span>o seleccione un archivo de su equipo</span>
          </span>
          <span className="pdf-picker__button" aria-hidden="true">
            Seleccionar archivo
          </span>
        </div>
      )}
      <p
        id={`${id}-help`}
        className="pdf-picker__help"
        title={`Límite técnico: ${MAX_PDF_TECHNICAL}`}
      >
        Solo PDF · Tamaño máximo: {MAX_PDF_LABEL}
      </p>
      {error && (
        <p id={`${id}-error`} className="pdf-picker__error" role="alert">
          {error}
        </p>
      )}
      {showPageCount && file && pageCount?.file === file && (
        <p className="pdf-picker__help" role="status">
          {pageCount.count} {pageCount.count === 1 ? "página" : "páginas"}
        </p>
      )}
      <p className="pdf-picker__status" role="status" aria-live="polite">
        {status === "saving" && "Guardando…"}
        {status === "saved" && "Documento guardado"}
      </p>
    </div>
  );
}
