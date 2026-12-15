import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as insurance from "../../services/insuranceService";
import { localIsoDate } from "../../utils/format";

export default function BenefitUsageTracker({
  policyId,
  benefit,
}: {
  policyId: string;
  benefit: Pick<insurance.ContractBenefit, "id" | "unit">;
}) {
  const { authorized } = useAuth();
  const [usages, setUsages] = useState<insurance.BenefitUsage[]>([]);
  const [editing, setEditing] = useState<string | null>(null);
  const [usedOn, setUsedOn] = useState(localIsoDate());
  const [quantity, setQuantity] = useState("1");
  const [amountPaid, setAmountPaid] = useState("");
  const [currency, setCurrency] = useState<"CRC" | "USD">("CRC");
  const [provider, setProvider] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const clientKey = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    const result = await authorized((token) =>
      insurance.listBenefitUsages(policyId, benefit.id, token),
    );
    setUsages(result.usages);
  }, [authorized, policyId, benefit.id]);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(async () => {
      if (!active) return;
      setLoading(true);
      try {
        await reload();
      } catch (cause) {
        if (active && !(cause instanceof StaleSessionError))
          setError(
            describeApiError(cause, "No pudimos cargar los usos registrados."),
          );
      } finally {
        if (active) setLoading(false);
      }
    });
    return () => {
      active = false;
    };
  }, [reload]);
  const reset = () => {
    clientKey.current = null;
    setEditing(null);
    setUsedOn(localIsoDate());
    setQuantity("1");
    setAmountPaid("");
    setCurrency("CRC");
    setProvider("");
    setNotes("");
  };
  const edit = (usage: insurance.BenefitUsage) => {
    setEditing(usage.id);
    setUsedOn(usage.usedOn);
    setQuantity(usage.quantity);
    setAmountPaid(usage.amountPaid ?? "");
    setCurrency(usage.currency ?? "CRC");
    setProvider(usage.provider ?? "");
    setNotes(usage.notes ?? "");
  };
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const input: insurance.BenefitUsageInput = {
      usedOn,
      quantity,
      ...(amountPaid && { amountPaid, currency }),
      ...(provider && { provider }),
      ...(notes && { notes }),
    };
    try {
      if (editing)
        await authorized((token) =>
          insurance.updateBenefitUsage(
            policyId,
            benefit.id,
            editing,
            input,
            token,
          ),
        );
      else {
        const key = clientKey.current ?? crypto.randomUUID();
        clientKey.current = key;
        await authorized((token) =>
          insurance.createBenefitUsage(
            policyId,
            benefit.id,
            { ...input, clientKey: key },
            token,
          ),
        );
      }
      reset();
      await reload();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, "No pudimos guardar este uso."));
    } finally {
      setBusy(false);
    }
  }
  async function remove(usageId: string) {
    setBusy(true);
    setError(null);
    try {
      await authorized((token) =>
        insurance.deleteBenefitUsage(policyId, benefit.id, usageId, token),
      );
      await reload();
      if (editing === usageId) reset();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, "No pudimos eliminar este uso."));
    } finally {
      setBusy(false);
    }
  }
  const total = usages.reduce((sum, usage) => sum + Number(usage.quantity), 0);
  return (
    <section className="benefits-tracker" aria-label="Seguimiento personal">
      <h3>¿Cuánto he utilizado?</h3>
      <p>
        El seguimiento corresponde a los usos que usted ha registrado. El saldo
        oficial debe confirmarse con su aseguradora.
      </p>
      {loading && <p role="status">Cargando usos registrados…</p>}
      {error && <p role="alert">{error}</p>}
      {!loading && (
        <>
          <p>
            {usages.length
              ? `${total} ${benefit.unit ?? "unidades"} registradas`
              : "Consumo no confirmado"}
            . Disponibilidad no confirmada.
          </p>
          <ul>
            {usages.map((usage) => (
              <li key={usage.id}>
                {usage.usedOn} · {usage.quantity} {benefit.unit ?? "unidades"}
                {usage.amountPaid && ` · ${usage.amountPaid} ${usage.currency}`}
                {usage.provider && ` · ${usage.provider}`}
                <div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => edit(usage)}
                  >
                    Corregir
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void remove(usage.id)}
                  >
                    Eliminar
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <form onSubmit={(event) => void save(event)}>
            <h4>
              {editing ? "Corregir uso registrado" : "Registrar utilización"}
            </h4>
            <label>
              Fecha de utilización
              <input
                type="date"
                required
                value={usedOn}
                onChange={(event) => setUsedOn(event.target.value)}
              />
            </label>
            <label>
              Cantidad utilizada
              <input
                type="number"
                min="0.01"
                step="0.01"
                required
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </label>
            <label>
              Monto pagado (opcional)
              <input
                type="number"
                min="0"
                step="0.01"
                value={amountPaid}
                onChange={(event) => setAmountPaid(event.target.value)}
              />
            </label>
            {amountPaid && (
              <label>
                Moneda
                <select
                  value={currency}
                  onChange={(event) =>
                    setCurrency(event.target.value as "CRC" | "USD")
                  }
                >
                  <option value="CRC">CRC</option>
                  <option value="USD">USD</option>
                </select>
              </label>
            )}
            <label>
              Proveedor (opcional)
              <input
                maxLength={160}
                value={provider}
                onChange={(event) => setProvider(event.target.value)}
              />
            </label>
            <label>
              Observaciones (opcional)
              <textarea
                maxLength={1000}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
            <button type="submit" disabled={busy}>
              {editing ? "Guardar corrección" : "Registrar uso"}
            </button>
            {editing && (
              <button type="button" onClick={reset}>
                Cancelar
              </button>
            )}
          </form>
        </>
      )}
    </section>
  );
}
