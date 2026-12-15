// Informe de la póliza: cada cláusula aparece una sola vez, agrupada y en orden fijo.
// Solo reordena lo extraído; no calcula ni infiere nada.
import { Card } from "../design-system";
import type {
  Analysis,
  Clause,
  Target,
} from "../../services/intelligenceService";
import "../../styles/analysis-report.css";
import { tableRow } from "./benefitRows";
import type { GeneralPolicyTerms } from "./benefitRows";
import BenefitsTable from "./BenefitsTable";
import type { NumberedClause } from "./ClauseCard";
import ClauseGroup from "./ClauseGroup";
import {
  copayKind,
  namesSumInsured,
  statesAvailable,
  uniqueClauses,
} from "./clauseGroups";
import { notFoundText } from "./labels";
import PlainSummary from "./PlainSummary";
import PolicyDocumentData from "./PolicyDocumentData";
import SimpleSummary from "./SimpleSummary";

function numbered(clauses: Clause[]): NumberedClause[] {
  const counts = new Map<Clause["clauseType"], number>();
  return clauses.map((clause) => {
    const order = (counts.get(clause.clauseType) ?? 0) + 1;
    counts.set(clause.clauseType, order);
    return { ...clause, order };
  });
}

interface SectionProps {
  clauses: NumberedClause[];
  target: Target;
  empty: string;
}

function Amounts({ clauses, target, empty }: SectionProps) {
  const limits = clauses.filter((clause) => clause.clauseType === "limit");
  const available = limits.filter(statesAvailable);
  const rest = limits.filter((clause) => !statesAvailable(clause));
  const maximum = rest.filter(namesSumInsured);
  const others = rest.filter((clause) => !namesSumInsured(clause));
  const group = (items: NumberedClause[]) => (
    <ClauseGroup items={items} target={target} level={4} empty={empty} />
  );
  return (
    <Card aria-labelledby="report-amounts-title">
      <h2 id="report-amounts-title">Suma máxima y disponible</h2>
      <div className="key-data">
        <div className="key-data__group">
          <h3>Suma máxima</h3>
          {group(maximum)}
        </div>
        <div className="key-data__group">
          <h3>Disponible</h3>
          {available.length ? (
            group(available)
          ) : (
            <p>No consta en el documento: depende de lo ya pagado.</p>
          )}
        </div>
        {others.length > 0 && (
          <div className="key-data__group">
            <h3>Otros límites</h3>
            {group(others)}
          </div>
        )}
      </div>
    </Card>
  );
}

function Benefits({
  clauses,
  target,
  empty,
  open,
  generalTerms,
}: SectionProps & { open: boolean; generalTerms: GeneralPolicyTerms }) {
  const coverage = clauses.filter((clause) => clause.clauseType === "coverage");
  const tabular = coverage.filter((clause) => tableRow(clause));
  const additional = coverage.filter((clause) => !tableRow(clause));
  return (
    <Card aria-labelledby="report-benefits-title">
      <h2 id="report-benefits-title">Beneficios</h2>
      {coverage.length === 0 && <p className="key-data__empty">{empty}</p>}
      {tabular.length > 0 && (
        <BenefitsTable
          clauses={tabular}
          target={target}
          generalTerms={generalTerms}
        />
      )}
      {additional.length > 0 && (
        <>
          {tabular.length > 0 && <h3>Beneficios adicionales</h3>}
          <ClauseGroup
            items={additional}
            target={target}
            level={tabular.length > 0 ? 4 : 3}
            empty={empty}
            noun="beneficios"
            open={open}
          />
        </>
      )}
    </Card>
  );
}

