// Formulario, condiciones y resultado de Estimar costos para una póliza ya leída.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as costs from "../../services/costService";
import type {
  CostCalculationInput,
  CostHistory,
  CostInput,
  CostRecord,
  CostResolution,
  CostSetup,
  Modality,
} from "../../services/costService";
import { localIsoDate } from "../../utils/format";
import CostConditions from "./CostConditions";
import CostHistoryList from "./CostHistoryList";
import CostResult from "./CostResult";
import MissingInfo from "./MissingInfo";
import { money, normalizeMoney } from "./costFormat";

/** La póliza no permite armar el formulario: se dice por qué y qué puede hacer la persona. */
function SetupProblem({ setup }: { setup: CostSetup }) {
  const { policyId, versionId } = setup;
  const analysis = `/asegurado/polizas/${policyId}/analisis?versionId=${encodeURIComponent(versionId)}`;
  const status = setup.analysis.status;
  return (
    <div className="cost-card cost-missing" role="status">
      <h2>
        {setup.readable
          ? "No encontramos servicios en su póliza"
          : "No pudimos leer el texto de su póliza"}
      </h2>
      <p>
        {setup.readable
          ? "El documento no trae una tabla de beneficios que podamos leer, por lo que no se puede elegir un servicio ni estimar su costo. Que no aparezca no significa que no esté cubierto: confírmelo con su aseguradora."
          : "El documento no tiene texto que podamos leer (por ejemplo, está escaneado), así que no hay condiciones para calcular."}
      </p>
      <p className="cost-fine">
        {status === "not_started" && "Esta póliza aún no se ha analizado. "}
        {status === "needs_review" &&
          "El análisis de esta póliza está pendiente de confirmación (es opcional). "}
        {status === "failed" &&
          "El último análisis de esta póliza no se completó. "}
      </p>
      <div className="cost-missing__actions">
        <Link to={analysis}>Revisar en Analizar mi póliza</Link>
        <Link
          to={`/asegurado/beneficios?policyId=${encodeURIComponent(policyId)}&versionId=${encodeURIComponent(versionId)}`}
        >
          Ver Mis beneficios
        </Link>
      </div>
    </div>
  );
}

