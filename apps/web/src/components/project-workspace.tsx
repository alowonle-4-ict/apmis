"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ApiError, apiRequest } from "@/lib/api";
import { ProjectCompliance, SimilarityMatches, type SimilarityMatch } from "./project-compliance";
import { ProjectAssessment } from "./project-assessment";
import { ProjectDocuments } from "./project-documents";
import { errorMessage, MANAGER_ROLES, PROJECT_ROLES, useInstitutionWorkspace, WorkspaceLoading, WorkspaceShell } from "./workspace-shell";

type Person = { id: string; email: string; fullName: string };
type Student = { id: string; matriculationNumber: string; user: Person; programme: { name: string; qualification: string } };
type Supervisor = { id: string; jobTitle: string | null; user: Person };
type Assignment = { id: string; isPrincipal: boolean; supervisorProfile: Supervisor };
type ProjectStatus = "DRAFT" | "REGISTERED" | "ON_HOLD" | "INTERNAL_ASSESSMENT" | "EXTERNAL_EXAMINATION" | "COMPLETED";
type Project = {
  id: string; reference: string; title: string; status: ProjectStatus; researchAim: string; problemStatement: string; generalObjective: string;
  specificObjectives: string[]; researchQuestions: string[]; methodology: string | null; updatedAt: string;
  student: Student & { academicSession: { name: string } }; supervisors: Assignment[];
};

const STATUS_LABEL: Record<ProjectStatus, string> = { DRAFT: "Draft", REGISTERED: "Registered", ON_HOLD: "On hold", INTERNAL_ASSESSMENT: "Internal assessment", EXTERNAL_EXAMINATION: "External examination", COMPLETED: "Completed" };
const STATUS_BADGE: Record<ProjectStatus, string> = { DRAFT: "badge amber", REGISTERED: "badge green", ON_HOLD: "badge purple", INTERNAL_ASSESSMENT: "badge amber", EXTERNAL_EXAMINATION: "badge amber", COMPLETED: "badge green" };
const PRE_ASSESSMENT: ProjectStatus[] = ["DRAFT", "REGISTERED", "ON_HOLD"];
const lines = (value: FormDataEntryValue | null) => String(value ?? "").split("\n").map((item) => item.trim()).filter(Boolean);

