"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, getCurrentUser, type CurrentUser } from "@/lib/api";
import { InstitutionImport } from "./institution-import";

type Plan = { id: string; code: string; name: string; description: string; monthlyPriceMinor: number; currency: string; maxUsers: number; maxProjects: number; storageLimitGb: number; active: boolean };
type AdminAssignmentResult = { invitationUrl?: string; email?: string; alreadyAssigned?: boolean };
type Institution = {
  id: string; name: string; slug: string; country: string; currency: string; status: "PENDING" | "ACTIVE" | "SUSPENDED"; createdAt: string;
  _count: { users: number; faculties: number; departments: number; programmes: number };
  subscriptions: Array<{ id: string; status: string; plan: Plan }>;
};
type InstitutionForm = { name: string; slug: string; country: string; currency: string; planId: string };
type PlanForm = { code: string; name: string; description: string; monthlyPriceMinor: string; currency: string; maxUsers: string; maxProjects: string; storageLimitGb: string };

const emptyInstitution: InstitutionForm = { name: "", slug: "", country: "NG", currency: "NGN", planId: "" };
const emptyPlan: PlanForm = { code: "", name: "", description: "", monthlyPriceMinor: "0", currency: "NGN", maxUsers: "100", maxProjects: "500", storageLimitGb: "20" };
const statusLabel: Record<Institution["status"], string> = { PENDING: "Pending activation", ACTIVE: "Active", SUSPENDED: "Suspended" };

