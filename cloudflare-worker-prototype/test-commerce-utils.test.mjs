import assert from "node:assert/strict";
import test from "node:test";
import { calculateShippingCents, canTransitionOrder, canTransitionPayment, orderStatusForPayment, priceToCents } from "./src/commerce-utils.mjs";

test("converts valid catalog prices exactly to integer cents", () => {
  assert.equal(priceToCents(12000), 1_200_000);
  assert.equal(priceToCents(1.25), 125);
  assert.equal(priceToCents(0), null);
  assert.equal(priceToCents(Number.NaN), null);
  assert.equal(priceToCents(1.001), null);
});

test("calculates the established shipping threshold in cents", () => {
  assert.equal(calculateShippingCents(2_999_999), 150_000);
  assert.equal(calculateShippingCents(3_000_000), 0);
  assert.throws(() => calculateShippingCents(-1), /Invalid subtotal/);
});

test("restricts order and simulation payment transitions", () => {
  assert.equal(canTransitionOrder("pending", "paid"), true);
  assert.equal(canTransitionOrder("shipped", "processing"), false);
  assert.equal(canTransitionOrder("delivered", "cancelled"), false);
  assert.equal(canTransitionPayment("pending", "approved"), true);
  assert.equal(canTransitionPayment("approved", "rejected"), false);
  assert.equal(canTransitionPayment("approved", "approved"), true);
  assert.equal(orderStatusForPayment("approved"), "paid");
  assert.equal(orderStatusForPayment("rejected"), "cancelled");
});
