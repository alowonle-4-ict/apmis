"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { API_URL, apiRequest, apiUpload } from "@/lib/api";
import { errorMessage } from "./workspace-shell";

type VersionStatus = "SUBMITTED" | "CHANGES_REQUESTED" | "APPROVED";
type Version = {
  id: string; versionNumber: number; fileName: string; sizeBytes: number; note: string | null; status: VersionStatus;
  reviewNote: string | null; reviewedAt: string | null; createdAt: string; uploadedBy: { id: string; fullName: string }; reviewedBy: { fullName: string } | null;
};
type ProjectDocument = { id: string; kind: string; title: string; versions: Version[] };

const KINDS: Record<string, string> = { PROPOSAL: "Proposal", CHAPTER: "Chapter", FULL_REPORT: "Full report / thesis", OTHER: "Other" };
const STATUS: Record<VersionStatus, { label: string; badge: string }> = {
  SUBMITTED: { label: "Awaiting review", badge: "badge amber" },
  CHANGES_REQUESTED: { label: "Changes requested", badge: "badge purple" },
  APPROVED: { label: "Approved", badge: "badge green" }
};
const ACCEPT = ".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const MAX_BYTES = 4 * 1024 * 1024;
const size = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export function ProjectDocuments({ institutionId, projectId, userId, canUpload, canReview }: { institutionId: string; projectId: string; userId: string; canUpload: boolean; canReview: boolean }) {
  const [documents, setDocuments] = useState<ProjectDocument[]>([]);
  const [openHistory, setOpenHistory] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const base = `/institutions/${institutionId}/projects/${projectId}/documents`;

  const load = useCallback(async () => { setDocuments(await apiRequest<ProjectDocument[]>(base)); }, [base]);
  useEffect(() => { void Promise.resolve().then(load).catch((cause: unknown) => setError(errorMessage(cause, "Could not load documents."))); }, [load]);

  async function run(operation: () => Promise<unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); await load(); setNotice(message); return true; }
    catch (cause) { setError(errorMessage(cause)); return false; }
    finally { setBusy(false); }
  }

  async function upload(event: FormEvent<HTMLFormElement>, path: string, message: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const file = data.get("file");
    if (!(file instanceof File) || !file.size) { setError("Choose a PDF or Word (.docx) file."); return; }
    if (file.size > MAX_BYTES) { setError("Files must be 4 MB or smaller."); return; }
    for (const [key, value] of [...data.entries()]) if (typeof value === "string" && !value.trim()) data.delete(key);
    if (await run(() => apiUpload(path, data), message)) form.reset();
  }

  function review(document: ProjectDocument, version: Version, status: "APPROVED" | "CHANGES_REQUESTED") {
    const reviewNote = status === "CHANGES_REQUESTED" ? window.prompt("Describe the changes needed:")?.trim() : window.prompt("Optional comment for the student:")?.trim();
    if (status === "CHANGES_REQUESTED" && !reviewNote) return;
    void run(() => apiRequest(`${base}/${document.id}/versions/${version.id}/review`, { method: "PATCH", body: JSON.stringify({ status, ...(reviewNote ? { reviewNote } : {}) }) }), status === "APPROVED" ? "Version approved." : "Changes requested.");
  }

  return <article className="panel" style={{ marginTop: 18 }}>
    <div className="panel-head"><div><h2 className="panel-title">Documents</h2><p className="panel-subtitle">Every upload is kept as a numbered version. PDF or Word (.docx), up to 4 MB.</p></div><span className="badge">{documents.length}</span></div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}
    {canUpload && <form className="stack-create" onSubmit={(event) => void upload(event, base, "Document uploaded.")}>
      <div className="form-row"><select name="kind" required defaultValue="PROPOSAL" aria-label="Document type">{Object.entries(KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><input required name="title" minLength={2} maxLength={200} placeholder="Title, e.g. Chapter 1 – Introduction" aria-label="Document title"/></div>
      <input required type="file" name="file" accept={ACCEPT} aria-label="File"/>
      <input name="note" maxLength={2000} placeholder="Note for reviewers (optional)" aria-label="Note"/>
      <button className="small-button" disabled={busy}>{busy ? "Uploading…" : "Upload new document"}</button>
    </form>}
    <div className="structure-list">
      {documents.map((document) => {
        const latest = document.versions[0];
        const reviewable = canReview && latest?.status === "SUBMITTED" && latest.uploadedBy.id !== userId;
        return <div className="structure-row" key={document.id} style={{ display: "block" }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}><strong>{document.title}</strong><span className="badge">{KINDS[document.kind] ?? document.kind}</span>{latest && <span className={STATUS[latest.status].badge}>v{latest.versionNumber} · {STATUS[latest.status].label}</span>}</div>
          {latest && <span style={{ display: "block", marginTop: 6 }}>
            <a className="text-link" href={`${API_URL}${base}/${document.id}/versions/${latest.id}/download`}>{latest.fileName}</a> · {size(latest.sizeBytes)} · uploaded by {latest.uploadedBy.fullName} on {new Date(latest.createdAt).toLocaleDateString()}
            {latest.note && <span style={{ display: "block" }}>Note: {latest.note}</span>}
            {latest.reviewedBy && <span style={{ display: "block" }}>Review by {latest.reviewedBy.fullName}{latest.reviewNote ? `: ${latest.reviewNote}` : ""}</span>}
          </span>}
          <div className="inline-form" style={{ marginTop: 8, flexWrap: "wrap" }}>
            {reviewable && <><button className="small-button" disabled={busy} onClick={() => review(document, latest, "APPROVED")}>Approve v{latest.versionNumber}</button><button className="subtle-button" disabled={busy} onClick={() => review(document, latest, "CHANGES_REQUESTED")}>Request changes</button></>}
            {document.versions.length > 1 && <button className="text-button" onClick={() => setOpenHistory(openHistory === document.id ? null : document.id)}>{openHistory === document.id ? "Hide" : "Show"} {document.versions.length - 1} earlier version{document.versions.length > 2 ? "s" : ""}</button>}
          </div>
          {canUpload && <form className="inline-form" style={{ marginTop: 8 }} onSubmit={(event) => void upload(event, `${base}/${document.id}/versions`, `New version of “${document.title}” uploaded.`)}>
            <input required type="file" name="file" accept={ACCEPT} aria-label={`New version of ${document.title}`}/><input name="note" maxLength={2000} placeholder="What changed? (optional)" aria-label="Version note"/><button className="small-button" disabled={busy}>Upload version</button>
          </form>}
          {openHistory === document.id && <div style={{ marginTop: 8 }}>{document.versions.slice(1).map((version) => <span key={version.id} style={{ display: "block" }}>v{version.versionNumber} · <a className="text-link" href={`${API_URL}${base}/${document.id}/versions/${version.id}/download`}>{version.fileName}</a> · {STATUS[version.status].label} · {new Date(version.createdAt).toLocaleDateString()}{version.reviewNote ? ` · “${version.reviewNote}”` : ""}</span>)}</div>}
        </div>;
      })}
      {!documents.length && <p className="empty-state">No documents uploaded yet.</p>}
    </div>
  </article>;
}
