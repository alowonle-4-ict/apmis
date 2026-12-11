"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";
import { money } from "./fees";

type Result = { reference: string; status: "PENDING" | "SUCCESS" | "FAILED"; amountMinor: number; currency: string; failureReason: string | null; note: string | null; invoice: { number: string; status: string; totalMinor: number; paidMinor: number } };
const VALID = /^APM-[0-9a-f-]{36}$/;

export function PaymentCallback({ reference }: { reference: string }) {
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState(VALID.test(reference) ? "" : "This payment link is missing a valid reference.");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!VALID.test(reference)) return;
    let alive = true;
    void apiRequest<Result>("/payments/verify", { method: "POST", body: JSON.stringify({ reference }) })
      .then((value) => { if (alive) setResult(value); })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : "Could not confirm this payment."); });
    return () => { alive = false; };
  }, [reference, attempt]);

  // Card and bank payments can take a few seconds to settle; re-check a few times while pending.
  useEffect(() => {
    if (result?.status !== "PENDING" || attempt >= 5) return;
    const timer = window.setTimeout(() => setAttempt((value) => value + 1), 4000);
    return () => window.clearTimeout(timer);
  }, [result, attempt]);

  const heading = error ? "We couldn’t confirm this payment" : !result ? "Confirming your payment…" : result.status === "SUCCESS" ? "Payment confirmed" : result.status === "FAILED" ? "Payment not completed" : "Payment still processing";
  return <main className="login-shell invitation-shell"><section className="login-brand"><Link href="/" className="brand"><span className="brand-mark">A</span><span>APMIS</span></Link><div className="login-copy"><h1>Fees & payments</h1><p>Your balance changes only after APMIS confirms the payment directly with the payment provider.</p></div><div className="login-foot">Academic Project Management and Intelligence System</div></section>
    <section className="login-form-wrap"><div className="login-form"><div className="eyebrow">Payment</div><h2>{heading}</h2>
      {error && <div className="form-error" role="alert">{error}</div>}
      {result && <>
        <p>{money(result.amountMinor, result.currency)} towards invoice <strong>{result.invoice.number}</strong>.</p>
        {result.status === "SUCCESS" && <div className="success-note" role="status">Balance remaining: {money(result.invoice.totalMinor - result.invoice.paidMinor, result.currency)}.</div>}
        {result.status === "FAILED" && <div className="form-error" role="alert">{result.failureReason ?? "The payment was not completed."} No money has been applied to your invoice.</div>}
        {result.status === "PENDING" && <p className="login-note">{attempt >= 5 ? "Still waiting for the provider. You can safely leave this page; your invoice will update once the payment settles." : "Checking again shortly…"}</p>}
        {result.note && <p className="login-note">{result.note}</p>}
        <p className="login-note">Reference: {result.reference}</p>
      </>}
      <Link className="primary-button invitation-link-button" href="/fees">Back to my invoices</Link>
    </div></section></main>;
}
