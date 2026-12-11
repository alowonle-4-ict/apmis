"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { errorMessage, GUIDELINE_MANAGER_ROLES, PROJECT_ROLES, useInstitutionWorkspace, WorkspaceLoading, WorkspaceShell } from "./workspace-shell";

type Guideline = { id: string; title: string; body: string; qualification: string | null; isRequired: boolean; isActive: boolean; updatedAt: string; _count: { acknowledgements: number } };
const QUALIFICATIONS: Record<string, string> = { UNDERGRADUATE: "Undergraduate", PGD: "PGD", MSC: "MSc", PHD: "PhD" };

export function Guidelines() {
  const workspace = useInstitutionWorkspace(PROJECT_ROLES);
  const [guidelines, setGuidelines] = useState<Guideline[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const institutionId = workspace?.institutionId ?? "";
  const canManage = workspace?.roles.some((role) => GUIDELINE_MANAGER_ROLES.includes(role)) ?? false;
  const base = `/institutions/${institutionId}/guidelines`;

  const load = useCallback(async () => { if (institutionId) setGuidelines(await apiRequest<Guideline[]>(`/institutions/${institutionId}/guidelines`)); }, [institutionId]);
  useEffect(() => { void Promise.resolve().then(load).catch((cause: unknown) => setError(errorMessage(cause, "Could not load guidelines."))); }, [load]);

  async function run(operation: () => Promise<unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); await load(); setNotice(message); return true; }
    catch (cause) { setError(errorMessage(cause)); return false; }
    finally { setBusy(false); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const qualification = String(data.get("qualification") ?? "");
    const payload = { title: String(data.get("title") ?? ""), body: String(data.get("body") ?? ""), isRequired: data.has("isRequired"), ...(qualification ? { qualification } : {}) };
    if (await run(() => apiRequest(base, { method: "POST", body: JSON.stringify(payload) }), "Guideline published.")) form.reset();
  }

  if (!workspace) return <WorkspaceLoading label="Opening guidelines…"/>;
  return <WorkspaceShell workspace={workspace} active="/guidelines" title="Guidelines">
    <div className="page-heading"><div><div className="eyebrow">{workspace.institutionName}</div><h1 className="page-title">Project guidelines</h1><p className="page-subtitle">Rules every project must follow. Students acknowledge each required guideline before their project can be registered.</p></div><span className="badge">{guidelines.filter((item) => item.isActive).length} active</span></div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}
    <section className="management-grid academic-grid">
      {canManage && <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Publish a guideline</h2><p className="panel-subtitle">Leave the qualification empty to apply it to every programme.</p></div></div>
        <form className="stack-create" onSubmit={(event) => void create(event)}>
          <input required name="title" minLength={3} maxLength={200} placeholder="e.g. Ethics approval before data collection" aria-label="Guideline title"/>
          <textarea required name="body" minLength={10} maxLength={20000} rows={5} placeholder="What the student must do, and how it will be checked." aria-label="Guideline text"/>
          <select name="qualification" defaultValue="" aria-label="Applies to"><option value="">All qualifications</option>{Object.entries(QUALIFICATIONS).map(([value, label]) => <option key={value} value={value}>{label} only</option>)}</select>
          <label className="checkbox-field"><input type="checkbox" name="isRequired" defaultChecked/> Required before registration</label>
          <button className="small-button" disabled={busy}>Publish guideline</button>
        </form>
      </article>}
      <article className="panel" style={canManage ? undefined : { gridColumn: "1 / -1" }}><div className="panel-head"><div><h2 className="panel-title">Guidelines</h2><p className="panel-subtitle">{canManage ? "Retired guidelines no longer apply to new registrations." : "Read these before submitting your project."}</p></div></div>
        <div className="structure-list">{guidelines.map((guideline) => <div className="structure-row" key={guideline.id} style={{ display: "block", opacity: guideline.isActive ? 1 : 0.6 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{guideline.title}</strong><span className={guideline.isRequired ? "badge amber" : "badge"}>{guideline.isRequired ? "Required" : "Advisory"}</span><span className="badge">{guideline.qualification ? QUALIFICATIONS[guideline.qualification] : "All qualifications"}</span>{!guideline.isActive && <span className="badge purple">Retired</span>}</div>
          <span style={{ display: "block", marginTop: 6, whiteSpace: "pre-wrap" }}>{guideline.body}</span>
          {canManage && <div className="inline-form" style={{ marginTop: 8 }}>
            <span className="form-help">{guideline._count.acknowledgements} acknowledgement{guideline._count.acknowledgements === 1 ? "" : "s"}</span>
            <button className="text-button" disabled={busy} onClick={() => void run(() => apiRequest(`${base}/${guideline.id}`, { method: "PATCH", body: JSON.stringify({ isRequired: !guideline.isRequired }) }), "Guideline updated.")}>{guideline.isRequired ? "Make advisory" : "Make required"}</button>
            <button className="text-button" disabled={busy} onClick={() => void run(() => apiRequest(`${base}/${guideline.id}`, { method: "PATCH", body: JSON.stringify({ isActive: !guideline.isActive }) }), guideline.isActive ? "Guideline retired." : "Guideline reinstated.")}>{guideline.isActive ? "Retire" : "Reinstate"}</button>
          </div>}
        </div>)}{!guidelines.length && <p className="empty-state">No guidelines published yet.</p>}</div>
      </article>
    </section>
  </WorkspaceShell>;
}
