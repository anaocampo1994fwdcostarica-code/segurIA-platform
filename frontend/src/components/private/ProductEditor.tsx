// Edición de un producto institucional: nombre, categoría del catálogo y estado.
// El tipo y el código no se editan porque las pólizas y condiciones dependen de ellos.
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Alert, Button, FormField } from "../design-system";
import { useAction } from "../../hooks/useAction";
import * as insurance from "../../services/insuranceService";
import type { CatalogItem } from "../../services/catalogService";

interface Props {
  product: insurance.InsuranceProductSummary;
  categories: CatalogItem[] | undefined;
  categoriesError: string | null;
  onRetryCategories: () => void;
  onSaved: () => void;
}

export default function ProductEditor(props: Props) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  useEffect(() => {
    if (!open && restoreFocus.current) {
      restoreFocus.current = false;
      trigger.current?.focus();
    }
  }, [open]);

  function close(changed: boolean) {
    restoreFocus.current = true;
    setOpen(false);
    setSaved(changed);
    if (changed) props.onSaved();
  }

  return open ? (
    <ProductEditForm {...props} onClose={close} />
  ) : (
    <div className="ai-stack">
      <div className="insurance-actions">
        <button
          ref={trigger}
          type="button"
          className="ds-button ds-button--secondary ds-button--sm"
          aria-label={`Editar ${props.product.name}`}
          onClick={() => {
            setSaved(false);
            setOpen(true);
          }}
        >
          Editar producto
        </button>
      </div>
      {saved && <Alert tone="success">Producto actualizado.</Alert>}
    </div>
  );
}

function ProductEditForm({
  product,
  categories,
  categoriesError,
  onRetryCategories,
  onClose,
}: Props & { onClose: (changed: boolean) => void }) {
  const currentCategory = product.category?.id ?? "";
  const [name, setName] = useState(product.name);
  const [categoryId, setCategoryId] = useState(currentCategory);
  const [isActive, setIsActive] = useState(product.isActive);
  const [nameError, setNameError] = useState<string>();
  const [confirming, setConfirming] = useState(false);
  const action = useAction();
  const heading = useRef<HTMLHeadingElement>(null);
  const confirmation = useRef<HTMLDivElement>(null);
  const titleId = `edit-product-${product.id}`;

  useEffect(() => {
    heading.current?.focus();
  }, []);
  useEffect(() => {
    if (confirming) confirmation.current?.focus();
  }, [confirming]);

  // La categoría asignada puede estar desactivada y no venir en el catálogo.
  const missingCurrent =
    product.category &&
    !categories?.some((item) => item.id === product.category?.id)
      ? product.category
      : null;

  async function save() {
    const trimmed = name.trim();
    const changes: insurance.InsuranceProductUpdate = {
      ...(trimmed !== product.name && { name: trimmed }),
      ...(categoryId !== currentCategory && {
        categoryItemId: categoryId || null,
      }),
      ...(isActive !== product.isActive && { isActive }),
    };
    if (Object.keys(changes).length === 0) return onClose(false);
    const ok = await action.run(
      (token) => insurance.updateInsuranceProduct(product.id, changes, token),
      "No pudimos guardar los cambios. Revise el nombre y la categoría e intente de nuevo.",
    );
    if (ok) onClose(true);
    else setConfirming(false);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (name.trim().length < 2) {
      setNameError("Escriba al menos 2 caracteres.");
      return;
    }
    setNameError(undefined);
    if (product.isActive && !isActive) setConfirming(true);
    else void save();
  }

  return (
    <form
      className="ai-stack"
      aria-labelledby={titleId}
      onSubmit={submit}
      noValidate
    >
      <h4 id={titleId} ref={heading} tabIndex={-1}>
        Editar producto
      </h4>
      <p className="ds-note">
        El tipo de seguro y el código ({product.productCode}) no se pueden
        cambiar.
      </p>
      <div className="insurance-form">
        <FormField
          label="Nuevo nombre"
          value={name}
          maxLength={150}
          required
          error={nameError}
          onChange={(event) => setName(event.target.value)}
        />
        <label>
          Nueva categoría
          <select
            value={categoryId}
            disabled={!categories}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Sin categoría</option>
            {missingCurrent && (
              <option value={missingCurrent.id}>
                {missingCurrent.label} (asignada actualmente)
              </option>
            )}
            {categories?.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {!categories &&
        (categoriesError ? (
          <>
            <Alert tone="warning">{categoriesError}</Alert>
            <Button type="button" variant="ghost" onClick={onRetryCategories}>
              Reintentar categorías
            </Button>
          </>
        ) : (
          <p role="status">Cargando categorías…</p>
        ))}
      <label className="verification-check">
        <input
          type="checkbox"
          checked={isActive}
          onChange={(event) => {
            setIsActive(event.target.checked);
            setConfirming(false);
          }}
        />{" "}
        Producto activo
      </label>
      {action.error && <Alert tone="error">{action.error}</Alert>}
      {confirming ? (
        <div
          ref={confirmation}
          tabIndex={-1}
          role="group"
          aria-label="Confirmar desactivación"
          className="ai-stack"
        >
          <Alert tone="warning">
            Al desactivar «{product.name}» dejará de ofrecerse a los asegurados
            y no podrá agregar ni publicar condiciones hasta reactivarlo.
          </Alert>
          <div className="insurance-actions">
            <Button
              type="button"
              variant="danger"
              loading={action.busy}
              onClick={() => void save()}
            >
              Sí, desactivar
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={action.busy}
              onClick={() => setConfirming(false)}
            >
              Volver
            </Button>
          </div>
        </div>
      ) : (
        <div className="insurance-actions">
          <Button type="submit" loading={action.busy}>
            Guardar cambios
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={action.busy}
            onClick={() => onClose(false)}
          >
            Cancelar
          </Button>
        </div>
      )}
    </form>
  );
}
