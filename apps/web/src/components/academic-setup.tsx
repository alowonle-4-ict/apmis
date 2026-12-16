"use client";

import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { useRouter } from "next/navigation";
import { apiRequest, getCurrentUser, type CurrentUser } from "@/lib/api";
import { DepartmentImport } from "./department-import";

type Programme = { id: string; name: string; code: string; qualification: string };
type Department = { id: string; name: string; code: string; programmes: Programme[] };
type Faculty = { id: string; name: string; code: string; departments: Department[] };
type Session = { id: string; name: string; startsOn: string; endsOn: string; isCurrent: boolean };
type Settings = { academicYearStartMonth: number; timezone: string; allowCrossInstitutionComparison: boolean; similarityThresholdPercent: number };
type Structure = { faculties: Faculty[]; academicSessions: Session[]; settings: Settings | null };

const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function AcademicSetup() {
  const router = useRouter();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [institutionId, setInstitutionId] = useState("");
  const [structure, setStructure] = useState<Structure>({ faculties: [], academicSessions: [], settings: null });
  const [settings, setSettings] = useState<Settings>({ academicYearStartMonth: 9, timezone: "Africa/Lagos", allowCrossInstitutionComparison: false, similarityThresholdPercent: 40 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (id: string) => {
    const result = await apiRequest<Structure>(`/institutions/${id}/structure`);
    setStructure(result);
    // Keep only the editable fields: the API rejects id, institutionId and timestamps on update.
    if (result.settings) {
      const { academicYearStartMonth, timezone, allowCrossInstitutionComparison, similarityThresholdPercent } = result.settings;
      setSettings({ academicYearStartMonth, timezone, allowCrossInstitutionComparison, similarityThresholdPercent });
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void getCurrentUser().then(async (current) => {
      if (!alive) return;
      if (!current) { router.replace("/login"); return; }
      const membership = current.roles.find((role) => role.role === "INSTITUTION_ADMIN" && role.institutionId && role.institution);
      if (!membership?.institutionId) { router.replace("/dashboard"); return; }
      setUser(current); setInstitutionId(membership.institutionId);
      try { await load(membership.institutionId); } catch (cause) { if (alive) setError(cause instanceof Error ? cause.message : "Could not load academic setup."); }
    }).catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : "Could not load academic setup."); });
    return () => { alive = false; };
  }, [load, router]);

  async function save<T>(operation: () => Promise<T>, message: string, reload = true): Promise<boolean> {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); if (reload && institutionId) await load(institutionId); setNotice(message); return true; }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The request could not be completed."); return false; }
    finally { setBusy(false); }
  }

  async function createItem(event: FormEvent<HTMLFormElement>, path: string, message: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const payload: Record<string, string | boolean> = {};
    formData.forEach((value, key) => { payload[key] = String(value); });
    if (formData.has("isCurrent")) payload.isCurrent = true;
    const ok = await save(() => apiRequest(`/institutions/${institutionId}/${path}`, { method: "POST", body: JSON.stringify(payload) }), message);
    if (ok) form.reset();
  }

  if (!user || !institutionId) return <main className="loading-screen"><div className="loading-mark">A</div><p>Opening academic setup…</p></main>;
  const institution = user.roles.find((role) => role.institutionId === institutionId)?.institution;

  return <div className="app-layout">
    <aside className="sidebar"><a href="/dashboard" className="brand"><span className="brand-mark">A</span><span>APMIS</span></a><div className="nav-label">Workspace</div><nav aria-label="Main navigation"><a className="nav-link" href="/dashboard">Overview</a><a className="nav-link active" href="/settings/academic" aria-current="page">Academic setup</a></nav><div className="sidebar-bottom"><div className="institution-mini">{institution?.name ?? "Institution workspace"}</div><div className="sidebar-hint">Institution settings</div></div></aside>
    <div className="main-area"><header className="topbar"><div className="crumb">Workspace <span aria-hidden="true"> / </span><strong>Academic setup</strong></div><div className="top-actions"><span className="profile-name">{user.fullName}</span></div></header>
      <main className="content"><div className="page-heading"><div><div className="eyebrow">{institution?.name ?? "Institution"}</div><h1 className="page-title">Academic setup</h1><p className="page-subtitle">Configure the institutional structure and academic calendar for this workspace.</p></div><span className="badge green">Tenant scoped</span></div>
        {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}
        <section className="management-grid academic-grid">
          <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Faculties</h2><p className="panel-subtitle">Top level academic units.</p></div><span className="badge">{structure.faculties.length}</span></div><form className="inline-create" onSubmit={(event) => void createItem(event, "faculties", "Faculty added.")}><input required name="name" minLength={2} maxLength={120} placeholder="Faculty name" aria-label="Faculty name"/><input required name="code" pattern="[A-Za-z0-9_-]{2,32}" placeholder="Code" aria-label="Faculty code"/><button className="small-button" disabled={busy}>Add</button></form><div className="structure-list">{structure.faculties.map((faculty) => <div className="structure-row" key={faculty.id}><strong>{faculty.name}</strong><span>{faculty.code}</span></div>)}{!structure.faculties.length && <p className="empty-state">No faculties added.</p>}</div></article>
          <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Departments</h2><p className="panel-subtitle">Each department belongs to a faculty in this workspace.</p></div><span className="badge">{structure.faculties.reduce((sum, faculty) => sum + faculty.departments.length, 0)}</span></div><form className="stack-create" onSubmit={(event) => void createItem(event, "departments", "Department added.")}><select name="facultyId" required defaultValue=""><option value="" disabled>Choose faculty</option>{structure.faculties.map((faculty) => <option key={faculty.id} value={faculty.id}>{faculty.name}</option>)}</select><input required name="name" minLength={2} maxLength={120} placeholder="Department name" aria-label="Department name"/><div className="inline-form"><input required name="code" pattern="[A-Za-z0-9_-]{2,32}" placeholder="Code" aria-label="Department code"/><button className="small-button" disabled={busy}>Add department</button></div></form><DepartmentImport institutionId={institutionId} faculties={structure.faculties} onImported={async (message) => { await load(institutionId); setError(""); setNotice(message); }}/><div className="structure-list">{structure.faculties.flatMap((faculty) => faculty.departments.map((department) => <div className="structure-row" key={department.id}><strong>{department.name}</strong><span>{department.code} · {faculty.name}</span></div>))}{!structure.faculties.some((faculty) => faculty.departments.length) && <p className="empty-state">No departments added.</p>}</div></article>
          <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Programmes</h2><p className="panel-subtitle">Qualification and department are recorded per programme.</p></div><span className="badge">{structure.faculties.reduce((sum, faculty) => sum + faculty.departments.reduce((inner, department) => inner + department.programmes.length, 0), 0)}</span></div><form className="stack-create" onSubmit={(event) => void createItem(event, "programmes", "Programme added.")}><select name="departmentId" required defaultValue=""><option value="" disabled>Choose department</option>{structure.faculties.flatMap((faculty) => faculty.departments.map((department) => <option key={department.id} value={department.id}>{department.name} · {faculty.name}</option>))}</select><input required name="name" minLength={2} maxLength={120} placeholder="Programme name" aria-label="Programme name"/><div className="form-row"><input required name="code" pattern="[A-Za-z0-9_-]{2,32}" placeholder="Code" aria-label="Programme code"/><select name="qualification" required defaultValue="UNDERGRADUATE"><option value="UNDERGRADUATE">Undergraduate</option><option value="PGD">PGD</option><option value="MSC">MSc</option><option value="PHD">PhD</option></select></div><button className="small-button" disabled={busy}>Add programme</button></form><div className="structure-list">{structure.faculties.flatMap((faculty) => faculty.departments.flatMap((department) => department.programmes.map((programme) => <div className="structure-row" key={programme.id}><strong>{programme.name}</strong><span>{programme.qualification} · {department.name}</span></div>)))}</div></article>
          <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Academic sessions</h2><p className="panel-subtitle">A workspace can have only one current session.</p></div><span className="badge">{structure.academicSessions.length}</span></div><form className="stack-create" onSubmit={(event) => void createItem(event, "sessions", "Academic session added.")}><input required name="name" minLength={3} maxLength={40} placeholder="e.g. 2026/2027" aria-label="Session name"/><div className="form-row"><label className="field"><span>Starts</span><input required type="date" name="startsOn"/></label><label className="field"><span>Ends</span><input required type="date" name="endsOn"/></label></div><label className="checkbox-field"><input type="checkbox" name="isCurrent"/> Set as current session</label><button className="small-button" disabled={busy}>Add session</button></form><div className="structure-list">{structure.academicSessions.map((session) => <div className="structure-row" key={session.id}><strong>{session.name} {session.isCurrent && <span className="badge green">Current</span>}</strong><span>{new Date(session.startsOn).toLocaleDateString()} – {new Date(session.endsOn).toLocaleDateString()}</span></div>)}{!structure.academicSessions.length && <p className="empty-state">No academic sessions added.</p>}</div></article>
          <article className="panel settings-panel"><div className="panel-head"><div><h2 className="panel-title">Institution settings</h2><p className="panel-subtitle">These defaults apply only to this institution.</p></div></div><form className="management-form" onSubmit={(event) => { event.preventDefault(); void save(() => apiRequest(`/institutions/${institutionId}/settings`, { method: "PATCH", body: JSON.stringify(settings) }), "Institution settings saved."); }}><label className="field"><span>Academic year starts in</span><select value={settings.academicYearStartMonth} onChange={(event) => setSettings({ ...settings, academicYearStartMonth: Number(event.target.value) })}>{monthNames.map((name, index) => <option key={name} value={index + 1}>{name}</option>)}</select></label><label className="field"><span>Timezone</span><input value={settings.timezone} maxLength={80} onChange={(event) => setSettings({ ...settings, timezone: event.target.value })}/></label><label className="field"><span>Similarity threshold for registration (%)</span><input type="number" min={20} max={95} step={1} value={settings.similarityThresholdPercent} onChange={(event) => setSettings({ ...settings, similarityThresholdPercent: Number(event.target.value) })}/><small className="form-help">Projects at or above this similarity to an existing project need a recorded override reason to register.</small></label><label className="checkbox-field"><input type="checkbox" checked={settings.allowCrossInstitutionComparison} onChange={(event) => setSettings({ ...settings, allowCrossInstitutionComparison: event.target.checked })}/> Allow cross institution project comparison when a future data-sharing agreement exists</label><button className="primary-button" disabled={busy}>{busy ? "Saving…" : "Save settings"}</button></form></article>
        </section>
      </main>
    </div>
  </div>;
}
