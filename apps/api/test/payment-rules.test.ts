import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import test from "node:test";
import { applyToInvoice, evaluateVerification, formatMinor, isValidPaystackSignature } from "../src/payments/payment-rules";

const expected = { reference: "APM-ref-1", amountMinor: 5_000_000, currency: "NGN" };
const tx = (overrides: Partial<{ status: string; reference: string; amount: number; currency: string; channel: string; gateway_response: string }> = {}) => ({ status: "success", reference: "APM-ref-1", amount: 5_000_000, currency: "NGN", channel: "card", ...overrides });

test("only a matching successful transaction verifies", () => {
  assert.deepEqual(evaluateVerification(expected, tx()), { result: "success", channel: "card" });
  assert.equal(evaluateVerification(expected, tx({ currency: "ngn" })).result, "success");
});

test("amount, currency and reference mismatches are never treated as paid", () => {
  assert.equal(evaluateVerification(expected, tx({ amount: 4_999_900 })).result, "mismatch");
  assert.equal(evaluateVerification(expected, tx({ amount: 50_000 })).result, "mismatch");
  assert.equal(evaluateVerification(expected, tx({ currency: "USD" })).result, "mismatch");
  assert.equal(evaluateVerification(expected, tx({ reference: "other" })).result, "mismatch");
});

test("failed, abandoned and in-flight transactions are classified", () => {
  assert.deepEqual(evaluateVerification(expected, tx({ status: "failed", gateway_response: "Declined" })), { result: "failed", reason: "Declined" });
  assert.equal(evaluateVerification(expected, tx({ status: "abandoned" })).result, "failed");
  assert.equal(evaluateVerification(expected, tx({ status: "ongoing" })).result, "pending");
});

test("webhook signatures are verified with HMAC-SHA512 in constant time", () => {
  const secret = "sk_test_abc123";
  const body = Buffer.from(JSON.stringify({ event: "charge.success", data: { reference: "APM-ref-1" } }));
  const signature = createHmac("sha512", secret).update(body).digest("hex");
  assert.equal(isValidPaystackSignature(body, signature, secret), true);
  assert.equal(isValidPaystackSignature(body, signature, "sk_test_other"), false);
  assert.equal(isValidPaystackSignature(Buffer.from(body.toString().replace("APM-ref-1", "APM-ref-2")), signature, secret), false);
  assert.equal(isValidPaystackSignature(body, undefined, secret), false);
  assert.equal(isValidPaystackSignature(body, "zz", secret), false);
  assert.equal(isValidPaystackSignature(undefined, signature, secret), false);
});

test("payments apply to the outstanding balance and report any excess", () => {
  assert.deepEqual(applyToInvoice({ totalMinor: 100_000, paidMinor: 0 }, 40_000), { applied: 40_000, excess: 0, paidMinor: 40_000, status: "PARTIALLY_PAID" });
  assert.deepEqual(applyToInvoice({ totalMinor: 100_000, paidMinor: 40_000 }, 60_000), { applied: 60_000, excess: 0, paidMinor: 100_000, status: "PAID" });
  assert.deepEqual(applyToInvoice({ totalMinor: 100_000, paidMinor: 90_000 }, 60_000), { applied: 10_000, excess: 50_000, paidMinor: 100_000, status: "PAID" });
  assert.equal(formatMinor(12_345_678, "NGN"), "NGN 123,456.78");
});
