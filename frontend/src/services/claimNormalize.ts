import type { ClaimTracking } from "./claimsService";

/**
 * Completa lo que un servidor desactualizado no envía (p. ej. `finance` o los totales por moneda)
 * para que la pantalla nunca falle por un dato ausente. Con el servidor al día no cambia nada.
 */
const centsOf = (value: string | null | undefined) => {
  const [whole = "0", fraction = ""] = String(value ?? "0").split(".");
  return BigInt(whole || "0") * 100n + BigInt((fraction + "00").slice(0, 2));
};
const moneyOf = (cents: bigint) =>
  `${cents / 100n}.${String(cents < 0n ? -cents : cents % 100n).padStart(2, "0")}`;
export function normalizeClaim(claim: ClaimTracking): ClaimTracking {
  if (!claim) return claim;
  const base = {
    ...claim,
    careLabel: claim.careLabel ?? claim.title,
    careType: claim.careType ?? null,
    providerName: claim.providerName ?? null,
    amountPaidProvider: claim.amountPaidProvider ?? null,
    submittedOn: claim.submittedOn ?? null,
    trackingNumber: claim.trackingNumber ?? claim.externalReference ?? null,
    requirements: claim.requirements ?? [],
    documents: claim.documents ?? [],
    receipts: claim.receipts ?? [],
    history: claim.history ?? [],
  };
  if (claim.finance) return base;
  const cost = centsOf(claim.amountPaidProvider ?? claim.amountRequested);
  const received = centsOf(claim.amountReceived);
  const approved = claim.amountApproved ? centsOf(claim.amountApproved) : null;
  return {
    ...base,
    finance: {
      costOriginal: moneyOf(cost),
      costSource: claim.amountPaidProvider ? "provider" : "requested",
      amountRequested: claim.amountRequested ?? "0.00",
      amountApproved: claim.amountApproved ?? null,
      amountReceived: claim.amountReceived ?? "0.00",
      approvedPending:
        approved === null
          ? null
          : moneyOf(approved > received ? approved - received : 0n),
      unrecovered: moneyOf(cost > received ? cost - received : 0n),
      unrecoveredIsFinal: ["paid", "rejected", "closed"].includes(claim.status),
      recoveredPercent:
        cost > 0n ? Number((received * 10000n) / cost) / 100 : 0,
    },
  };
}
