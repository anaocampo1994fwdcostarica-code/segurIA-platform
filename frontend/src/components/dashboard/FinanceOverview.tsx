import { Card } from "../design-system";
import type { FinanceSummary } from "../../services/financeService";
import { formatMoney } from "../../utils/format";

type ClaimSpend = NonNullable<FinanceSummary["claimSpend"]>[number];

const UNAVAILABLE = "No disponible";
const currencyNames: Record<string, string> = {
  CRC: "Colones (CRC)",
  USD: "Dólares (USD)",
};
const NO_CLAIMS = {
  medicalSpend: "0.00",
  approvedTotal: "0.00",
  approvedPending: "0.00",
  approvedWithoutAmount: 0,
  withoutProviderAmount: 0,
};

/** Todo el historial, por moneda. Nunca convierte ni suma monedas entre sí. */
export default function FinanceOverview({
  finance,
}: {
  finance: Partial<FinanceSummary> | undefined;
}) {
  const claimSpend = finance?.claimSpend;
  const personal = finance?.currencies;
  const currencies = [
    ...new Set(
      [...(claimSpend ?? []), ...(personal ?? [])].map((row) => row.currency),
    ),
  ].sort();
  return (
    <Card aria-labelledby="finance-overview-title">
      <h2 id="finance-overview-title">Mi resumen financiero</h2>
      {currencies.length === 0 ? (
        <p>
          {claimSpend && personal
            ? "Todavía no hay gastos ni reembolsos registrados."
            : "No disponible: no pudimos obtener sus gastos y reembolsos."}
        </p>
      ) : (
        currencies.map((currency) => (
          <CurrencySummary
            key={currency}
            currency={currency}
            claims={
              claimSpend &&
              (claimSpend.find((row) => row.currency === currency) ?? {
                currency,
                ...NO_CLAIMS,
              })
            }
            personal={
              personal &&
              (personal.find((row) => row.currency === currency) ?? {
                expenses: "0.00",
                reimbursementsReceived: "0.00",
              })
            }
          />
        ))
      )}
    </Card>
  );
}

function CurrencySummary({
  currency,
  claims,
  personal,
}: {
  currency: "CRC" | "USD";
  claims: ClaimSpend | undefined;
  personal: { expenses: string; reimbursementsReceived: string } | undefined;
}) {
  const money = (value: string | undefined) =>
    value === undefined ? UNAVAILABLE : formatMoney(value, currency);
  const withoutProvider = claims?.withoutProviderAmount ?? 0;
  const withoutAmount = claims?.approvedWithoutAmount ?? 0;
  const amounts = [
    {
      label: "Gastos médicos registrados",
      value: money(claims?.medicalSpend),
      description: "Lo que costó la atención anotada en sus reembolsos.",
      note:
        withoutProvider > 0
          ? `En ${withoutProvider} trámite(s) se usó el monto solicitado porque falta lo pagado al proveedor.`
          : undefined,
    },
    {
      label: "Reembolsos aprobados registrados",
      value: money(claims?.approvedTotal),
      description: "Montos aprobados que usted anotó en sus trámites.",
      note:
        withoutAmount > 0
          ? `${withoutAmount} trámite(s) aprobados no tienen monto aprobado anotado.`
          : undefined,
    },
    {
      label: "Reembolsos recibidos",
      value: money(personal?.reimbursementsReceived),
      description: "Dinero que usted registró como recibido.",
    },
    {
      label: "Aprobado pendiente de recibir",
      value: money(claims?.approvedPending),
      description: "Lo aprobado menos los pagos que registró en cada trámite.",
    },
  ];
  const titleId = `finance-overview-${currency}`;
  return (
    <section aria-labelledby={titleId}>
      <h3 id={titleId}>{currencyNames[currency] ?? currency}</h3>
      <dl className="insured-dashboard__amounts">
        {amounts.map((amount) => (
          <div key={amount.label}>
            <dt>{amount.label}</dt>
            <dd className="insured-dashboard__figure">{amount.value}</dd>
            <dd className="insured-dashboard__note">{amount.description}</dd>
            {amount.note && (
              <dd className="insured-dashboard__note">{amount.note}</dd>
            )}
          </div>
        ))}
      </dl>
      {personal && /[1-9]/.test(personal.expenses) && (
        <p className="insured-dashboard__note">
          En Mis finanzas tiene además {money(personal.expenses)} en gastos
          anotados; no se suman para no repetir.
        </p>
      )}
    </section>
  );
}
