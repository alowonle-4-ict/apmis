"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { errorMessage } from "./workspace-shell";

type Kind = "INTERNAL" | "EXTERNAL";
type Recommendation = "PASS" | "MINOR_CORRECTIONS" | "MAJOR_CORRECTIONS" | "FAIL";
type Assessor = { id: string; kind: Kind; isActive: boolean; assignedAt: string; submittedThisRound: boolean; user: { id: string; fullName: string; email: string } };
type Report = { id: string; kind: Kind; round: number; score: number; recommendation: Recommendation; comments: string; submittedAt: string; assessor: { id: string | null; fullName: string } };
type StageEvent = { id: string; fromStatus: string; toStatus: string; round: number; note: string | null; createdAt: string; actor: string };
type Overview = {
  status: string; round: number; completedAt: string | null; isManager: boolean; canSubmit: boolean;
  myAssignments: Array<{ id: string; kind: Kind }>;
  summary: { activeInternal: number; activeExternal: number; internalPending: number; externalPending: number };
  assessors: Assessor[]; reports: Report[]; events: StageEvent[];
};
type Candidate = { id: string; fullName: string; email: string; kind: Kind };

const KIND_LABEL: Record<Kind, string> = { INTERNAL: "Internal assessor", EXTERNAL: "External examiner" };
export const RECOMMENDATION: Record<Recommendation, { label: string; badge: string }> = {
  PASS: { label: "Pass", badge: "badge green" },
  MINOR_CORRECTIONS: { label: "Minor corrections", badge: "badge amber" },
  MAJOR_CORRECTIONS: { label: "Major corrections", badge: "badge purple" },
  FAIL: { label: "Fail", badge: "badge purple" }
};
const STAGE_LABEL: Record<string, string> = { DRAFT: "Draft", REGISTERED: "Registered", ON_HOLD: "On hold", INTERNAL_ASSESSMENT: "Internal assessment", EXTERNAL_EXAMINATION: "External examination", COMPLETED: "Completed" };