export function InstitutionManagement() {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [institutions, setInstitutions] = useState<Institution[]>([]);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [institutionForm, setInstitutionForm] = useState(emptyInstitution);
  const [planForm, setPlanForm] = useState(emptyPlan);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [invitationUrl, setInvitationUrl] = useState("");

  const load = useCallback(async () => {
    const [nextInstitutions, nextPlans] = await Promise.all([
      apiRequest<Institution[]>("/admin/institutions"),
      apiRequest<Plan[]>("/admin/plans")
    ]);
    setInstitutions(nextInstitutions);
    setPlans(nextPlans);
    setInstitutionForm((form) => ({ ...form, planId: form.planId || nextPlans.find((plan) => plan.active)?.id || "" }));
  }, []);

  useEffect(() => {
    let alive = true;
    void getCurrentUser().then(async (current) => {
      if (!alive) return;
      if (!current) { router.replace("/login"); return; }
      setUser(current);
      if (!current.roles.some((role) => role.role === "SAAS_SUPER_ADMIN" && role.institutionId === null)) { router.replace("/dashboard"); return; }
      try { await load(); } catch (cause) { if (alive) setError(cause instanceof Error ? cause.message : "Could not load institution data."); }
    }).catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : "Could not load institution data."); });
    return () => { alive = false; };
  }, [load, router]);

  async function submit<T>(operation: () => Promise<T>, success: string, after?: (result: T) => void): Promise<boolean> {
    setBusy(true); setError(""); setNotice("");
    try { const result = await operation(); after?.(result); await load(); setNotice(success); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The request could not be completed."); return false; }
    finally { setBusy(false); }
  }

  async function createInstitution(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const slug = institutionForm.slug.trim() || institutionForm.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    await submit(() => apiRequest<Institution>("/admin/institutions", { method: "POST", body: JSON.stringify({ ...institutionForm, name: institutionForm.name.trim(), slug, planId: institutionForm.planId || undefined }) }), "Institution registered. Activate its workspace when ready.", () => setInstitutionForm(emptyInstitution));
  }

  async function createPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = { ...planForm, monthlyPriceMinor: Number(planForm.monthlyPriceMinor), maxUsers: Number(planForm.maxUsers), maxProjects: Number(planForm.maxProjects), storageLimitGb: Number(planForm.storageLimitGb) };
    await submit(() => apiRequest<Plan>("/admin/plans", { method: "POST", body: JSON.stringify(payload) }), "Subscription plan created.", () => setPlanForm(emptyPlan));
  }

  async function changeStatus(institution: Institution, status: Institution["status"]) {
    await submit(() => apiRequest<Institution>(`/admin/institutions/${institution.id}/status`, { method: "PATCH", body: JSON.stringify({ status }) }), `${institution.name} status updated.`);
  }

  async function changePlan(institution: Institution, planId: string) {
    if (!planId) return;
    await submit(() => apiRequest(`/admin/institutions/${institution.id}/subscriptions`, { method: "POST", body: JSON.stringify({ planId }) }), `Plan updated for ${institution.name}.`);
  }

  async function copyInvitation() {
    try { await navigator.clipboard.writeText(invitationUrl); setNotice("Invitation link copied. Send it using a secure channel."); }
    catch { setNotice("Select the invitation link and copy it to your clipboard."); }
  }

  async function linkAdmin(event: FormEvent<HTMLFormElement>, institution: Institution) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const ok = await submit(() => apiRequest<AdminAssignmentResult>(`/admin/institutions/${institution.id}/admins`, { method: "POST", body: JSON.stringify({ email }) }), `Administrator invitation or access assignment completed for ${institution.name}.`, (result) => setInvitationUrl(result.invitationUrl ?? ""));
    if (ok) form.reset();
  }

  if (!user) return <main className="loading-screen"><div className="loading-mark">A</div><p>Opening institution management…</p></main>;

  return <div className="app-layout">
    <aside className="sidebar"><a href="/dashboard" className="brand"><span className="brand-mark">A</span><span>APMIS</span></a><div className="nav-label">Platform</div><nav aria-label="Main navigation"><a className="nav-link" href="/dashboard">Overview</a><a className="nav-link active" href="/admin/institutions" aria-current="page">Institutions</a></nav><div className="sidebar-bottom"><div className="institution-mini">APMIS platform</div><div className="sidebar-hint">SaaS administration</div></div></aside>
    <div className="main-area"><header className="topbar"><div className="crumb">Platform <span aria-hidden="true"> / </span><strong>Institutions</strong></div><div className="top-actions"><span className="profile-name">{user.fullName}</span></div></header>
      <main className="content">
        <div className="page-heading"><div><div className="eyebrow">SaaS administration</div><h1 className="page-title">Institutions & plans</h1><p className="page-subtitle">Register tenant workspaces, activate access and manage subscription plans.</p></div><span className="badge blue">{institutions.length} institutions</span></div>
        {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}{invitationUrl && <div className="invite-link-box"><div><strong>One-time administrator invite</strong><p>Send this link to the invited person using a secure channel. It expires in 72 hours and is shown only here.</p></div><div className="inline-form"><input readOnly aria-label="Administrator invitation link" value={invitationUrl} onFocus={(event) => event.currentTarget.select()}/><button type="button" className="small-button" onClick={() => void copyInvitation()}>Copy link</button></div></div>}
        <section className="panel"><div className="panel-head"><div><h2 className="panel-title">Institution registry</h2><p className="panel-subtitle">New workspaces start pending. Activate only after tenant setup is reviewed.</p></div></div>
          <div className="table-wrap"><table className="data-table"><thead><tr><th>Institution</th><th>Status</th><th>Plan</th><th>Structure</th><th>Assign administrator</th><th>Workspace</th></tr></thead><tbody>
            {institutions.map((institution) => <tr key={institution.id}><td><strong>{institution.name}</strong><div className="person-meta">{institution.slug} · {institution.country}</div></td><td><span className={`badge ${institution.status === "ACTIVE" ? "green" : institution.status === "PENDING" ? "amber" : ""}`}>{statusLabel[institution.status]}</span></td><td><select aria-label={`Plan for ${institution.name}`} value={institution.subscriptions[0]?.plan.id ?? ""} onChange={(event) => void changePlan(institution, event.target.value)} disabled={busy}><option value="">No plan</option>{plans.filter((plan) => plan.active).map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select><div className="person-meta">{institution.subscriptions[0]?.status ?? "Unassigned"}</div></td><td>{institution._count.faculties} faculties · {institution._count.departments} departments · {institution._count.programmes} programmes</td><td><form className="inline-form" onSubmit={(event) => void linkAdmin(event, institution)}><input type="email" name="email" required aria-label={`Existing APMIS account email for ${institution.name}`} placeholder="Existing account email"/><button className="small-button" disabled={busy}>Assign</button></form></td><td><select aria-label={`Status for ${institution.name}`} value={institution.status} disabled={busy} onChange={(event) => void changeStatus(institution, event.target.value as Institution["status"])}><option value="PENDING">Pending</option><option value="ACTIVE">Active</option><option value="SUSPENDED">Suspended</option></select></td></tr>)}
            {!institutions.length && <tr><td colSpan={6}>No institutions registered yet.</td></tr>}
          </tbody></table></div>
        </section>
        <section className="management-grid">
          <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Register an institution</h2><p className="panel-subtitle">The institution and trial subscription are created together.</p></div></div>
            <form className="management-form" onSubmit={(event) => void createInstitution(event)}><label className="field"><span>Institution name</span><input required minLength={2} maxLength={160} value={institutionForm.name} onChange={(event) => setInstitutionForm({ ...institutionForm, name: event.target.value })}/></label><div className="form-row"><label className="field"><span>Slug (optional)</span><input maxLength={70} pattern="[a-z0-9]+(-[a-z0-9]+)*" value={institutionForm.slug} onChange={(event) => setInstitutionForm({ ...institutionForm, slug: event.target.value })} placeholder="generated-from-name"/></label><label className="field"><span>Country</span><input required maxLength={2} minLength={2} pattern="[A-Za-z]{2}" value={institutionForm.country} onChange={(event) => setInstitutionForm({ ...institutionForm, country: event.target.value.toUpperCase() })}/></label></div><div className="form-row"><label className="field"><span>Currency</span><input required maxLength={3} minLength={3} pattern="[A-Za-z]{3}" value={institutionForm.currency} onChange={(event) => setInstitutionForm({ ...institutionForm, currency: event.target.value.toUpperCase() })}/></label><label className="field"><span>Initial plan</span><select value={institutionForm.planId} onChange={(event) => setInstitutionForm({ ...institutionForm, planId: event.target.value })}><option value="">Pilot plan</option>{plans.filter((plan) => plan.active).map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}</select></label></div><button className="primary-button" disabled={busy || !plans.some((plan) => plan.active)}>{busy ? "Saving…" : "Register institution"}</button>{!plans.some((plan) => plan.active) && <p className="form-help">Create an active subscription plan before registering an institution.</p>}</form>
          </article>
          <InstitutionImport plans={plans} onImported={async (message) => { await load(); setError(""); setInvitationUrl(""); setNotice(message); }}/>
          <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Subscription plans</h2><p className="panel-subtitle">Prices are stored in minor currency units (for NGN, kobo).</p></div></div>
            <div className="plan-list">{plans.map((plan) => <div className="plan-row" key={plan.id}><span><strong>{plan.name}</strong><small>{plan.code} · {plan.maxUsers} users · {plan.maxProjects} projects · {plan.storageLimitGb} GB</small></span><strong>{plan.currency} {(plan.monthlyPriceMinor / 100).toLocaleString()}</strong><button className="text-button" disabled={busy} onClick={() => void submit(() => apiRequest(`/admin/plans/${plan.id}`, { method: "PATCH", body: JSON.stringify({ active: !plan.active }) }), `${plan.name} plan ${plan.active ? "deactivated" : "activated"}.`)}>{plan.active ? "Deactivate" : "Activate"}</button></div>)}</div>
            <details className="plan-create"><summary>Create a plan</summary><form className="management-form" onSubmit={(event) => void createPlan(event)}><label className="field"><span>Plan name</span><input required value={planForm.name} onChange={(event) => setPlanForm({ ...planForm, name: event.target.value, code: planForm.code || event.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") })}/></label><div className="form-row"><label className="field"><span>Plan code</span><input required pattern="[a-z0-9]+(-[a-z0-9]+)*" value={planForm.code} onChange={(event) => setPlanForm({ ...planForm, code: event.target.value })}/></label><label className="field"><span>Monthly price (minor units)</span><input required type="number" min="0" value={planForm.monthlyPriceMinor} onChange={(event) => setPlanForm({ ...planForm, monthlyPriceMinor: event.target.value })}/></label></div><label className="field"><span>Description</span><input maxLength={500} value={planForm.description} onChange={(event) => setPlanForm({ ...planForm, description: event.target.value })}/></label><div className="form-row"><label className="field"><span>Currency</span><input required maxLength={3} minLength={3} value={planForm.currency} onChange={(event) => setPlanForm({ ...planForm, currency: event.target.value.toUpperCase() })}/></label><label className="field"><span>Max users</span><input required type="number" min="1" value={planForm.maxUsers} onChange={(event) => setPlanForm({ ...planForm, maxUsers: event.target.value })}/></label></div><div className="form-row"><label className="field"><span>Max projects</span><input required type="number" min="0" value={planForm.maxProjects} onChange={(event) => setPlanForm({ ...planForm, maxProjects: event.target.value })}/></label><label className="field"><span>Storage limit (GB)</span><input required type="number" min="1" value={planForm.storageLimitGb} onChange={(event) => setPlanForm({ ...planForm, storageLimitGb: event.target.value })}/></label></div><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Create plan"}</button></form></details>
          </article>
        </section>
      </main>
    </div>
  </div>;
}
