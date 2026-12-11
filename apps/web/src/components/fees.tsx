"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { errorMessage, useInstitutionWorkspace, WorkspaceLoading, WorkspaceShell } from "./workspace-shell";

export const FEE_ROLES = ["INSTITUTION_ADMIN", "POSTGRADUATE_COORDINATOR", "STUDENT"];
const MANAGER = ["INSTITUTION_ADMIN", "POSTGRADUATE_COORDINATOR"];
const POSTGRADUATE = ["PGD", "MSC", "PHD"];
const CURRENCIES = ["NGN", "GHS", "KES", "ZAR", "USD"];

type FeeItem = { id: string; code: string; name: string; amountMinor: number; currency: string; qualification: string | null; isActive: boolean };
type Payment = { id: string; provider: "PAYSTACK" | "MANUAL"; reference: string; amountMinor: number; currency: string; status: "PENDING" | "SUCCESS" | "FAILED"; verifiedAt: string | null; providerChannel: string | null; failureReason: string | null; note: string | null; createdAt: string; verifiedBy: { fullName: string } | null };
type Invoice = {
  id: string; number: string; currency: string; totalMinor: number; paidMinor: number; status: "ISSUED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED"; dueDate: string; note: string | null; createdAt: string;
  student: { matriculationNumber: string; user: { fullName: string }; programme: { name: string; qualification: string } }; academicSession: { name: string };
  lines: Array<{ id: string; description: string; amountMinor: number }>; payments: Payment[];
};
type Summary = { byCurrency: Array<{ currency: string; invoices: number; billedMinor: number; collectedMinor: number; outstandingMinor: number }>; byStatus: Record<string, number>; onlinePaymentsConfigured: boolean };
type Student = { id: string; matriculationNumber: string; user: { fullName: string }; programme: { name: string; qualification: string } };
type Structure = { academicSessions: Array<{ id: string; name: string; isCurrent: boolean }> };

export const money = (minor: number, currency: string) => new Intl.NumberFormat("en", { style: "currency", currency, currencyDisplay: "code" }).format(minor / 100);
const toMinor = (value: FormDataEntryValue | null) => Math.round(Number(String(value ?? "").replace(/,/g, "")) * 100);
const STATUS: Record<Invoice["status"], { label: string; badge: string }> = { ISSUED: { label: "Unpaid", badge: "badge amber" }, PARTIALLY_PAID: { label: "Part paid", badge: "badge blue" }, PAID: { label: "Paid", badge: "badge green" }, CANCELLED: { label: "Cancelled", badge: "badge" } };
const PAYMENT_STATUS: Record<Payment["status"], string> = { PENDING: "badge amber", SUCCESS: "badge green", FAILED: "badge purple" };

