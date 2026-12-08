import type { EmailDelivery } from "../../services/platformService";
import { deliveryLabels } from "./automationLabels";

export default function EmailDeliverySummary({
  delivery,
}: {
  delivery: EmailDelivery;
}) {
  return (
    <section aria-labelledby="email-delivery-title">
      <h3 id="email-delivery-title">Correos de los últimos 30 días</h3>
      <p className="phase-muted">
        Cifras globales; los filtros de ejecuciones no las modifican.
      </p>
      <dl className="automation-delivery">
        {deliveryLabels.map(([key, label, help]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              <strong>{delivery[key]}</strong>
              <small>{help}</small>
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
