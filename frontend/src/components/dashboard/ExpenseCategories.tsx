import type { FinanceSummary } from "../../services/financeService";
import { formatMoney } from "../../utils/format";

export default function ExpenseCategories({
  summary,
}: {
  summary: FinanceSummary;
}) {
  return (
    <section aria-label="Gastos por categoría">
      {summary.currencies.map((item) => {
        const categories: Array<[string, string]> = [
          ["Primas", item.premiums],
          ["Deducibles", item.deductible],
          ["Copagos", item.copay],
          ["Gastos directos", item.outOfPocket],
          ["Otros gastos", item.other],
        ];
        const maximum = Math.max(
          0,
          ...categories.map(([, value]) => Number(value)),
        );
        const money = (value: string) => formatMoney(value, item.currency);
        return (
          <div key={item.currency}>
            <h3>Distribución de gastos · {item.currency}</h3>
            <ul className="expense-categories">
              {categories.map(([label, value]) => (
                <li key={label}>
                  <span>{label}</span>
                  <svg
                    viewBox="0 0 100 8"
                    role="img"
                    aria-label={`${label}: ${money(value)}`}
                  >
                    <rect
                      width="100"
                      height="8"
                      fill="currentColor"
                      opacity=".12"
                    />
                    <rect
                      width={maximum ? (Number(value) / maximum) * 100 : 0}
                      height="8"
                      fill="currentColor"
                    />
                  </svg>
                  <strong>{money(value)}</strong>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