export default function CostWorkspace({
  setup,
  initialServiceKey = "",
  onCalculated,
  renderExplanation,
}: {
  setup: CostSetup;
  initialServiceKey?: string;
  onCalculated?: () => void;
  renderExplanation?: (calculationId: string) => ReactNode;
}) {
  const { authorized } = useAuth();
  const { policyId, versionId } = setup;
  const services = setup.services.filter((item) => !item.optional).length
    ? setup.services.filter((item) => !item.optional)
    : setup.services;
  const [serviceKey, setServiceKey] = useState(
    services.find((item) => item.key === initialServiceKey)?.key ??
      services[0]?.key ??
      "",
  );
  const [date, setDate] = useState(localIsoDate());
  const [modality, setModality] = useState<Modality>("in");
  const [amount, setAmount] = useState("");
  const [tariff, setTariff] = useState("");
  const [deductible, setDeductible] = useState("");
  const [assume, setAssume] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const [resolution, setResolution] = useState<CostResolution | null>(null);
  const [record, setRecord] = useState<CostRecord | null>(null);
  const [history, setHistory] = useState<CostHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const adjustRef = useRef<HTMLDivElement>(null);
  const currency = resolution?.currency ?? setup.currency;

  const tariffValue = tariff.trim() ? normalizeMoney(tariff) : undefined;
  const deductibleValue = deductible.trim()
    ? normalizeMoney(deductible)
    : undefined;
  const optionalInputs = (): Partial<CostInput> => ({
    ...(tariffValue && { recognizedTariff: tariffValue }),
    ...(deductibleValue !== undefined &&
      deductibleValue !== null && { deductiblePending: deductibleValue }),
    ...(assume && { assumeBilledAsRecognized: true }),
  });
  const inputKey = JSON.stringify([
    serviceKey,
    date,
    modality,
    tariffValue,
    deductibleValue,
    assume,
  ]);

  const loadHistory = useCallback(async () => {
    try {
      setHistory(
        await authorized((token) => costs.getCostHistory(token, policyId)),
      );
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setHistory({ calculated: [], incomplete: [] });
    }
  }, [authorized, policyId]);
  useEffect(() => {
    void Promise.resolve().then(loadHistory);
  }, [loadHistory]);

  // Las condiciones dependen del servicio, la modalidad y lo que la persona ajuste; no del monto.
  useEffect(() => {
    if (!serviceKey) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void authorized((token) =>
        costs.getCostConditions(token, policyId, {
          versionId,
          serviceKey,
          serviceDate: date,
          modality,
          ...(tariffValue && { recognizedTariff: tariffValue }),
          ...(deductibleValue !== undefined &&
            deductibleValue !== null && { deductiblePending: deductibleValue }),
          ...(assume && { assumeBilledAsRecognized: true }),
        }),
      )
        .then((result) => {
          if (!cancelled) setResolution(result);
        })
        .catch((cause) => {
          if (!cancelled && !(cause instanceof StaleSessionError))
            setError(
              describeApiError(
                cause,
                "No pudimos leer las condiciones de su póliza.",
              ),
            );
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // inputKey resume los valores normalizados de entrada.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authorized, policyId, versionId, inputKey]);

  // Un resultado anterior no se mantiene si cambian los datos que lo originaron.
  useEffect(() => {
    void Promise.resolve().then(() => setRecord(null));
  }, [inputKey, amount]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const cost = normalizeMoney(amount);
    if (!cost || Number(cost) <= 0)
      return setError("Indique el costo del servicio, por ejemplo 100000.");
    if (tariff.trim() && !tariffValue)
      return setError("La tarifa reconocida no es un monto válido.");
    if (deductible.trim() && deductibleValue === null)
      return setError("El deducible pendiente no es un monto válido.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      return setError("Indique la fecha de atención.");
    setError(null);
    setBusy(true);
    const input: CostCalculationInput = {
      versionId,
      serviceKey,
      serviceDate: date,
      modality,
      amount: cost,
      ...optionalInputs(),
    };
    try {
      const result = await authorized(
        (token) => costs.calculateCost(token, policyId, input),
        { safeToRepeat: false },
      );
      setRecord(result);
      void loadHistory();
      onCalculated?.();
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(describeApiError(cause, "No pudimos calcular la estimación."));
    } finally {
      setBusy(false);
    }
  }

  function enterData() {
    setAdjust(true);
    setTimeout(() => adjustRef.current?.querySelector("input")?.focus(), 0);
  }

  if (!setup.readable || services.length === 0)
    return <SetupProblem setup={setup} />;

  const missing = resolution?.missing ?? [];
  const tariffMissing = missing.some((item) => item.key === "tariff");
  return (
    // El resultado queda fuera del formulario: la autorización de IA tiene el suyo propio.
    <div className="cost-form">
      <form onSubmit={submit} noValidate>
        <section className="cost-card" aria-labelledby="cost-service-title">
          <h2 id="cost-service-title">Información del servicio médico</h2>
          <div className="cost-field">
            <label htmlFor="cost-service">Servicio médico</label>
            <select
              id="cost-service"
              value={serviceKey}
              onChange={(event) => setServiceKey(event.target.value)}
            >
              {services.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
          <div className="cost-field">
            <label htmlFor="cost-date">Fecha de atención</label>
            <input
              id="cost-date"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </div>
          <div className="cost-field">
            <label htmlFor="cost-modality">Modalidad</label>
            <select
              id="cost-modality"
              value={modality}
              onChange={(event) => setModality(event.target.value as Modality)}
            >
              <option value="in">Dentro de la red · Pago directo</option>
              <option value="out">Fuera de la red · Reembolso</option>
            </select>
          </div>
          <div className="cost-field">
            <label htmlFor="cost-amount">
              Costo del servicio ({currency === "USD" ? "US$" : "₡"})
            </label>
            <input
              id="cost-amount"
              inputMode="decimal"
              autoComplete="off"
              placeholder="Ej. 100000"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </div>

          <CostConditions
            conditions={resolution?.conditions ?? []}
            currency={currency}
            demo={setup.demo}
          />

          <MissingInfo
            missing={missing}
            policyId={policyId}
            versionId={versionId}
            analysisConfirmed={setup.analysis.confirmed}
            onEnter={enterData}
          />

          <details
            className="cost-adjust"
            open={adjust}
            onToggle={(event) => setAdjust(event.currentTarget.open)}
          >
            <summary>Completar o ajustar datos (simulación)</summary>
            <div ref={adjustRef}>
              <p className="cost-fine">
                Son datos ingresados por usted para esta simulación: no
                modifican su póliza ni se guardan como cláusulas.
              </p>
              <div className="cost-field">
                <label htmlFor="cost-tariff">
                  Tarifa reconocida por la aseguradora
                </label>
                <input
                  id="cost-tariff"
                  inputMode="decimal"
                  autoComplete="off"
                  value={tariff}
                  onChange={(event) => setTariff(event.target.value)}
                  placeholder="Déjelo vacío si no la conoce"
                />
              </div>
              {tariffMissing && (
                <label className="cost-check">
                  <input
                    type="checkbox"
                    checked={assume}
                    onChange={(event) => setAssume(event.target.checked)}
                  />
                  No conozco la tarifa: usar el costo del servicio como monto
                  reconocido
                </label>
              )}
              <div className="cost-field">
                <label htmlFor="cost-deductible">Deducible pendiente</label>
                <input
                  id="cost-deductible"
                  inputMode="decimal"
                  autoComplete="off"
                  value={deductible}
                  onChange={(event) => setDeductible(event.target.value)}
                  placeholder="Lo que aún le falta cubrir este año"
                />
              </div>
            </div>
          </details>

          {error && (
            <p role="alert" className="cost-error">
              {error}
            </p>
          )}
          <button
            className="cost-submit"
            type="submit"
            disabled={busy || !resolution}
          >
            {busy ? "Calculando…" : "Calcular estimación"}
          </button>
        </section>
      </form>

      {record?.calculation && (
        <CostResult
          calculation={record.calculation}
          warnings={record.warnings}
          partial={record.partial}
        >
          {renderExplanation?.(record.id) ?? (
            <p className="cost-fine">
              La explicación con IA no está activada en este entorno.
            </p>
          )}
        </CostResult>
      )}
      {record && !record.calculation && (
        <p className="cost-fine" role="status">
          No se pudo calcular con los datos actuales; el intento quedó
          registrado como incompleto.{" "}
          {record.missing.length > 0 &&
            `Falta: ${record.missing.map((item) => item.title).join(", ")}.`}
        </p>
      )}
      {resolution?.currency && amount && normalizeMoney(amount) === null && (
        <p className="cost-fine">
          Use solo números, por ejemplo {money("100000", resolution.currency)}.
        </p>
      )}
      {history && <CostHistoryList history={history} />}
    </div>
  );
}
