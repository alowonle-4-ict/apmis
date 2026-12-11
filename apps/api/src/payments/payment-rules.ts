import { createHmac, timingSafeEqual } from "node:crypto";

export const SUPPORTED_CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "USD"] as const;
export type Currency = (typeof SUPPORTED_CURRENCIES)[number];
/** Smallest amount we will initialise online, in minor units (e.g. 100 NGN = 10_000 kobo). */
export const MIN_ONLINE_PAYMENT_MINOR = 10_000;

export type ProviderTransaction = { status: string; reference: string; amount: number; currency: string; channel?: string | null; gateway_response?: string | null };
export type ExpectedPayment = { reference: string; amountMinor: number; currency: string };
export type VerificationOutcome =
  | { result: "success"; channel: string | null }
  | { result: "failed"; reason: string }
  | { result: "pending" }
  | { result: "mismatch"; reason: string };

/**
 * Decide what a provider verification response means for our pending payment.
 * A payment only succeeds when the provider says so AND reference, amount and currency all match what we initialised.
 */
export function evaluateVerification(expected: ExpectedPayment, transaction: ProviderTransaction): VerificationOutcome {
  if (transaction.reference !== expected.reference) return { result: "mismatch", reason: "Provider returned a different reference." };
  const status = transaction.status.toLowerCase();
  if (status === "success") {
    if (!Number.isInteger(transaction.amount) || transaction.amount !== expected.amountMinor) return { result: "mismatch", reason: `Amount mismatch: expected ${expected.amountMinor}, provider reported ${transaction.amount}.` };
    if (transaction.currency.toUpperCase() !== expected.currency.toUpperCase()) return { result: "mismatch", reason: `Currency mismatch: expected ${expected.currency}, provider reported ${transaction.currency}.` };
    return { result: "success", channel: transaction.channel ?? null };
  }
  if (["failed", "abandoned", "reversed"].includes(status)) return { result: "failed", reason: transaction.gateway_response?.slice(0, 400) || `Provider status: ${status}` };
  return { result: "pending" };
}

/** Paystack signs webhook bodies with HMAC-SHA512 using the secret key, sent in `x-paystack-signature`. */
export function isValidPaystackSignature(rawBody: Buffer | undefined, signature: string | undefined, secretKey: string): boolean {
  if (!rawBody?.length || !signature || !/^[a-f0-9]{128}$/i.test(signature)) return false;
  const expected = createHmac("sha512", secretKey).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  return received.length === expected.length && timingSafeEqual(received, expected);
}

/** How a verified amount applies to an invoice. Any excess over the outstanding balance is reported, never silently absorbed. */
export function applyToInvoice(invoice: { totalMinor: number; paidMinor: number }, amountMinor: number) {
  const outstanding = Math.max(0, invoice.totalMinor - invoice.paidMinor);
  const applied = Math.min(outstanding, amountMinor);
  const paidMinor = invoice.paidMinor + applied;
  return { applied, excess: amountMinor - applied, paidMinor, status: paidMinor >= invoice.totalMinor ? "PAID" as const : paidMinor > 0 ? "PARTIALLY_PAID" as const : "ISSUED" as const };
}

export function formatMinor(amountMinor: number, currency: string) {
  return `${currency} ${(amountMinor / 100).toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
