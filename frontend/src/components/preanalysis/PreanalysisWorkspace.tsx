// Formulario «¿Qué necesita consultar?» y resultado para una póliza ya leída.
import { useEffect, useState, type FormEvent } from "react";
import { useAuth } from "../../auth/useAuth";
import { StaleSessionError } from "../../auth/sessionCoordinator";
import { describeApiError } from "../../services/apiErrors";
import * as pre from "../../services/preanalysisService";
import type {
  PreanalysisResult,
  PreanalysisSetup,
  Stage,
} from "../../services/preanalysisService";
import { localIsoDate } from "../../utils/format";
import PreanalysisResultView from "./PreanalysisResult";

const OTHER = "__other__";
const STAGES: Array<{ value: Stage; label: string }> = [
  { value: "before", label: "Todavía no he recibido la atención médica" },
  { value: "after", label: "Ya recibí la atención médica" },
  {
    value: "authorization",
    label: "Necesito consultar una autorización previa",
  },
];

export default function PreanalysisWorkspace({
  setup,
  initialService = "",
}: {
  setup: PreanalysisSetup;
  initialService?: string;
}) {
  const { authorized } = useAuth();
  const { policyId, versionId } = setup;
  const first =
    setup.services.find((item) => item.key === initialService)?.key ??
    setup.services[0]?.key ??
    OTHER;
  const [service, setService] = useState(first);
  const [custom, setCustom] = useState("");
  const [stage, setStage] = useState<Stage>("before");
  const [date, setDate] = useState(localIsoDate());
  const [situation, setSituation] = useState("");
  const [result, setResult] = useState<PreanalysisResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Un resultado anterior no se conserva si cambia la consulta.
  useEffect(() => {
    void Promise.resolve().then(() => setResult(null));
  }, [service, custom, stage, date, situation]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (service === OTHER && custom.trim().length < 2)
      return setError("Describa el servicio que necesita consultar.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date))
      return setError("Indique la fecha de atención médica.");
    if (/\S+@\S+\.\S+|\d[\d\s-]{7,}\d/.test(situation))
      return setError(
        "No incluya datos personales (correos, teléfonos o números de identificación) en la descripción.",
      );
    setError(null);
    setBusy(true);
    try {
      const output = await authorized(
        (token) =>
          pre.runPreanalysis(token, policyId, {
            versionId,
            stage,
            serviceDate: date,
            ...(service === OTHER
              ? { serviceText: custom.trim() }
              : { serviceKey: service }),
            ...(situation.trim() && { situation: situation.trim() }),
          }),
        { safeToRepeat: false },
      );
      setResult(output);
    } catch (cause) {
      if (!(cause instanceof StaleSessionError))
        setError(
          describeApiError(
            cause,
            "No pudimos preparar la consulta. Revise que no incluya datos personales.",
          ),
        );
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <form className="pre-card pre-form" onSubmit={submit} noValidate>
        <h2>¿Qué necesita consultar?</h2>
        {setup.services.length === 0 && (
          <p className="pre-fine">
            No encontramos servicios listados en su póliza: describa el servicio
            que necesita consultar. Que no aparezca no significa que no esté
            cubierto.
          </p>
        )}
        <div className="pre-field">
          <label htmlFor="pre-service">Servicio médico</label>
          <select
            id="pre-service"
            value={service}
            onChange={(event) => setService(event.target.value)}
          >
            {setup.services.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
            <option value={OTHER}>Otro servicio (describirlo)</option>
          </select>
        </div>
        {service === OTHER && (
          <div className="pre-field">
            <label htmlFor="pre-custom">¿Qué servicio necesita?</label>
            <input
              id="pre-custom"
              maxLength={120}
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
              placeholder="Ej. Resonancia magnética"
            />
          </div>
        )}
        <fieldset className="pre-field pre-stage">
          <legend>¿En qué etapa se encuentra?</legend>
          {STAGES.map((item) => (
            <label key={item.value}>
              <input
                type="radio"
                name="stage"
                value={item.value}
                checked={stage === item.value}
                onChange={() => setStage(item.value)}
              />
              {item.label}
            </label>
          ))}
        </fieldset>
        <div className="pre-field">
          <label htmlFor="pre-date">Fecha de atención médica</label>
          <input
            id="pre-date"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>
        <div className="pre-field">
          <label htmlFor="pre-situation">
            Describa brevemente su situación
          </label>
          <textarea
            id="pre-situation"
            rows={3}
            maxLength={300}
            value={situation}
            onChange={(event) => setSituation(event.target.value)}
          />
          <small>Hasta 300 caracteres. No incluya datos personales.</small>
        </div>
        {error && (
          <p role="alert" className="pre-error">
            {error}
          </p>
        )}
        <button className="pre-submit" type="submit" disabled={busy}>
          {busy ? "Consultando…" : "Consultar cobertura y requisitos"}
        </button>
      </form>
      {result && <PreanalysisResultView result={result} />}
    </>
  );
}
