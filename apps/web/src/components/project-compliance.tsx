"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api";
import { errorMessage } from "./workspace-shell";

export type SimilarityMatch = { projectId: string; reference: string; title: string; status: string; programme: string; session: string; score: number; sharedTerms: string[] };
type ChecklistItem = { id: string; title: string; body: string; isRequired: boolean; acknowledgement: { acknowledgedAt: string; acknowledgedBy: { fullName: string } } | null };
type SimilarityCheck = { id: string; topScore: number; thresholdPercent: number; candidateCount: number; matches: SimilarityMatch[]; overrideReason: string | null; createdAt: string; checkedBy: { fullName: string } };

const pct = (score: number) => `${Math.round(score * 100)}%`;

export function SimilarityMatches({ matches, thresholdPercent }: { matches: SimilarityMatch[]; thresholdPercent: number }) {
  if (!matches.length) return <p className="empty-state">No similar projects found.</p>;
  return <div className="table-wrap"><table className="data-table"><thead><tr><th>Similarity</th><th>Reference</th><th>Title</th><th>Programme · session</th><th>Shared terms</th></tr></thead><tbody>
    {matches.map((match) => <tr key={match.projectId}><td><span className={match.score * 100 >= thresholdPercent ? "badge purple" : match.score >= 0.25 ? "badge amber" : "badge"}>{pct(match.score)}</span></td><td>{match.reference}</td><td style={{ whiteSpace: "normal", minWidth: 220 }}>{match.title}</td><td>{match.programme} · {match.session}</td><td style={{ whiteSpace: "normal" }}>{match.sharedTerms.slice(0, 5).join(", ")}</td></tr>)}
  </tbody></table></div>;
}

export function ProjectCompliance({ institutionId, projectId, isOwner, isManager, refreshKey }: { institutionId: string; projectId: string; isOwner: boolean; isManager: boolean; refreshKey: number }) {
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [checks, setChecks] = useState<SimilarityCheck[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const base = `/institutions/${institutionId}/projects/${projectId}`;

  const load = useCallback(async () => {
    const [items, history] = await Promise.all([apiRequest<ChecklistItem[]>(`${base}/compliance`), apiRequest<SimilarityCheck[]>(`${base}/similarity-checks`)]);
    setChecklist(items); setChecks(history);
  }, [base]);
  useEffect(() => { void Promise.resolve().then(load).catch((cause: unknown) => setError(errorMessage(cause, "Could not load compliance."))); }, [load, refreshKey]);

  async function run(operation: () => Promise<unknown>) {
    setBusy(true); setError("");
    try { await operation(); await load(); } catch (cause) { setError(errorMessage(cause)); } finally { setBusy(false); }
  }

  const outstanding = checklist.filter((item) => item.isRequired && !item.acknowledgement).length;
  const latest = checks[0];

  return <section className="columns" style={{ marginTop: 18 }}>
    <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Guideline checklist</h2><p className="panel-subtitle">{isOwner ? "Confirm that your project follows each guideline." : "The student confirms each guideline before registration."}</p></div><span className={outstanding ? "badge amber" : "badge green"}>{outstanding ? `${outstanding} outstanding` : "Complete"}</span></div>
      {error && <div className="form-error" role="alert">{error}</div>}
      <div className="structure-list">{checklist.map((item) => <div className="structure-row" key={item.id} style={{ display: "block" }}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{item.title}</strong><span className={item.isRequired ? "badge amber" : "badge"}>{item.isRequired ? "Required" : "Advisory"}</span>{item.acknowledgement && <span className="badge green">Acknowledged</span>}</div>
        <span style={{ display: "block", marginTop: 6, whiteSpace: "pre-wrap" }}>{item.body}</span>
        {item.acknowledgement ? <span className="form-help" style={{ display: "block", marginTop: 6 }}>Confirmed by {item.acknowledgement.acknowledgedBy.fullName} on {new Date(item.acknowledgement.acknowledgedAt).toLocaleDateString()}</span>
          : isOwner && <button className="small-button" style={{ marginTop: 8 }} disabled={busy} onClick={() => void run(() => apiRequest(`${base}/compliance/${item.id}/acknowledge`, { method: "POST" }))}>I confirm my project follows this</button>}
      </div>)}{!checklist.length && <p className="empty-state">No guidelines apply to this project.</p>}</div>
    </article>
    <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Similarity checks</h2><p className="panel-subtitle">Compared with other projects in this institution. A check is recorded automatically at registration.</p></div>{latest && <span className={latest.topScore * 100 >= latest.thresholdPercent ? "badge purple" : "badge green"}>Top {pct(latest.topScore)}</span>}</div>
      {isManager && <button className="small-button" disabled={busy} onClick={() => void run(() => apiRequest(`${base}/similarity-checks`, { method: "POST" }))}>{busy ? "Checking…" : "Run similarity check"}</button>}
      {latest ? <div style={{ marginTop: 12 }}>
        <p className="form-help">Last checked {new Date(latest.createdAt).toLocaleString()} by {latest.checkedBy.fullName} against {latest.candidateCount} project{latest.candidateCount === 1 ? "" : "s"} · threshold {latest.thresholdPercent}%</p>
        {latest.overrideReason && <div className="privacy-note">Registered despite similarity. Reason: {latest.overrideReason}</div>}
        <SimilarityMatches matches={latest.matches} thresholdPercent={latest.thresholdPercent}/>
        {checks.length > 1 && <p className="form-help">{checks.length - 1} earlier check{checks.length > 2 ? "s" : ""} on record.</p>}
      </div> : <p className="empty-state">No similarity check recorded yet.</p>}
    </article>
  </section>;
}