export function ProjectWorkspace() {
  const workspace = useInstitutionWorkspace(PROJECT_ROLES);
  const [projects, setProjects] = useState<Project[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [supervisors, setSupervisors] = useState<Supervisor[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [preview, setPreview] = useState<{ matches: SimilarityMatch[]; thresholdPercent: number; candidateCount: number } | null>(null);
  const institutionId = workspace?.institutionId ?? "";
  const roles = workspace?.roles ?? [];
  const isManager = roles.some((role) => MANAGER_ROLES.includes(role));
  const isStudent = roles.includes("STUDENT");
  const canCreate = isManager || isStudent;

  const load = useCallback(async (id: string, manager: boolean, student: boolean) => {
    const base = `/institutions/${id}`;
    const [projectList, studentList, supervisorList] = await Promise.all([
      apiRequest<Project[]>(`${base}/projects`),
      manager || student ? apiRequest<Student[]>(`${base}/students`) : Promise.resolve([]),
      manager ? apiRequest<Supervisor[]>(`${base}/supervisors`) : Promise.resolve([])
    ]);
    setProjects(projectList); setStudents(studentList); setSupervisors(supervisorList);
    setSelectedId((current) => current && projectList.some((project) => project.id === current) ? current : projectList[0]?.id ?? "");
  }, []);

  useEffect(() => { if (institutionId) void Promise.resolve().then(() => load(institutionId, isManager, isStudent)).catch((cause: unknown) => setError(errorMessage(cause, "Could not load projects."))); }, [institutionId, isManager, isStudent, load]);

  async function register(projectId: string) {
    const path = `/institutions/${institutionId}/projects/${projectId}/status`;
    setBusy(true); setError(""); setNotice("");
    try {
      try { await apiRequest(path, { method: "PATCH", body: JSON.stringify({ status: "REGISTERED" }) }); }
      catch (cause) {
        if (!(cause instanceof ApiError && cause.code === "SIMILARITY_THRESHOLD")) throw cause;
        const reason = window.prompt(`${cause.message}\n\nTo register anyway, record why this is not a duplicate (at least 20 characters):`)?.trim();
        if (!reason) { setError(cause.message); return; }
        await apiRequest(path, { method: "PATCH", body: JSON.stringify({ status: "REGISTERED", overrideReason: reason }) });
      }
      await load(institutionId, isManager, isStudent); setRefreshKey((value) => value + 1); setNotice("Project registered.");
    } catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function checkDraft(form: HTMLFormElement | null) {
    if (!form) return;
    const data = new FormData(form);
    const title = String(data.get("title") ?? "").trim();
    if (title.length < 5) { setError("Enter a title of at least 5 characters to check for similar projects."); return; }
    const payload = { title, researchAim: String(data.get("researchAim") ?? ""), problemStatement: String(data.get("problemStatement") ?? ""), generalObjective: String(data.get("generalObjective") ?? ""), specificObjectives: lines(data.get("specificObjectives")) };
    setBusy(true); setError("");
    try { setPreview(await apiRequest(`/institutions/${institutionId}/similarity-check`, { method: "POST", body: JSON.stringify(payload) })); }
    catch (cause) { setError(errorMessage(cause)); }
    finally { setBusy(false); }
  }

  async function run(operation: () => Promise<unknown>, message: string) {
    setBusy(true); setError(""); setNotice("");
    try { await operation(); await load(institutionId, isManager, isStudent); setNotice(message); return true; }
    catch (cause) { setError(errorMessage(cause)); return false; }
    finally { setBusy(false); }
  }

  async function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = {
      studentProfileId: String(data.get("studentProfileId") ?? ""), title: String(data.get("title") ?? ""), researchAim: String(data.get("researchAim") ?? ""),
      problemStatement: String(data.get("problemStatement") ?? ""), generalObjective: String(data.get("generalObjective") ?? ""),
      specificObjectives: lines(data.get("specificObjectives")), researchQuestions: lines(data.get("researchQuestions")),
      ...(String(data.get("methodology") ?? "").trim() ? { methodology: String(data.get("methodology")) } : {})
    };
    const ok = await run(() => apiRequest(`/institutions/${institutionId}/projects`, { method: "POST", body: JSON.stringify(payload) }), "Draft project registered.");
    if (ok) { form.reset(); setCreating(false); }
  }

  if (!workspace) return <WorkspaceLoading label="Opening project workspace…"/>;
  const selected = projects.find((project) => project.id === selectedId);
  const base = `/institutions/${institutionId}/projects`;

  return <WorkspaceShell workspace={workspace} active="/projects" title="Projects">
    <div className="page-heading"><div><div className="eyebrow">{workspace.institutionName}</div><h1 className="page-title">Projects</h1><p className="page-subtitle">{isManager ? "Register student projects, assign supervisors and confirm registration." : isStudent ? "Draft your project proposal. Academic staff assign supervisors and confirm registration." : "Projects you are assigned to."}</p></div>{canCreate && <button className="primary-button" onClick={() => setCreating((value) => !value)}>{creating ? "Close form" : "New project"}</button>}</div>
    {error && <div className="form-error" role="alert">{error}</div>}{notice && <div className="success-note" role="status">{notice}</div>}

    {creating && <article className="panel"><div className="panel-head"><div><h2 className="panel-title">New draft project</h2><p className="panel-subtitle">One objective or question per line.</p></div></div>
      <form id="new-project-form" className="stack-create" onSubmit={(event) => void createProject(event)}>
        <select required name="studentProfileId" defaultValue={isManager ? "" : students[0]?.id ?? ""} aria-label="Student"><option value="" disabled>{students.length ? "Choose student" : "No student profile available"}</option>{students.map((student) => <option key={student.id} value={student.id}>{student.user.fullName} · {student.matriculationNumber}</option>)}</select>
        <input required name="title" minLength={5} maxLength={500} placeholder="Project title" aria-label="Project title"/>
        <textarea required name="researchAim" minLength={10} maxLength={10000} rows={2} placeholder="Research aim" aria-label="Research aim"/>
        <textarea required name="problemStatement" minLength={10} maxLength={20000} rows={3} placeholder="Problem statement" aria-label="Problem statement"/>
        <textarea required name="generalObjective" minLength={5} maxLength={10000} rows={2} placeholder="General objective" aria-label="General objective"/>
        <textarea required name="specificObjectives" rows={3} placeholder="Specific objectives (one per line)" aria-label="Specific objectives"/>
        <textarea name="researchQuestions" rows={3} placeholder="Research questions (optional, one per line)" aria-label="Research questions"/>
        <textarea name="methodology" maxLength={20000} rows={2} placeholder="Methodology (optional)" aria-label="Methodology"/>
        <div className="inline-form"><button type="button" className="subtle-button" disabled={busy} onClick={() => void checkDraft(document.getElementById("new-project-form") as HTMLFormElement | null)}>Check for similar projects</button><button className="small-button" disabled={busy || !students.length}>Save draft</button></div>
        {preview && <div style={{ marginTop: 8 }}><p className="form-help">Compared with {preview.candidateCount} existing project{preview.candidateCount === 1 ? "" : "s"}. Registration needs an override reason at {preview.thresholdPercent}% or above.</p><SimilarityMatches matches={preview.matches} thresholdPercent={preview.thresholdPercent}/></div>}
      </form>
    </article>}

    <section className="columns">
      <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Project register</h2><p className="panel-subtitle">Most recently updated first.</p></div><span className="badge">{projects.length}</span></div>
        <div className="table-wrap"><table className="data-table"><thead><tr><th>Reference</th><th>Title</th><th>Student</th><th>Status</th></tr></thead><tbody>
          {projects.map((project) => <tr key={project.id} onClick={() => setSelectedId(project.id)} style={{ cursor: "pointer", background: project.id === selectedId ? "#f5f8ff" : undefined }}>
            <td><button type="button" className="text-button" onClick={() => setSelectedId(project.id)}>{project.reference}</button></td><td>{project.title.length > 48 ? `${project.title.slice(0, 48)}…` : project.title}</td><td>{project.student.user.fullName}</td><td><span className={STATUS_BADGE[project.status]}>{STATUS_LABEL[project.status]}</span></td></tr>)}
        </tbody></table>{!projects.length && <p className="empty-state">No projects yet.</p>}</div>
      </article>

      <article className="panel">{selected ? <>
        <div className="panel-head"><div><h2 className="panel-title">{selected.title}</h2><p className="panel-subtitle">{selected.reference} · {selected.student.user.fullName} · {selected.student.programme.name} · {selected.student.academicSession.name}</p></div><span className={STATUS_BADGE[selected.status]}>{STATUS_LABEL[selected.status]}</span></div>
        <div className="structure-list">
          <div className="structure-row"><strong>Research aim</strong><span style={{ whiteSpace: "pre-wrap" }}>{selected.researchAim}</span></div>
          <div className="structure-row"><strong>Problem statement</strong><span style={{ whiteSpace: "pre-wrap" }}>{selected.problemStatement}</span></div>
          <div className="structure-row"><strong>General objective</strong><span style={{ whiteSpace: "pre-wrap" }}>{selected.generalObjective}</span></div>
          <div className="structure-row"><strong>Specific objectives</strong><span>{selected.specificObjectives.map((item, index) => <span key={index} style={{ display: "block" }}>{index + 1}. {item}</span>)}</span></div>
          {selected.researchQuestions.length > 0 && <div className="structure-row"><strong>Research questions</strong><span>{selected.researchQuestions.map((item, index) => <span key={index} style={{ display: "block" }}>RQ{index + 1}. {item}</span>)}</span></div>}
          {selected.methodology && <div className="structure-row"><strong>Methodology</strong><span style={{ whiteSpace: "pre-wrap" }}>{selected.methodology}</span></div>}
          <div className="structure-row"><strong>Supervisors</strong><span>{selected.supervisors.length ? selected.supervisors.map((assignment) => <span key={assignment.id} style={{ display: "block" }}>{assignment.supervisorProfile.user.fullName} · {assignment.isPrincipal ? "Principal" : "Co-supervisor"}</span>) : "None assigned yet"}</span></div>
        </div>
        {isManager && <>
          <form className="inline-form" style={{ marginTop: 16 }} onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); void run(() => apiRequest(`${base}/${selected.id}/supervisors`, { method: "POST", body: JSON.stringify({ supervisorProfileId: String(data.get("supervisorProfileId")), isPrincipal: data.get("kind") === "principal" }) }), "Supervisor assigned."); }}>
            <select required name="supervisorProfileId" defaultValue="" aria-label="Supervisor"><option value="" disabled>{supervisors.length ? "Choose supervisor" : "No supervisor profiles"}</option>{supervisors.map((supervisor) => <option key={supervisor.id} value={supervisor.id}>{supervisor.user.fullName}</option>)}</select>
            <select name="kind" defaultValue="principal" aria-label="Supervision type"><option value="principal">Principal</option><option value="co">Co-supervisor</option></select>
            <button className="small-button" disabled={busy || !supervisors.length}>Assign</button>
          </form>
          <div className="inline-form" style={{ marginTop: 12 }}>
            {(selected.status === "DRAFT" || selected.status === "ON_HOLD") && <button className="small-button" disabled={busy} onClick={() => void register(selected.id)}>Confirm registration</button>}
            {(selected.status === "DRAFT" || selected.status === "REGISTERED") && <button className="subtle-button" disabled={busy} onClick={() => void run(() => apiRequest(`${base}/${selected.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "ON_HOLD" }) }), "Project placed on hold.")}>Place on hold</button>}
          </div>
          <p className="form-help">Registration requires exactly one active principal supervisor, all required guidelines acknowledged, and a similarity check below the threshold (or a recorded override reason).</p>
        </>}
      </> : <p className="empty-state">Select a project to see its details.</p>}</article>
    </section>
    {selected && <ProjectCompliance key={`compliance-${selected.id}`} institutionId={institutionId} projectId={selected.id} refreshKey={refreshKey} isManager={isManager}
      isOwner={isStudent && selected.student.user.id === workspace.user.id}/>}
    {selected && <ProjectDocuments key={selected.id} institutionId={institutionId} projectId={selected.id} userId={workspace.user.id}
      canUpload={(isManager && selected.status !== "COMPLETED") || (isStudent && selected.student.user.id === workspace.user.id && (selected.status === "DRAFT" || selected.status === "REGISTERED"))}
      canReview={PRE_ASSESSMENT.includes(selected.status) && (isManager || selected.supervisors.some((assignment) => assignment.supervisorProfile.user.id === workspace.user.id))}/>}
    {selected && selected.status !== "DRAFT" && <ProjectAssessment key={`assessment-${selected.id}`} institutionId={institutionId} projectId={selected.id} refreshKey={refreshKey}
      onStageChange={() => void load(institutionId, isManager, isStudent).catch((cause: unknown) => setError(errorMessage(cause, "Could not refresh projects.")))}/>}
  </WorkspaceShell>;
}
