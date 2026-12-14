// Dibujo del gráfico (Recharts), cargado aparte para no engordar el resto del portal.
// Los números solo sirven para dibujar: los importes visibles salen del texto del backend.
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { formatMoney } from "../../utils/format";
import type { Currency, TrendPoint } from "./trendData";

const SERIES = {
  providerPaid: "Gastos médicos (pagado al proveedor)",
  requestedOnly: "Gastos sin pago anotado (monto solicitado)",
  received: "Reembolsos recibidos",
  outOfPocket: "Gasto de bolsillo",
};

const plot = (value: string | null) => (value === null ? null : Number(value));

export default function TrendChart({
  points,
  currency,
  showRequestedOnly,
  showOutOfPocket,
}: {
  points: TrendPoint[];
  currency: Currency;
  showRequestedOnly: boolean;
  showOutOfPocket: boolean;
}) {
  const data = points.map((point) => ({
    label: point.label,
    providerPaid: plot(point.providerPaid),
    requestedOnly: plot(point.requestedOnly),
    received: plot(point.received),
    outOfPocket: plot(point.outOfPocket),
  }));
  const axis = new Intl.NumberFormat("es-CR", {
    notation: "compact",
    maximumFractionDigits: 1,
  });
  const symbol = currency === "CRC" ? "₡" : "US$";
  return (
    <ResponsiveContainer width="100%" height={240}>
      <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0 }}>
        <defs>
          {/* Rayado: distingue «solo solicitado» sin depender del color. */}
          <pattern
            id="dash-requested"
            width="6"
            height="6"
            patternUnits="userSpaceOnUse"
            patternTransform="rotate(45)"
          >
            <rect width="6" height="6" fill="#caf0f8" />
            <rect width="3" height="6" fill="#07075c" />
          </pattern>
        </defs>
        <CartesianGrid vertical={false} stroke="#e3e9ee" />
        <XAxis dataKey="label" tickLine={false} fontSize={12} />
        <YAxis
          width={72}
          tickLine={false}
          axisLine={false}
          fontSize={12}
          tickFormatter={(value: number) => `${symbol}${axis.format(value)}`}
        />
        <Tooltip
          formatter={(value) => formatMoney(Number(value).toFixed(2), currency)}
        />
        <Legend
          iconSize={12}
          wrapperStyle={{ fontSize: "0.8125rem" }}
          formatter={(value) => <span className="dash-legend">{value}</span>}
        />
        <Bar
          dataKey="providerPaid"
          name={SERIES.providerPaid}
          stackId="spend"
          fill="#07075c"
          maxBarSize={22}
          isAnimationActive={false}
        />
        {showRequestedOnly && (
          <Bar
            dataKey="requestedOnly"
            name={SERIES.requestedOnly}
            stackId="spend"
            fill="url(#dash-requested)"
            maxBarSize={22}
            isAnimationActive={false}
          />
        )}
        <Bar
          dataKey="received"
          name={SERIES.received}
          fill="#00b4d4"
          maxBarSize={22}
          isAnimationActive={false}
        />
        {showOutOfPocket && (
          <Line
            dataKey="outOfPocket"
            name={SERIES.outOfPocket}
            stroke="#0077aa"
            strokeWidth={2}
            dot={{ r: 4, fill: "#ffffff" }}
            connectNulls={false}
            isAnimationActive={false}
          />
        )}
      </ComposedChart>
    </ResponsiveContainer>
  );
}
