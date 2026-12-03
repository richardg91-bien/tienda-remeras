const ORDER_TRANSITIONS = {
  pending: new Set(["paid", "cancelled"]),
  paid: new Set(["processing", "cancelled", "refunded"]),
  processing: new Set(["shipped", "cancelled", "refunded"]),
  shipped: new Set(["delivered", "refunded"]),
  delivered: new Set(["refunded"]),
  cancelled: new Set(),
  refunded: new Set(),
};

const PAYMENT_TERMINAL = new Set(["approved", "rejected", "cancelled"]);

export function priceToCents(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  const cents = Math.round(value * 100);
  if (!Number.isSafeInteger(cents) || Math.abs(value * 100 - cents) > 1e-7) return null;
  return cents;
}

export function calculateShippingCents(subtotalCents) {
  if (!Number.isSafeInteger(subtotalCents) || subtotalCents < 0) throw new TypeError("Invalid subtotal");
  return subtotalCents >= 3_000_000 ? 0 : 150_000;
}

export function canTransitionOrder(from, to) {
  return ORDER_TRANSITIONS[from]?.has(to) || false;
}

export function canTransitionPayment(from, to) {
  if (from === to) return true;
  return from === "pending" && PAYMENT_TERMINAL.has(to);
}

export function orderStatusForPayment(paymentStatus) {
  if (paymentStatus === "approved") return "paid";
  if (paymentStatus === "rejected" || paymentStatus === "cancelled") return "cancelled";
  return "pending";
}
