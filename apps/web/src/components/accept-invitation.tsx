"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { apiRequest } from "@/lib/api";

const ROLE_NAMES: Record<string, string> = { INSTITUTION_ADMIN: "institution administrator", FACULTY_ADMIN: "faculty administrator", HEAD_OF_DEPARTMENT: "head of department", PROGRAMME_COORDINATOR: "programme coordinator", POSTGRADUATE_COORDINATOR: "postgraduate coordinator", PRINCIPAL_SUPERVISOR: "principal supervisor", CO_SUPERVISOR: "co-supervisor", STUDENT: "student", INTERNAL_ASSESSOR: "internal assessor", EXTERNAL_EXAMINER: "external examiner" };

export function AcceptInvitation({ initialToken }: { initialToken: string }) {
  const [token] = useState(initialToken);
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [inviteeEmail, setInviteeEmail] = useState("");
  const [institutionName, setInstitutionName] = useState("");
  const [roleLabel, setRoleLabel] = useState("institution");
  const [previewing, setPreviewing] = useState(Boolean(initialToken));
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!initialToken) return () => { alive = false; };
    void apiRequest<{ email: string; institutionName: string; role?: string }>("/auth/invitation-preview", { method: "POST", body: JSON.stringify({ token: initialToken }) })
      .then((preview) => { if (alive) { setInviteeEmail(preview.email); setInstitutionName(preview.institutionName); if (preview.role) setRoleLabel(ROLE_NAMES[preview.role] ?? "institution"); } })
      .catch((cause: unknown) => { if (alive) setError(cause instanceof Error ? cause.message : "This invitation could not be verified."); })
      .finally(() => { if (alive) setPreviewing(false); });
    return () => { alive = false; };
  }, [initialToken]);

  async function accept(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError("");
    if (!token) { setError("This invitation link is missing its token. Ask the person who invited you for a fresh link."); return; }
    if (password !== confirmPassword) { setError("The passwords do not match."); return; }
    setBusy(true);
    try {
      await apiRequest("/auth/accept-invitation", { method: "POST", body: JSON.stringify({ token, fullName, password }) });
      const currentUrl = new URL(window.location.href);
      currentUrl.searchParams.delete("token");
      window.history.replaceState(null, "", `${currentUrl.pathname}${currentUrl.search}${currentUrl.hash}`);
      setComplete(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not accept this invitation."); }
    finally { setBusy(false); }
  }

  const shownError = error || (!token && !previewing ? "This invitation link is missing its token. Ask the person who invited you for a fresh link." : "");
  return <main className="login-shell invitation-shell"><section className="login-brand"><Link href="/" className="brand"><span className="brand-mark">A</span><span>APMIS</span></Link><div className="login-copy"><h1>Your academic workspace.</h1><p>Create your account to join an institution on APMIS. Your invitation is private and can only be used once.</p></div><div className="login-foot">Academic Project Management and Intelligence System</div></section><section className="login-form-wrap"><div className="login-form"><div className="eyebrow">Institution access</div>{complete ? <><h2>Account created</h2><p>Your {roleLabel} access is ready. Sign in to continue.</p><Link className="primary-button invitation-link-button" href="/login">Go to sign in</Link></> : <><h2>Accept your invitation</h2><p>Set your name and a strong password to activate your {roleLabel} account.</p>{inviteeEmail && <p className="invitation-context">Invited as <strong>{inviteeEmail}</strong> to <strong>{institutionName}</strong>.</p>}{previewing && <p className="login-note">Checking invitation…</p>}{shownError && <div className="form-error" role="alert">{shownError}</div>}<form onSubmit={(event) => void accept(event)}><label className="field"><span>Full name</span><input required minLength={2} maxLength={120} autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)}/></label><label className="field"><span>Password</span><input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)}/></label><label className="field"><span>Confirm password</span><input required type="password" minLength={12} maxLength={128} autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)}/></label><button className="primary-button" disabled={busy || previewing || !inviteeEmail}>{busy ? "Creating account…" : "Accept invitation"}</button></form><p className="login-note">The invitation expires after 72 hours. If it has expired or been replaced, ask your institution administrator to send a new one.</p></>}</div></section></main>;
}
