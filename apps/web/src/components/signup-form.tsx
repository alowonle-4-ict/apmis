"use client";

import Link from "next/link";
import { useEffect, useState, type FormEvent } from "react";
import { API_URL } from "@/lib/api";

type Kind = "STUDENT" | "LECTURER";
type Institution = { id: string; name: string };
type Options = { programmes: Array<{ id: string; name: string; qualification: string }>; sessions: Array<{ id: string; name: string; isCurrent: boolean }> };

const QUALIFICATION: Record<string, string> = { UNDERGRADUATE: "Undergraduate", POSTGRADUATE_DIPLOMA: "PGD", MASTERS: "Masters", DOCTORATE: "PhD" };

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, { cache: "no-store" });
  if (!response.ok) throw new Error("Could not load sign-up options.");
  return response.json() as Promise<T>;
}

export function SignupForm() {
  const [kind, setKind] = useState<Kind>("STUDENT");
  const [institutions, setInstitutions] = useState<Institution[] | null>(null);
  const [institutionId, setInstitutionId] = useState("");
  const [options, setOptions] = useState<Options | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    getJson<Institution[]>("/auth/signup/institutions")
      .then((list) => { setInstitutions(list); if (list.length === 1) setInstitutionId(list[0].id); })
      .catch(() => { setInstitutions([]); setError("Could not load institutions. Refresh the page to try again."); });
  }, []);

  useEffect(() => {
    if (!institutionId) return;
    let alive = true;
    getJson<Options>(`/auth/signup/institutions/${institutionId}/options`)
      .then((value) => { if (alive) setOptions(value); })
      .catch(() => { if (alive) { setOptions({ programmes: [], sessions: [] }); setError("Could not load programmes for this institution."); } });
    return () => { alive = false; };
  }, [institutionId]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    if (form.get("password") !== form.get("confirmPassword")) { setError("The two passwords do not match."); return; }
    const payload: Record<string, string> = { kind };
    form.forEach((value, key) => { const text = String(value).trim(); if (text && key !== "confirmPassword") payload[key] = key === "password" ? String(value) : text; });
    setBusy(true); setError("");
    try {
      const response = await fetch(`${API_URL}/auth/signup`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const data = await response.json().catch(() => null) as { message?: string | string[] } | null;
      if (!response.ok) {
        const message = Array.isArray(data?.message) ? data.message.join(" ") : data?.message;
        setError(response.status === 429 ? "Too many attempts. Wait a minute and try again." : message || "Sign-up could not be sent. Please try again.");
        return;
      }
      setDone(typeof data?.message === "string" ? data.message : "Your sign-up request was sent.");
    } catch { setError("Could not connect to APMIS. Check your connection and try again."); }
    finally { setBusy(false); }
  }

  if (done) return (
    <div className="lp-card lp-done" role="status">
      <div className="lp-done-mark" aria-hidden="true">✓</div>
      <h2>Request sent</h2>
      <p>{done}</p>
      <p className="lp-note">Once approved, sign in with the email and password you just chose.</p>
      <Link className="lp-primary lp-linkbutton" href="/login">Back to sign in</Link>
    </div>
  );

  const programmes = options?.programmes ?? [];
  const sessions = options?.sessions ?? [];

  return (
    <form className="lp-card" onSubmit={(event) => void submit(event)} aria-label="Create an account">
      <div className="lp-segment" role="radiogroup" aria-label="I am a">
        {(["STUDENT", "LECTURER"] as const).map((value) => (
          <button key={value} type="button" role="radio" aria-checked={kind === value} className={kind === value ? "is-on" : ""} onClick={() => { setKind(value); setError(""); }}>
            {value === "STUDENT" ? "I'm a student" : "I'm a lecturer"}
          </button>
        ))}
      </div>

      {error && <div className="lp-error" role="alert">{error}</div>}

      <div className="lp-field">
        <label htmlFor="institutionId">Institution</label>
        <select id="institutionId" name="institutionId" required value={institutionId} onChange={(event) => { setOptions(null); setInstitutionId(event.target.value); }} disabled={!institutions}>
          <option value="" disabled>{institutions === null ? "Loading…" : institutions.length ? "Choose your institution" : "No institutions are open for sign-up"}</option>
          {institutions?.map((institution) => <option key={institution.id} value={institution.id}>{institution.name}</option>)}
        </select>
      </div>

      <div className="lp-field">
        <label htmlFor="fullName">Full name</label>
        <input id="fullName" name="fullName" required minLength={2} maxLength={120} autoComplete="name" placeholder="As on your institution records" />
      </div>

      <div className="lp-field">
        <label htmlFor="email">Email Address</label>
        <input id="email" name="email" type="email" required maxLength={254} autoComplete="email" spellCheck={false} placeholder="name@institution.edu" />
      </div>

      {kind === "STUDENT" ? <>
        <div className="lp-pair">
          <div className="lp-field">
            <label htmlFor="matriculationNumber">Matric number</label>
            <input id="matriculationNumber" name="matriculationNumber" required minLength={2} maxLength={80} placeholder="e.g. NSU/PG/2026/001" />
          </div>
          <div className="lp-field">
            <label htmlFor="phoneNumber">Phone <span className="lp-optional">(optional)</span></label>
            <input id="phoneNumber" name="phoneNumber" type="tel" maxLength={32} autoComplete="tel" placeholder="080…" />
          </div>
        </div>
        <div className="lp-field">
          <label htmlFor="programmeId">Programme</label>
          <select id="programmeId" name="programmeId" required defaultValue="" key={`p-${institutionId}-${programmes.length}`} disabled={!institutionId || !options}>
            <option value="" disabled>{!institutionId ? "Choose your institution first" : !options ? "Loading…" : programmes.length ? "Choose your programme" : "No programmes set up yet"}</option>
            {programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name}{QUALIFICATION[programme.qualification] ? ` (${QUALIFICATION[programme.qualification]})` : ""}</option>)}
          </select>
        </div>
        <div className="lp-field">
          <label htmlFor="academicSessionId">Academic session</label>
          <select id="academicSessionId" name="academicSessionId" required key={`s-${institutionId}-${sessions.length}`} defaultValue={sessions.find((session) => session.isCurrent)?.id ?? ""} disabled={!institutionId || !options}>
            <option value="" disabled>{!institutionId ? "Choose your institution first" : !options ? "Loading…" : sessions.length ? "Choose your session" : "No sessions set up yet"}</option>
            {sessions.map((session) => <option key={session.id} value={session.id}>{session.name}{session.isCurrent ? " (current)" : ""}</option>)}
          </select>
        </div>
      </> : <>
        <div className="lp-pair">
          <div className="lp-field">
            <label htmlFor="employeeNumber">Staff number <span className="lp-optional">(optional)</span></label>
            <input id="employeeNumber" name="employeeNumber" maxLength={80} placeholder="e.g. NSUK/STF/0421" />
          </div>
          <div className="lp-field">
            <label htmlFor="jobTitle">Job title <span className="lp-optional">(optional)</span></label>
            <input id="jobTitle" name="jobTitle" maxLength={120} placeholder="e.g. Senior Lecturer" />
          </div>
        </div>
        <div className="lp-field">
          <label htmlFor="phoneNumber">Phone <span className="lp-optional">(optional)</span></label>
          <input id="phoneNumber" name="phoneNumber" type="tel" maxLength={32} autoComplete="tel" placeholder="080…" />
        </div>
      </>}

      <div className="lp-pair">
        <div className="lp-field">
          <label htmlFor="password">Password</label>
          <div className="lp-password">
            <input id="password" name="password" type={showPassword ? "text" : "password"} required minLength={12} maxLength={128} autoComplete="new-password" placeholder="12+ characters" />
            <button type="button" className="lp-reveal" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword} aria-label={showPassword ? "Hide passwords" : "Show passwords"}>
              <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" fill="none" stroke="currentColor" strokeWidth="1.7"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg>
            </button>
          </div>
        </div>
        <div className="lp-field">
          <label htmlFor="confirmPassword">Confirm password</label>
          <input id="confirmPassword" name="confirmPassword" type={showPassword ? "text" : "password"} required minLength={12} maxLength={128} autoComplete="new-password" placeholder="Type it again" />
        </div>
      </div>

      <button className="lp-primary" type="submit" disabled={busy || !institutions?.length}>{busy ? "Sending request…" : "Create account"}</button>
      <p className="lp-note">Your institution administrator reviews every new {kind === "STUDENT" ? "student" : "lecturer"} account before it can be used.</p>
    </form>
  );
}