function CostSharing({ clauses, target, empty }: SectionProps) {
  const shared = (kind: ReturnType<typeof copayKind>) =>
    clauses.filter(
      (clause) => clause.clauseType === "copay" && copayKind(clause) === kind,
    );
  const coinsurance = shared("coinsurance");
  const copays = shared("copay");
  const both = shared("both");
  const group = (items: NumberedClause[], level: 3 | 4 = 4) => (
    <ClauseGroup items={items} target={target} level={level} empty={empty} />
  );
  return (
    <>
      <Card aria-labelledby="report-sharing-title">
        <h2 id="report-sharing-title">Coaseguro y deducible</h2>
        <div className="key-data">
          <div className="key-data__group">
            <h3>Deducible</h3>
            {group(
              clauses.filter((clause) => clause.clauseType === "deductible"),
            )}
          </div>
          {/* Con una cláusula que nombra ambos, no se afirma que el coaseguro falte. */}
          {(coinsurance.length > 0 || both.length === 0) && (
            <div className="key-data__group">
              <h3>Coaseguro</h3>
              {group(coinsurance)}
            </div>
          )}
          {both.length > 0 && (
            <div className="key-data__group">
              <h3>Coaseguro y copago</h3>
              {group(both)}
            </div>
          )}
        </div>
      </Card>
      <Card aria-labelledby="report-copays-title">
        <h2 id="report-copays-title">Copagos</h2>
        {copays.length === 0 && both.length > 0 ? (
          <p>Se indican junto con el coaseguro, en el apartado anterior.</p>
        ) : (
          group(copays, 3)
        )}
      </Card>
    </>
  );
}

const LISTS = [
  { type: "exclusion", title: "Exclusiones", noun: "exclusiones", open: true },
  {
    type: "waiting_period",
    title: "Períodos de espera",
    noun: "períodos de espera",
    open: false,
  },
  {
    type: "requirement",
    title: "Requisitos",
    noun: "requisitos",
    open: false,
  },
] as const;

export default function KeyPolicyData({
  analysis,
  target,
}: {
  analysis: Analysis;
  target: Target;
}) {
  const { status, mode, processing, summary } = analysis;
  const clauses = numbered(uniqueClauses(analysis.clauses));
  const hasResult =
    status === "needs_review" ||
    status === "succeeded" ||
    (status !== "not_started" && clauses.length > 0);
  if (!hasResult) return null;
  const empty = notFoundText(processing);
  // Sin confirmar, las listas largas empiezan abiertas: no se confirma lo que no se ve.
  const unconfirmed = status === "needs_review";
  const section = { clauses, target, empty };
  const economic = clauses.filter((clause) => {
    const section = (clause.sectionRef ?? "")
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase();
    return (
      /resumen de condiciones economicas/.test(section) ||
      (clause.pageNumber <= 2 &&
        /^(?:deducible|coaseguro|copago)/i.test(clause.title))
    );
  });
  const generalTerms: GeneralPolicyTerms = {
    deductible:
      economic.find((clause) => clause.clauseType === "deductible") ?? null,
    coinsurance:
      economic.find(
        (clause) =>
          clause.clauseType === "copay" && /coaseguro/i.test(clause.title),
      ) ?? null,
    copays: economic.filter(
      (clause) => clause.clauseType === "copay" && /copago/i.test(clause.title),
    ),
  };

  return (
    <>
      <PolicyDocumentData data={analysis.documentData} empty={empty} />
      {mode !== "simulated" && summary.length > 0 ? (
        <PlainSummary analysis={analysis} />
      ) : (
        <SimpleSummary analysis={analysis} clauses={clauses} />
      )}
      <Amounts {...section} />
      <Benefits {...section} open={unconfirmed} generalTerms={generalTerms} />
      <CostSharing {...section} />
      {LISTS.map((list) => (
        <Card key={list.type} aria-labelledby={`report-${list.type}-title`}>
          <h2 id={`report-${list.type}-title`}>{list.title}</h2>
          <ClauseGroup
            items={clauses.filter((clause) => clause.clauseType === list.type)}
            target={target}
            level={3}
            empty={empty}
            noun={list.noun}
            open={list.open || unconfirmed}
          />
        </Card>
      ))}
      <p className="ds-note">
        «No encontrado» se refiere a lo que identificó el análisis. «Cita
        verificada» es una comprobación automática del texto: no significa que
        el beneficio esté cubierto ni garantizado.
      </p>
    </>
  );
}