export function Fees() {
  const workspace = useInstitutionWorkspace(FEE_ROLES);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [feeItems, setFeeItems] = useState<FeeItem[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [sessions, setSessions] = useState<Structure["academicSessions"]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const institutionId = workspace?.institutionId ?? "";
  const isManager = workspace?.roles.some((role) => MANAGER.includes(role)) ?? false;
  const base = `/institutions/${institutionId}`;

  const load = useCallback(async () => {
    if (!institutionId) return;
    const root = `/institutions/${institutionId}`;
    if (isManager) {
      const [invoiceList, items, totals, studentList, structure] = await Promise.all([
        apiRequest<Invoice[]>(`${root}/invoices`), apiRequest<FeeItem[]>(`${root}/fee-items`), apiRequest<Summary>(`${root}/invoices/summary`),
        apiRequest<Student[]>(`${root}/students`), apiRequest<Structure>(`${root}/structure`)
      ]);
      setInvoices(invoiceList); setFeeItems(items); setSummary(totals); setStudents(studentList.filter((student) => POSTGRADUATE.includes(student.programme.qualification))); setSessions(structure.academicSessions);
    } else {
      setInvoices(await apiRequest<Invoice[]>(`${root}/invoices`));
    }
  }, [institutionId, isManager]);
  useEffect(() => { void Promise.resolve().then(load).catch((cause: unknown) => setError(errorMessage(cause, "Could not load fees."))); }, [load]);

  async function run(operation: () => Promise<unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); await load(); setNotice(message); return true; }
    catch (cause) { setError(errorMessage(cause)); return false; }
    finally { setBusy(false); }
  }

  async function createFeeItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const qualification = String(data.get("qualification") ?? "");
    const payload = { code: String(data.get("code")), name: String(data.get("name")), amountMinor: toMinor(data.get("amount")), currency: String(data.get("currency")), ...(qualification ? { qualification } : {}) };
    if (await run(() => apiRequest(`${base}/fee-items`, { method: "POST", body: JSON.stringify(payload) }), "Fee item added.")) form.reset();
  }

  async function issueInvoice(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const payload = { studentProfileId: String(data.get("studentProfileId")), academicSessionId: String(data.get("academicSessionId")), feeItemIds: data.getAll("feeItemIds").map(String), dueDate: String(data.get("dueDate")), ...(String(data.get("note") ?? "").trim() ? { note: String(data.get("note")) } : {}) };
    if (!payload.feeItemIds.length) { setError("Choose at least one fee item."); return; }
    if (await run(() => apiRequest(`${base}/invoices`, { method: "POST", body: JSON.stringify(payload) }), "Invoice issued.")) form.reset();
  }

  async function payOnline(invoice: Invoice, form: HTMLFormElement) {
    const raw = String(new FormData(form).get("amount") ?? "").trim();
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await apiRequest<{ authorizationUrl: string }>(`${base}/invoices/${invoice.id}/payments/online`, { method: "POST", body: JSON.stringify(raw ? { amountMinor: toMinor(raw) } : {}) });
      const target = new URL(result.authorizationUrl);
      if (target.protocol !== "https:" || !target.hostname.endsWith("paystack.com")) throw new Error("Unexpected payment page address.");
      window.location.assign(target.toString());
    } catch (cause) { setError(errorMessage(cause)); setBusy(false); }
  }

  if (!workspace) return <WorkspaceLoading label="Opening fees & payments…"/>;
  const selected = invoices.find((invoice) => invoice.id === selectedId) ?? invoices[0];
  const today = new Date().toISOString().slice(0, 10);

  return <WorkspaceShell workspace={workspace} active="/fees" title="Fees & payments">
    <div className="page-heading"><div><div className="eyebrow">{workspace.institutionName}</div><h1 className="page-title">{isManager ? "Fees & payments" : "My invoices"}</h1><p className="page-subtitle">{isManager ? "Set postgraduate fees, issue invoices and track verified payments." : "Pay your postgraduate fees securely. Payments are confirmed with the payment provider before your balance changes."}</p></div></div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}

    {isManager && summary && <section className="stats-grid" aria-label="Fee totals">
      {summary.byCurrency.map((row) => <article className="stat-card" key={row.currency}><div className="stat-top"><span className="stat-label">Collected · {row.currency}</span></div><div className="stat-value stat-text">{money(row.collectedMinor, row.currency)}</div><div className="stat-foot">of {money(row.billedMinor, row.currency)} billed · {money(row.outstandingMinor, row.currency)} outstanding</div></article>)}
      <article className="stat-card"><div className="stat-top"><span className="stat-label">Invoices</span></div><div className="stat-value">{Object.values(summary.byStatus).reduce((sum, count) => sum + count, 0)}</div><div className="stat-foot">{summary.byStatus.PAID ?? 0} paid · {(summary.byStatus.ISSUED ?? 0) + (summary.byStatus.PARTIALLY_PAID ?? 0)} open</div></article>
      <article className="stat-card"><div className="stat-top"><span className="stat-label">Online payments</span></div><div className="stat-value stat-text">{summary.onlinePaymentsConfigured ? "Enabled" : "Not configured"}</div><div className="stat-foot">{summary.onlinePaymentsConfigured ? "Paystack" : "Set PAYSTACK_SECRET_KEY on the API"}</div></article>
    </section>}

    {isManager && <section className="management-grid academic-grid" style={{ marginTop: 18 }}>
      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Fee items</h2><p className="panel-subtitle">Repricing affects new invoices only.</p></div><span className="badge">{feeItems.filter((item) => item.isActive).length} active</span></div>
        <form className="stack-create" onSubmit={(event) => void createFeeItem(event)}>
          <div className="form-row"><input required name="code" pattern="[A-Za-z0-9_-]{2,32}" placeholder="Code, e.g. MSC-TUITION" aria-label="Fee code"/><input required name="name" minLength={2} maxLength={160} placeholder="Name" aria-label="Fee name"/></div>
          <div className="form-row"><input required name="amount" type="number" min={1} step="0.01" placeholder="Amount" aria-label="Amount"/><select name="currency" defaultValue="NGN" aria-label="Currency">{CURRENCIES.map((currency) => <option key={currency}>{currency}</option>)}</select></div>
          <select name="qualification" defaultValue="" aria-label="Applies to"><option value="">All postgraduate programmes</option><option value="PGD">PGD only</option><option value="MSC">MSc only</option><option value="PHD">PhD only</option></select>
          <button className="small-button" disabled={busy}>Add fee item</button>
        </form>
        <div className="structure-list">{feeItems.map((item) => <div className="structure-row" key={item.id} style={{ opacity: item.isActive ? 1 : 0.55 }}><strong>{item.name} <span className="badge">{item.code}</span></strong><span>{money(item.amountMinor, item.currency)} · {item.qualification ?? "All PG"} · <button className="text-button" disabled={busy} onClick={() => void run(() => apiRequest(`${base}/fee-items/${item.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !item.isActive }) }), item.isActive ? "Fee item deactivated." : "Fee item reactivated.")}>{item.isActive ? "Deactivate" : "Reactivate"}</button></span></div>)}{!feeItems.length && <p className="empty-state">No fee items yet.</p>}</div>
      </article>
      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Issue an invoice</h2><p className="panel-subtitle">Postgraduate students only. Items must share a currency.</p></div></div>
        <form className="stack-create" onSubmit={(event) => void issueInvoice(event)}>
          <select required name="studentProfileId" defaultValue="" aria-label="Student"><option value="" disabled>{students.length ? "Choose student" : "No postgraduate student profiles"}</option>{students.map((student) => <option key={student.id} value={student.id}>{student.user.fullName} · {student.matriculationNumber} · {student.programme.qualification}</option>)}</select>
          <select required name="academicSessionId" defaultValue={sessions.find((session) => session.isCurrent)?.id ?? ""} aria-label="Session"><option value="" disabled>Choose session</option>{sessions.map((session) => <option key={session.id} value={session.id}>{session.name}</option>)}</select>
          <fieldset style={{ border: 0, padding: 0, margin: 0 }}><legend className="form-help">Fee items</legend>{feeItems.filter((item) => item.isActive).map((item) => <label className="checkbox-field" key={item.id}><input type="checkbox" name="feeItemIds" value={item.id}/> {item.name} · {money(item.amountMinor, item.currency)}{item.qualification ? ` · ${item.qualification}` : ""}</label>)}</fieldset>
          <label className="field"><span>Due date</span><input required type="date" name="dueDate" min={today}/></label>
          <input name="note" maxLength={1000} placeholder="Note on invoice (optional)" aria-label="Invoice note"/>
          <button className="small-button" disabled={busy || !students.length || !feeItems.some((item) => item.isActive)}>Issue invoice</button>
        </form>
      </article>
    </section>}

    <section className="columns" style={{ marginTop: 18 }}>
      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Invoices</h2><p className="panel-subtitle">Most recent first.</p></div><span className="badge">{invoices.length}</span></div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Invoice</th>{isManager && <th>Student</th>}<th>Total</th><th>Paid</th><th>Due</th><th>Status</th></tr></thead><tbody>
          {invoices.map((invoice) => <tr key={invoice.id} onClick={() => setSelectedId(invoice.id)} style={{ cursor: "pointer", background: invoice.id === selected?.id ? "#f5f8ff" : undefined }}><td><button type="button" className="text-button" onClick={() => setSelectedId(invoice.id)}>{invoice.number}</button></td>{isManager && <td>{invoice.student.user.fullName}</td>}<td>{money(invoice.totalMinor, invoice.currency)}</td><td>{money(invoice.paidMinor, invoice.currency)}</td><td>{new Date(invoice.dueDate).toLocaleDateString()}</td><td><span className={STATUS[invoice.status].badge}>{STATUS[invoice.status].label}</span></td></tr>)}
        </tbody></table>{!invoices.length && <p className="empty-state">No invoices yet.</p>}</div>
      </article>

      <article className="panel">{selected ? <>
        <div className="panel-head"><div><h2 className="panel-title">{selected.number}</h2><p className="panel-subtitle">{selected.student.user.fullName} · {selected.student.matriculationNumber} · {selected.student.programme.name} · {selected.academicSession.name}</p></div><span className={STATUS[selected.status].badge}>{STATUS[selected.status].label}</span></div>
        <div className="structure-list">
          {selected.lines.map((line) => <div className="structure-row" key={line.id}><strong>{line.description}</strong><span>{money(line.amountMinor, selected.currency)}</span></div>)}
          <div className="structure-row"><strong>Total · paid · balance</strong><span>{money(selected.totalMinor, selected.currency)} · {money(selected.paidMinor, selected.currency)} · <strong>{money(selected.totalMinor - selected.paidMinor, selected.currency)}</strong></span></div>
          {selected.note && <div className="structure-row"><strong>Note</strong><span>{selected.note}</span></div>}
        </div>
        {!isManager && (selected.status === "ISSUED" || selected.status === "PARTIALLY_PAID") && <form className="inline-form" style={{ marginTop: 14 }} onSubmit={(event) => { event.preventDefault(); void payOnline(selected, event.currentTarget); }}>
          <input name="amount" type="number" min={1} step="0.01" max={(selected.totalMinor - selected.paidMinor) / 100} placeholder={`Full balance ${money(selected.totalMinor - selected.paidMinor, selected.currency)}`} aria-label="Amount to pay"/>
          <button className="primary-button" disabled={busy}>{busy ? "Opening Paystack…" : "Pay securely"}</button>
        </form>}
        {isManager && (selected.status === "ISSUED" || selected.status === "PARTIALLY_PAID") && <form className="stack-create" style={{ marginTop: 14 }} onSubmit={(event) => {
          event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
          void run(() => apiRequest(`${base}/invoices/${selected.id}/payments/manual`, { method: "POST", body: JSON.stringify({ amountMinor: toMinor(data.get("amount")), reference: String(data.get("reference")), note: String(data.get("note")) }) }), "Bank payment recorded.").then((ok) => { if (ok) form.reset(); });
        }}>
          <p className="form-help">Record a bank transfer only after confirming it on the institution&apos;s bank statement.</p>
          <div className="form-row"><input required name="amount" type="number" min={0.01} step="0.01" max={(selected.totalMinor - selected.paidMinor) / 100} placeholder="Amount received" aria-label="Amount received"/><input required name="reference" pattern="[A-Za-z0-9_-]{4,60}" placeholder="Bank reference" aria-label="Bank reference"/></div>
          <input required name="note" minLength={5} maxLength={1000} placeholder="How it was confirmed, e.g. statement line 14 Dec" aria-label="Confirmation note"/>
          <button className="small-button" disabled={busy}>Record bank payment</button>
        </form>}
        {isManager && selected.status === "ISSUED" && selected.paidMinor === 0 && <button className="subtle-button" style={{ marginTop: 10 }} disabled={busy} onClick={() => { if (window.confirm(`Cancel invoice ${selected.number}? This cannot be undone.`)) void run(() => apiRequest(`${base}/invoices/${selected.id}/cancel`, { method: "POST" }), "Invoice cancelled."); }}>Cancel invoice</button>}
        <h3 className="panel-title" style={{ marginTop: 18, fontSize: 13 }}>Payments</h3>
        <div className="structure-list">{selected.payments.map((payment) => <div className="structure-row" key={payment.id} style={{ display: "block" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{money(payment.amountMinor, payment.currency)}</strong><span className={PAYMENT_STATUS[payment.status]}>{payment.status === "SUCCESS" ? "Verified" : payment.status === "PENDING" ? "Awaiting confirmation" : "Failed"}</span><span className="badge">{payment.provider === "MANUAL" ? "Bank transfer" : `Paystack${payment.providerChannel ? ` · ${payment.providerChannel}` : ""}`}</span></div>
          <span style={{ display: "block", marginTop: 4 }}>{payment.reference} · {new Date(payment.createdAt).toLocaleString()}{payment.verifiedBy ? ` · recorded by ${payment.verifiedBy.fullName}` : ""}</span>
          {payment.failureReason && <span style={{ display: "block" }}>{payment.failureReason}</span>}
          {payment.note && <span style={{ display: "block" }}>{payment.note}</span>}
          {payment.status === "PENDING" && payment.provider === "PAYSTACK" && <button className="text-button" disabled={busy} onClick={() => void run(() => apiRequest("/payments/verify", { method: "POST", body: JSON.stringify({ reference: payment.reference }) }), "Payment status refreshed.")}>Check status</button>}
        </div>)}{!selected.payments.length && <p className="empty-state">No payments yet.</p>}</div>
      </> : <p className="empty-state">Select an invoice.</p>}</article>
    </section>
  </WorkspaceShell>;
}
