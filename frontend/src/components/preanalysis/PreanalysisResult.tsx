// Resultado del preanálisis: secciones comprensibles, cada afirmación con su fuente y página.
import { Link } from "react-router-dom";
import type {
  DocumentItem,
  PreanalysisResult,
} from "../../services/preanalysisService";
import { keepAmounts } from "../../utils/format";
import Source from "./Source";

const STAGE_LABELS = {
  before: "Todavía no he recibido la atención médica",
  after: "Ya recibí la atención médica",
  authorization: "Necesito consultar una autorización previa",
} as const;

function Documents({ title, items }: { title: string; items: DocumentItem[] }) {
  if (items.length === 0) return null;
  return (
    <>
      <h4>{title}</h4>
      <ul className="pre-docs">
        {items.map((item) => (
          <li key={item.title}>
            <div>
              <strong>{keepAmounts(item.title)}</strong>
              <span
                className={
                  item.status === "missing" ? "is-missing" : "is-onfile"
                }
              >
                {item.status === "missing"
                  ? "No consta en Mis documentos"
                  : `Posible en Mis documentos: ${item.onFile.map((doc) => doc.filename).join(", ")}`}
              </span>
            </div>
            <Source items={[item]} />
          </li>
        ))}
      </ul>
    </>
  );
}

export default function PreanalysisResultView({
  result,
}: {
  result: PreanalysisResult;
}) {
  const { coverage, restrictions, authorization, documents, payments } = result;
  const policyQuery = `policyId=${encodeURIComponent(result.policyId)}&versionId=${encodeURIComponent(result.versionId)}`;
  const benefitKey = coverage.benefit?.key ?? coverage.related[0]?.key;
  const costLink = `/asegurado/estimar-costos?${policyQuery}${benefitKey ? `&serviceKey=${encodeURIComponent(benefitKey)}` : ""}`;
  const claimLink = `/asegurado/reembolsos?policyId=${encodeURIComponent(result.policyId)}&title=${encodeURIComponent(result.situation.service)}&eventDate=${encodeURIComponent(result.situation.date)}${result.situation.text ? `&description=${encodeURIComponent(result.situation.text)}` : ""}`;
  return (
    <div className="pre-result" aria-live="polite">
      <section className="pre-card pre-summary" aria-label="Su consulta">
        <h2>Resultado para su consulta</h2>
        <p>
          <strong>{keepAmounts(result.situation.service)}</strong> ·{" "}
          {STAGE_LABELS[result.situation.stage]}
        </p>
      </section>

      <section className="pre-card" aria-labelledby="pre-covered">
        <h3 id="pre-covered">¿Está contemplado en su póliza?</h3>
        <p className={`pre-status is-${coverage.status}`}>
          {keepAmounts(coverage.statement)}
        </p>
        {coverage.benefit && (
          <p className="pre-fine">
            Beneficio «{coverage.benefit.name}» (página {coverage.benefit.page}
            ).
          </p>
        )}
        <Source items={coverage.citations} />
      </section>

      <section className="pre-card" aria-labelledby="pre-restrictions">
        <h3 id="pre-restrictions">Restricciones y exclusiones aplicables</h3>
        <p>{restrictions.note}</p>
        {restrictions.exclusionsPage && (
          <p className="pre-fine">
            Su documento lista {restrictions.exclusionsListed} exclusiones
            generales (desde la página {restrictions.exclusionsPage}).
          </p>
        )}
        {[
          ...restrictions.exclusions,
          ...restrictions.waitingPeriods,
          ...restrictions.benefitConditions,
        ].length > 0 && (
          <ul>
            {[
              ...restrictions.exclusions,
              ...restrictions.waitingPeriods,
              ...restrictions.benefitConditions,
            ].map((item) => (
              <li key={`${item.page}-${item.title}`}>
                {keepAmounts(item.title)}
                <Source items={[item]} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="pre-card" aria-labelledby="pre-auth">
        <h3 id="pre-auth">
          ¿Requiere referencia médica o autorización previa?
        </h3>
        <p
          className={
            authorization.status === "required"
              ? "pre-status is-required"
              : undefined
          }
        >
          {keepAmounts(authorization.statement)}
        </p>
        <Source items={authorization.citations} />
        <h4>Referencia u orden médica</h4>
        {authorization.referral.status === "stated" ? (
          authorization.referral.statements.slice(0, 1).map((item) => (
            <div key={item.text}>
              <p>
                Su documento menciona una orden médica: «
                {keepAmounts(item.text)}»
              </p>
              <Source items={[item]} />
            </div>
          ))
        ) : (
          <p>
            El documento no indica si este servicio requiere referencia u orden
            médica.
          </p>
        )}
      </section>

      <section className="pre-card" aria-labelledby="pre-docs">
        <h3 id="pre-docs">Documentos necesarios</h3>
        <Documents
          title="Para solicitar la autorización"
          items={documents.forAuthorization}
        />
        <Documents
          title="Para un reembolso (servicios fuera de la red)"
          items={documents.forReimbursement}
        />
        <p className="pre-fine">{documents.note}</p>
      </section>

      <section className="pre-card" aria-labelledby="pre-pay">
        <h3 id="pre-pay">Pagos: directo o reembolso según la red</h3>
        <div className="pre-pay">
          {[payments.inNetwork, payments.outOfNetwork].map((item) => (
            <div key={item.title}>
              <strong>{item.title}</strong>
              <p>{keepAmounts(item.statement)}</p>
              <Source items={item.citations} />
            </div>
          ))}
        </div>
      </section>

      <section className="pre-card" aria-labelledby="pre-steps">
        <h3 id="pre-steps">Pasos a seguir</h3>
        {result.steps.length === 0 ? (
          <p>
            El documento no permite armar pasos concretos para este servicio.
          </p>
        ) : (
          <ol className="pre-steps">
            {result.steps.map((item) => (
              <li key={item.order}>
                {keepAmounts(item.text)}
                <Source items={[item]} />
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="pre-card" aria-labelledby="pre-deadlines">
        <h3 id="pre-deadlines">Plazos</h3>
        {result.deadlines.length === 0 ? (
          <p>El documento no indica plazos para este servicio.</p>
        ) : (
          <ul>
            {result.deadlines.map((item) => (
              <li key={`${item.label}-${item.page}`}>
                <strong>{item.label}:</strong> {keepAmounts(item.text)}
                <Source items={[item]} />
              </li>
            ))}
          </ul>
        )}
      </section>

      {result.abstentions.length > 0 && (
        <section className="pre-card pre-abstain" aria-labelledby="pre-abstain">
          <h3 id="pre-abstain">Lo que su documento no indica</h3>
          <ul>
            {result.abstentions.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          <p className="pre-fine">
            Que no aparezca no significa que no esté cubierto: confírmelo con su
            aseguradora.
          </p>
        </section>
      )}

      <nav className="pre-links" aria-label="Siguientes pasos">
        <Link to={costLink}>Estimar costos</Link>
        <Link
          to={`/asegurado/proveedores?service=${encodeURIComponent(result.situation.service)}`}
        >
          Red de atención
        </Link>
        <Link to={claimLink}>Reembolsos</Link>
        <Link to={`/asegurado/copilot?${policyQuery}`}>
          Consultar a SeguroChat
        </Link>
      </nav>
    </div>
  );
}