export function ProjectAssessment({ institutionId, projectId, refreshKey, onStageChange }: { institutionId: string; projectId: string; refreshKey: number; onStageChange: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const base = `/institutions/${institutionId}/projects/${projectId}`;

  const load = useCallback(async () => {
    const next = await apiRequest<Overview>(`${base}/assessment`);
    setOverview(next);
    if (next.isManager) setCandidates(await apiRequest<Candidate[]>(`/institutions/${institutionId}/assessors`));
  }, [base, institutionId]);
  useEffect(() => { void Promise.resolve().then(load).catch((cause: unknown) => setError(errorMessage(cause, "Could not load assessment."))); }, [load, refreshKey]);

  async function run(operation: () => Promise<unknown>, message: string, stageChanged = false) {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); await load(); setNotice(message); if (stageChanged) onStageChange(); return true; }
    catch (cause) { setError(errorMessage(cause)); return false; }
    finally { setBusy(false); }
  }

  function advance(action: "START_INTERNAL" | "START_EXTERNAL" | "COMPLETE" | "RETURN_FOR_CORRECTIONS", message: string) {
    let note: string | undefined;
    if (action === "RETURN_FOR_CORRECTIONS") {
      note = window.prompt("Describe the corrections the student must make (at least 20 characters):")?.trim();
      if (!note) return;
    } else if (!window.confirm(`${message.replace(/\.$/, "")}?`)) return;
    void run(() => apiRequest(`${base}/assessment/stage`, { method: "POST", body: JSON.stringify({ action, ...(note ? { note } : {}) }) }), message, true);
  }

  async function submitReport(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = { score: Number(data.get("score")), recommendation: String(data.get("recommendation")), comments: String(data.get("comments") ?? "").trim() };
    if (await run(() => apiRequest(`${base}/assessment/reports`, { method: "POST", body: JSON.stringify(payload) }), "Report submitted.")) form.reset();
  }

  if (!overview) return error ? <article className="panel" style={{ marginTop: 18 }}><div className="form-error" role="alert">{error}</div></article> : null;
  const { status, summary } = overview;
  const inAssessment = status === "INTERNAL_ASSESSMENT" || status === "EXTERNAL_EXAMINATION";
  const canAssign = overview.isManager && ["REGISTERED", "INTERNAL_ASSESSMENT", "EXTERNAL_EXAMINATION"].includes(status);
  const activeAssessors = overview.assessors.filter((assessor) => assessor.isActive);
  const assignedIds = new Set(activeAssessors.map((assessor) => `${assessor.user.id}:${assessor.kind}`));
  const available = candidates.filter((candidate) => !assignedIds.has(`${candidate.id}:${candidate.kind}`));
  const myKind = overview.myAssignments[0]?.kind;
  const rounds = [...new Set(overview.reports.map((report) => report.round))].sort((a, b) => b - a);

  return <article className="panel" style={{ marginTop: 18 }}>
    <div className="panel-head">
      <div><h2 className="panel-title">Assessment and examination</h2><p className="panel-subtitle">Round {overview.round} · internal assessment, then external examination, then completion.</p></div>
      <span className={status === "COMPLETED" ? "badge green" : inAssessment ? "badge amber" : "badge"}>{STAGE_LABEL[status] ?? status}</span>
    </div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}

    {myKind && <p className="form-help">You are assigned to this project as {KIND_LABEL[myKind].toLowerCase()}. {overview.canSubmit ? "Your report for this round is due." : status === "COMPLETED" ? "The project is completed." : "You can read the project and download its documents."}</p>}

    {overview.canSubmit && <form className="stack-create" onSubmit={(event) => void submitReport(event)}>
      <div className="form-row">
        <input required type="number" name="score" min={0} max={100} step={1} placeholder="Score (0–100)" aria-label="Score out of 100"/>
        <select required name="recommendation" defaultValue="" aria-label="Recommendation"><option value="" disabled>Recommendation</option>{Object.entries(RECOMMENDATION).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}</select>
      </div>
      <textarea required name="comments" minLength={20} maxLength={20000} rows={5} placeholder="Report: strengths, weaknesses and any corrections required (at least 20 characters)" aria-label="Report comments"/>
      <button className="small-button" disabled={busy}>{busy ? "Submitting…" : "Submit report"}</button>
      <p className="form-help">Reports cannot be edited after submission. Other assessors&apos; reports stay hidden from you until the round closes.</p>
    </form>}

    {overview.isManager && <>
      <div className="structure-list">
        <div className="structure-row"><strong>Internal assessors</strong><span>{summary.activeInternal} assigned · {summary.internalPending} report(s) outstanding</span></div>
        <div className="structure-row"><strong>External examiners</strong><span>{summary.activeExternal} assigned · {summary.externalPending} report(s) outstanding</span></div>
        {activeAssessors.map((assessor) => <div className="structure-row" key={assessor.id}><strong>{assessor.user.fullName}</strong><span>
          {KIND_LABEL[assessor.kind]} · {assessor.submittedThisRound ? "reported this round" : "awaiting report"}
          {canAssign && !assessor.submittedThisRound && <> · <button type="button" className="text-button" disabled={busy} onClick={() => window.confirm(`Remove ${assessor.user.fullName} as ${KIND_LABEL[assessor.kind].toLowerCase()}?`) && void run(() => apiRequest(`${base}/assessors/${assessor.id}`, { method: "DELETE" }), "Assessor removed.")}>Remove</button></>}
        </span></div>)}
      </div>
      {canAssign && <form className="inline-form" style={{ marginTop: 12 }} onSubmit={(event) => { event.preventDefault(); const value = String(new FormData(event.currentTarget).get("candidate") ?? ""); const [userId, kind] = value.split(":"); if (userId) void run(() => apiRequest(`${base}/assessors`, { method: "POST", body: JSON.stringify({ userId, kind }) }), "Assessor assigned."); }}>
        <select required name="candidate" defaultValue="" aria-label="Assessor to assign"><option value="" disabled>{available.length ? "Choose assessor or examiner" : "No one available to assign"}</option>{available.map((candidate) => <option key={`${candidate.id}:${candidate.kind}`} value={`${candidate.id}:${candidate.kind}`}>{candidate.fullName} · {KIND_LABEL[candidate.kind]}</option>)}</select>
        <button className="small-button" disabled={busy || !available.length}>Assign</button>
      </form>}
      <div className="inline-form" style={{ marginTop: 12, flexWrap: "wrap" }}>
        {status === "REGISTERED" && <button className="small-button" disabled={busy} onClick={() => advance("START_INTERNAL", "Internal assessment started.")}>Start internal assessment</button>}
        {status === "INTERNAL_ASSESSMENT" && <button className="small-button" disabled={busy} onClick={() => advance("START_EXTERNAL", "External examination started.")}>Send to external examination</button>}
        {status === "EXTERNAL_EXAMINATION" && <button className="small-button" disabled={busy} onClick={() => advance("COMPLETE", "Project completed.")}>Mark completed</button>}
        {inAssessment && <button className="subtle-button" disabled={busy} onClick={() => advance("RETURN_FOR_CORRECTIONS", "Project returned to the student for corrections.")}>Return for corrections</button>}
      </div>
      {status === "REGISTERED" && <p className="form-help">To start internal assessment the project needs a Full report whose latest version a supervisor has approved, and at least one internal assessor.</p>}
    </>}

    {rounds.length > 0 && <div className="structure-list" style={{ marginTop: 16 }}>
      {rounds.map((round) => <div key={round}>
        <h3 className="panel-subtitle" style={{ margin: "12px 0 6px", fontWeight: 600 }}>Round {round} reports</h3>
        {overview.reports.filter((report) => report.round === round).map((report) => <div className="structure-row" key={report.id} style={{ display: "block" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{report.assessor.fullName}</strong><span className="badge">{KIND_LABEL[report.kind]}</span><span className={RECOMMENDATION[report.recommendation].badge}>{RECOMMENDATION[report.recommendation].label}</span><span className="badge">{report.score}/100</span></div>
          <span style={{ display: "block", marginTop: 6, whiteSpace: "pre-wrap" }}>{report.comments}</span>
          <span className="form-help" style={{ display: "block" }}>Submitted {new Date(report.submittedAt).toLocaleString()}</span>
        </div>)}
      </div>)}
    </div>}

    {overview.events.length > 0 && <div className="structure-list" style={{ marginTop: 16 }}>
      <h3 className="panel-subtitle" style={{ margin: "0 0 6px", fontWeight: 600 }}>Stage history</h3>
      {overview.events.map((event) => <div className="structure-row" key={event.id}><strong>{new Date(event.createdAt).toLocaleDateString()}</strong><span>{STAGE_LABEL[event.fromStatus] ?? event.fromStatus} → {STAGE_LABEL[event.toStatus] ?? event.toStatus} by {event.actor}{event.note ? ` — ${event.note}` : ""}</span></div>)}
    </div>}

    {!overview.isManager && !myKind && !rounds.length && !overview.events.length && <p className="empty-state">Assessment has not started for this project.</p>}
  </article>;
}
