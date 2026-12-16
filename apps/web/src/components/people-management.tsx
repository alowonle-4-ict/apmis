"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api";
import { errorMessage, MANAGER_ROLES, ROLE_LABELS, useInstitutionWorkspace, WorkspaceLoading, WorkspaceShell } from "./workspace-shell";

type Person = { id: string; email: string; fullName: string };
type Member = Person & { status: string; roles: string[] };
type Invitation = { id: string; email: string; role: string; expiresAt: string };
type Programme = { id: string; name: string; code: string; qualification: string };
type Structure = { faculties: Array<{ departments: Array<{ programmes: Programme[] }> }>; academicSessions: Array<{ id: string; name: string; isCurrent: boolean }> };
type Student = { id: string; matriculationNumber: string; user: Person; programme: { name: string }; academicSession: { name: string } };
type SignupRequest = { id: string; kind: "STUDENT" | "LECTURER"; email: string; fullName: string; phoneNumber: string | null; matriculationNumber: string | null; employeeNumber: string | null; jobTitle: string | null; programme: string | null; academicSession: string | null; createdAt: string };
type Supervisor = { id: string; employeeNumber: string | null; jobTitle: string | null; user: Person; _count: { projectAssignments: number } };

const INVITE_ROLES = ["STUDENT", "PRINCIPAL_SUPERVISOR", "CO_SUPERVISOR", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR", "FACULTY_ADMIN", "INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER", "INSTITUTION_ADMIN"];

function formPayload(form: HTMLFormElement) {
  const payload: Record<string, string> = {};
  new FormData(form).forEach((value, key) => { const text = String(value).trim(); if (text) payload[key] = text; });
  return payload;
}

export function PeopleManagement() {
  const workspace = useInstitutionWorkspace(MANAGER_ROLES);
  const [members, setMembers] = useState<Member[]>([]);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [supervisors, setSupervisors] = useState<Supervisor[]>([]);
  const [structure, setStructure] = useState<Structure>({ faculties: [], academicSessions: [] });
  const [signups, setSignups] = useState<SignupRequest[]>([]);
  const [lecturerRole, setLecturerRole] = useState<Record<string, string>>({});
  const [invitationUrl, setInvitationUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const institutionId = workspace?.institutionId ?? "";
  const canManage = workspace?.roles.includes("INSTITUTION_ADMIN") ?? false;

  const load = useCallback(async (id: string, withSignups: boolean) => {
    const base = `/institutions/${id}`;
    const [people, studentList, supervisorList, academic, signupList] = await Promise.all([
      apiRequest<{ members: Member[]; pendingInvitations: Invitation[] }>(`${base}/members`),
      apiRequest<Student[]>(`${base}/students`),
      apiRequest<Supervisor[]>(`${base}/supervisors`),
      apiRequest<Structure>(`${base}/structure`),
      withSignups ? apiRequest<SignupRequest[]>(`${base}/signup-requests`) : Promise.resolve([])
    ]);
    setMembers(people.members); setInvitations(people.pendingInvitations); setStudents(studentList); setSupervisors(supervisorList); setStructure(academic); setSignups(signupList);
  }, []);

  useEffect(() => { if (institutionId) void Promise.resolve().then(() => load(institutionId, canManage)).catch((cause: unknown) => setError(errorMessage(cause, "Could not load people."))); }, [institutionId, canManage, load]);

  async function submit(event: FormEvent<HTMLFormElement>, path: string, message: string) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true); setError(""); setNotice(""); setInvitationUrl("");
    try {
      const result = await apiRequest<{ invitationUrl?: string }>(`/institutions/${institutionId}/${path}`, { method: "POST", body: JSON.stringify(formPayload(form)) });
      if (result.invitationUrl) setInvitationUrl(result.invitationUrl);
      form.reset(); await load(institutionId, canManage); setNotice(message);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function decide(request: SignupRequest, approve: boolean) {
    let body: Record<string, string> = {};
    if (approve) { if (request.kind === "LECTURER") body = { supervisorRole: lecturerRole[request.id] ?? "PRINCIPAL_SUPERVISOR" }; }
    else {
      const note = window.prompt(`Decline ${request.fullName}'s sign-up? Add an optional reason they will see when they try to sign in.`, "");
      if (note === null) return;
      if (note.trim()) body = { note: note.trim().slice(0, 500) };
    }
    setBusy(true); setError(""); setNotice(""); setInvitationUrl("");
    try {
      await apiRequest(`/institutions/${institutionId}/signup-requests/${request.id}/${approve ? "approve" : "reject"}`, { method: "POST", body: JSON.stringify(body) });
      await load(institutionId, canManage);
      setNotice(approve ? `${request.fullName} can now sign in. Their ${request.kind === "STUDENT" ? "student" : "supervisor"} profile was created.` : `${request.fullName}'s sign-up was declined.`);
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  if (!workspace) return <WorkspaceLoading label="Opening people & access…"/>;
  const programmes = structure.faculties.flatMap((faculty) => faculty.departments.flatMap((department) => department.programmes));
  const profiledStudents = new Set(students.map((student) => student.user.id));
  const profiledSupervisors = new Set(supervisors.map((supervisor) => supervisor.user.id));
  const studentCandidates = members.filter((member) => member.roles.includes("STUDENT") && !profiledStudents.has(member.id));
  const supervisorCandidates = members.filter((member) => member.roles.some((role) => role === "PRINCIPAL_SUPERVISOR" || role === "CO_SUPERVISOR") && !profiledSupervisors.has(member.id));

  return <WorkspaceShell workspace={workspace} active="/people" title="People & access">
    <div className="page-heading"><div><div className="eyebrow">{workspace.institutionName}</div><h1 className="page-title">People & access</h1><p className="page-subtitle">Invite members with a role, then create the student and supervisor profiles that projects are linked to.</p></div><span className="badge green">Tenant scoped</span></div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}
    {invitationUrl && <div className="invite-link-box"><div><strong>One-time invitation link</strong><p>Email delivery is not configured yet. Send this link through a secure channel. It expires in 72 hours and is shown only here.</p></div><div className="inline-form"><input readOnly aria-label="Invitation link" value={invitationUrl} onFocus={(event) => event.currentTarget.select()}/><button type="button" className="small-button" onClick={() => void navigator.clipboard.writeText(invitationUrl).then(() => setNotice("Invitation link copied."))}>Copy link</button></div></div>}

    {canManage && signups.length > 0 && <article className="panel signup-panel"><div className="panel-head"><div><h2 className="panel-title">Sign-up requests</h2><p className="panel-subtitle">Students and lecturers who signed up themselves. Approving creates their account, role and profile.</p></div><span className="badge amber">{signups.length} waiting</span></div>
      <div className="structure-list">{signups.map((request) => <div className="structure-row signup-row" key={request.id}>
        <div><strong>{request.fullName}</strong><span>{request.kind === "STUDENT" ? "Student" : "Lecturer"} · {request.email}{request.phoneNumber ? ` · ${request.phoneNumber}` : ""}</span>
          <span>{request.kind === "STUDENT" ? `${request.matriculationNumber} · ${request.programme ?? "Programme removed"} · ${request.academicSession ?? "Session removed"}` : [request.jobTitle, request.employeeNumber && `Staff no. ${request.employeeNumber}`].filter(Boolean).join(" · ") || "No staff details given"} · sent {new Date(request.createdAt).toLocaleDateString()}</span></div>
        <div className="signup-actions">
          {request.kind === "LECTURER" && <select aria-label={`Role for ${request.fullName}`} value={lecturerRole[request.id] ?? "PRINCIPAL_SUPERVISOR"} onChange={(event) => setLecturerRole((current) => ({ ...current, [request.id]: event.target.value }))}><option value="PRINCIPAL_SUPERVISOR">{ROLE_LABELS.PRINCIPAL_SUPERVISOR}</option><option value="CO_SUPERVISOR">{ROLE_LABELS.CO_SUPERVISOR}</option></select>}
          <button type="button" className="small-button" disabled={busy} onClick={() => void decide(request, true)}>Approve</button>
          <button type="button" className="small-button secondary" disabled={busy} onClick={() => void decide(request, false)}>Decline</button>
        </div>
      </div>)}</div>
    </article>}

    <section className="management-grid academic-grid">
      {canManage && <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Invite a member</h2><p className="panel-subtitle">Existing accounts get the role straight away; new people receive a one-time link.</p></div></div>
        <form className="stack-create" onSubmit={(event) => void submit(event, "members/invitations", "Invitation issued.")}>
          <input required type="email" name="email" maxLength={254} placeholder="person@institution.edu" aria-label="Email address"/>
          <select required name="role" defaultValue="STUDENT" aria-label="Role">{INVITE_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}</select>
          <button className="small-button" disabled={busy}>Send invitation</button>
        </form>
        {invitations.length > 0 && <div className="structure-list">{invitations.map((invite) => <div className="structure-row" key={invite.id}><strong>{invite.email}</strong><span>{ROLE_LABELS[invite.role] ?? invite.role} · expires {new Date(invite.expiresAt).toLocaleDateString()}</span></div>)}</div>}
      </article>}

      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Members</h2><p className="panel-subtitle">Everyone with a role in this institution.</p></div><span className="badge">{members.length}</span></div>
        <div className="structure-list">{members.map((member) => <div className="structure-row" key={member.id}><strong>{member.fullName}</strong><span>{member.email} · {member.roles.map((role) => ROLE_LABELS[role] ?? role).join(", ")}</span></div>)}{!members.length && <p className="empty-state">No members yet.</p>}</div>
      </article>

      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Student profiles</h2><p className="panel-subtitle">Link a Student account to a programme and session.</p></div><span className="badge">{students.length}</span></div>
        {canManage && <form className="stack-create" onSubmit={(event) => void submit(event, "students", "Student profile created.")}>
          <select required name="email" defaultValue="" aria-label="Student account"><option value="" disabled>{studentCandidates.length ? "Choose student account" : "No student accounts without a profile"}</option>{studentCandidates.map((member) => <option key={member.id} value={member.email}>{member.fullName} · {member.email}</option>)}</select>
          <div className="form-row"><input required name="matriculationNumber" minLength={2} maxLength={80} placeholder="Matriculation no." aria-label="Matriculation number"/><input name="phoneNumber" maxLength={32} placeholder="Phone (optional)" aria-label="Phone number"/></div>
          <select required name="programmeId" defaultValue="" aria-label="Programme"><option value="" disabled>Choose programme</option>{programmes.map((programme) => <option key={programme.id} value={programme.id}>{programme.name} ({programme.qualification})</option>)}</select>
          <select required name="academicSessionId" defaultValue="" aria-label="Academic session"><option value="" disabled>Choose session</option>{structure.academicSessions.map((session) => <option key={session.id} value={session.id}>{session.name}{session.isCurrent ? " (current)" : ""}</option>)}</select>
          <button className="small-button" disabled={busy || !studentCandidates.length}>Create student profile</button>
        </form>}
        <div className="structure-list">{students.map((student) => <div className="structure-row" key={student.id}><strong>{student.user.fullName}</strong><span>{student.matriculationNumber} · {student.programme.name} · {student.academicSession.name}</span></div>)}{!students.length && <p className="empty-state">No student profiles yet.</p>}</div>
      </article>

      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Supervisor profiles</h2><p className="panel-subtitle">Supervisors need a profile before they can be assigned to projects.</p></div><span className="badge">{supervisors.length}</span></div>
        {canManage && <form className="stack-create" onSubmit={(event) => void submit(event, "supervisors", "Supervisor profile created.")}>
          <select required name="email" defaultValue="" aria-label="Supervisor account"><option value="" disabled>{supervisorCandidates.length ? "Choose supervisor account" : "No supervisor accounts without a profile"}</option>{supervisorCandidates.map((member) => <option key={member.id} value={member.email}>{member.fullName} · {member.email}</option>)}</select>
          <div className="form-row"><input name="employeeNumber" maxLength={80} placeholder="Staff no. (optional)" aria-label="Employee number"/><input name="jobTitle" maxLength={120} placeholder="Job title (optional)" aria-label="Job title"/></div>
          <button className="small-button" disabled={busy || !supervisorCandidates.length}>Create supervisor profile</button>
        </form>}
        <div className="structure-list">{supervisors.map((supervisor) => <div className="structure-row" key={supervisor.id}><strong>{supervisor.user.fullName}</strong><span>{supervisor.jobTitle ?? "Supervisor"} · {supervisor._count.projectAssignments} project assignment{supervisor._count.projectAssignments === 1 ? "" : "s"}</span></div>)}{!supervisors.length && <p className="empty-state">No supervisor profiles yet.</p>}</div>
      </article>
    </section>
  </WorkspaceShell>;
}
