#!/usr/bin/env node
// Creates one demo account per institution role (all except SaaS super admin) and walks a project through
// every stage of APMIS, from draft to completed external examination, acting as each role through the public API.
//
//   node scripts/demo-walkthrough.mjs [--base https://apmis.vercel.app]
//   node scripts/demo-walkthrough.mjs --continue     # demo accounts already exist: take the latest registered
//                                                    # demo project through assessment (asks only the demo password)
//
// Prompts (hidden) for the institution administrator's password and ONE password shared by all demo accounts.
// Passwords are never printed or written to disk. A step log (no secrets) is written to .demo-walkthrough.log.
import { appendFileSync, writeFileSync } from "node:fs";
import readline from "node:readline";

const BASE = (process.argv.includes("--base") ? process.argv[process.argv.indexOf("--base") + 1] : "https://apmis.vercel.app").replace(/\/$/, "");
const API = `${BASE}/api/v1`;
const LOG = ".demo-walkthrough.log";
const CONTINUE = process.argv.includes("--continue");
const DEMO_DOMAIN = "nsuk-demo.test";
const ROLES = [
  ["INSTITUTION_ADMIN", "Demo Institution Admin"],
  ["FACULTY_ADMIN", "Demo Faculty Admin"],
  ["HEAD_OF_DEPARTMENT", "Demo Head of Department"],
  ["PROGRAMME_COORDINATOR", "Demo Programme Coordinator"],
  ["POSTGRADUATE_COORDINATOR", "Demo Postgraduate Coordinator"],
  ["PRINCIPAL_SUPERVISOR", "Demo Principal Supervisor"],
  ["CO_SUPERVISOR", "Demo Co-Supervisor"],
  ["STUDENT", "Demo Student"],
  ["INTERNAL_ASSESSOR", "Demo Internal Assessor"],
  ["EXTERNAL_EXAMINER", "Demo External Examiner"]
];
const emailFor = (role) => `demo.${role.toLowerCase().replace(/_/g, "-")}@${DEMO_DOMAIN}`;

// ---------- prompts ----------
function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (text) => { if (text.includes(question)) process.stdout.write(text); else if (text !== "\r\n" && text !== "\n") process.stdout.write("*"); };
    rl.question(question, (answer) => { rl.close(); if (hidden) process.stdout.write("\n"); resolve(answer.trim()); });
  });
}

// ---------- logging ----------
writeFileSync(LOG, `# APMIS demo walkthrough on ${BASE} — ${new Date().toISOString()}\n`);
const results = [];
function log(status, actor, step, detail = "") {
  const line = `${status.padEnd(5)} | ${actor.padEnd(26)} | ${step}${detail ? ` — ${detail}` : ""}`;
  results.push({ status, actor, step, detail });
  appendFileSync(LOG, `${line}\n`);
  const colour = status === "OK" ? "\x1b[32m" : status === "SKIP" || status === "INFO" ? "\x1b[36m" : status === "BLOCK" ? "\x1b[33m" : "\x1b[31m";
  console.log(`${colour}${line}\x1b[0m`);
}

// ---------- HTTP with per-actor cookies ----------
class Actor {
  constructor(name) { this.name = name; this.cookies = new Map(); }
  async call(method, path, body, { form = false } = {}) {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const headers = { origin: BASE };
      if (this.cookies.size) headers.cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      let payload;
      if (form) payload = body; else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
      const response = await fetch(`${API}${path}`, { method, headers, body: payload });
      for (const cookie of response.headers.getSetCookie?.() ?? []) {
        const [pair] = cookie.split(";");
        const index = pair.indexOf("=");
        const name = pair.slice(0, index).trim();
        const value = pair.slice(index + 1).trim();
        if (value) this.cookies.set(name, value); else this.cookies.delete(name);
      }
      if (response.status === 429) {
        console.log(`\x1b[2m        rate limited on ${path}; waiting 62s (the API allows only a few sign-ins per minute)...\x1b[0m`);
        await new Promise((resolve) => setTimeout(resolve, 62_000));
        continue;
      }
      const text = await response.text();
      let data; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
      if (!response.ok) {
        const message = Array.isArray(data?.message) ? data.message.join("; ") : data?.message ?? text.slice(0, 200);
        const error = new Error(`${response.status} ${message}`);
        error.status = response.status; error.data = data;
        throw error;
      }
      return data;
    }
    throw new Error(`429 still rate limited on ${path}`);
  }
  async login(email, password) { await this.call("POST", "/auth/login", { email, password }); return this.call("GET", "/auth/me"); }
}

async function step(actor, name, fn, { critical = false } = {}) {
  try {
    const value = await fn();
    const detail = typeof value === "string" ? value : "";
    log("OK", actor.name ?? actor, name, detail);
    return value;
  } catch (error) {
    log("FAIL", actor.name ?? actor, name, error.message);
    if (critical) throw new Error(`Stopping: "${name}" is required for the remaining steps.`);
    return undefined;
  }
}

async function expectRefused(actor, name, fn) {
  try { await fn(); log("FAIL", actor.name, name, "was allowed but should have been refused"); }
  catch (error) { if (error.status >= 400 && error.status < 500) log("OK", actor.name, name, `refused as expected: ${error.message}`); else log("FAIL", actor.name, name, error.message); }
}

function pdf(label) {
  return new Blob([`%PDF-1.4\n% APMIS demo document: ${label}\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n`], { type: "application/pdf" });
}

// ---------- walkthrough ----------
async function main() {
  console.log(`\nAPMIS demo walkthrough on ${BASE}\n`);
  const adminEmail = await ask("Institution administrator email: ");
  const adminPassword = await ask("Institution administrator password: ", true);
  let demoPassword = "";
  while (demoPassword.length < 12) {
    demoPassword = await ask("Choose ONE password for all demo accounts (12+ characters): ", true);
    if (demoPassword.length < 12) { console.log("  Use at least 12 characters."); continue; }
    if (demoPassword !== await ask("Type the demo password again: ", true)) { console.log("  The passwords do not match."); demoPassword = ""; }
  }
  console.log("");

  const admin = new Actor("Institution Admin (you)");
  const me = await step(admin, "Sign in", () => admin.login(adminEmail, adminPassword), { critical: true });
  const institutionRole = me.roles.find((r) => r.role === "INSTITUTION_ADMIN" && r.institutionId);
  if (!institutionRole) throw new Error("This account is not an institution administrator.");
  const inst = institutionRole.institutionId;
  const I = `/institutions/${inst}`;
  log("INFO", admin.name, "Institution", `${institutionRole.institution.name} (${institutionRole.institution.slug})`);

  // 1. Academic structure (reused if it already exists)
  let structure = await admin.call("GET", `${I}/structure`);
  const findFaculty = () => structure.faculties.find((f) => f.code === "DEMOFC");
  if (!findFaculty()) await step(admin, "Create faculty: Faculty of Computing (demo)", () => admin.call("POST", `${I}/faculties`, { name: "Faculty of Computing (demo)", code: "DEMOFC" }));
  else log("SKIP", admin.name, "Faculty of Computing (demo) already exists");
  structure = await admin.call("GET", `${I}/structure`);
  const faculty = findFaculty();
  if (!faculty.departments.find((d) => d.code === "DEMOCS")) await step(admin, "Create department: Computer Science (demo)", () => admin.call("POST", `${I}/departments`, { name: "Computer Science (demo)", code: "DEMOCS", facultyId: faculty.id }));
  else log("SKIP", admin.name, "Computer Science (demo) already exists");
  structure = await admin.call("GET", `${I}/structure`);
  const department = findFaculty().departments.find((d) => d.code === "DEMOCS");
  if (!department.programmes.find((p) => p.code === "DEMOMSC")) await step(admin, "Create programme: MSc Computer Science (demo)", () => admin.call("POST", `${I}/programmes`, { name: "MSc Computer Science (demo)", code: "DEMOMSC", departmentId: department.id, qualification: "MSC" }));
  else log("SKIP", admin.name, "MSc Computer Science (demo) already exists");
  if (!structure.academicSessions.find((s) => s.name === "2026/2027 (demo)")) await step(admin, "Create session: 2026/2027 (demo)", () => admin.call("POST", `${I}/sessions`, { name: "2026/2027 (demo)", startsOn: "2026-09-01", endsOn: "2027-08-31", isCurrent: true }));
  else log("SKIP", admin.name, "Session 2026/2027 (demo) already exists");
  structure = await admin.call("GET", `${I}/structure`);
  const programme = findFaculty().departments.find((d) => d.code === "DEMOCS").programmes.find((p) => p.code === "DEMOMSC");
  const session = structure.academicSessions.find((s) => s.name === "2026/2027 (demo)");
  if (!programme || !session) throw new Error("Stopping: the demo programme or session could not be created.");

  // 2. A required guideline the student must acknowledge before registration
  const guidelines = await admin.call("GET", `${I}/guidelines`);
  if (!guidelines.find((g) => g.title === "Research ethics and originality (demo)")) {
    await step(admin, "Publish required guideline: Research ethics and originality (demo)", () => admin.call("POST", `${I}/guidelines`, { title: "Research ethics and originality (demo)", body: "Students must obtain ethical clearance where human participants are involved, cite all sources, and confirm the work is their own.", isRequired: true }));
  } else log("SKIP", admin.name, "Demo guideline already published");

  // 3. Invite and activate one account per role
  const { members, pendingInvitations } = await admin.call("GET", `${I}/members`);
  const actors = {};
  for (const [role, fullName] of ROLES) {
    const email = emailFor(role);
    const actor = new Actor(fullName);
    actors[role] = actor;
    const existing = members.find((m) => m.email === email);
    if (existing?.roles.includes(role)) { log("SKIP", admin.name, `Invite ${role}`, `${email} already has this role`); continue; }
    if (pendingInvitations.find((i) => i.email === email && i.role === role)) log("INFO", admin.name, `Invite ${role}`, "an earlier invitation is pending; issuing a new one");
    const invitation = await step(admin, `Invite ${role}`, async () => { const r = await admin.call("POST", `${I}/members/invitations`, { email, role }); actor.invitation = r; return email; });
    if (!invitation || !actor.invitation?.invitationUrl) continue;
    const token = new URL(actor.invitation.invitationUrl).searchParams.get("token");
    await step(actor, "Accept invitation and set password", () => new Actor("anon").call("POST", "/auth/accept-invitation", { token, fullName, password: demoPassword }));
  }
  for (const [role] of ROLES) await step(actors[role], "Sign in", async () => { const u = await actors[role].login(emailFor(role), demoPassword); return u.roles.map((r) => r.role).join(", "); });

  // 4. Profiles
  const students = await admin.call("GET", `${I}/students`);
  let student = students.find((s) => s.user?.email === emailFor("STUDENT") || s.matriculationNumber === "NSUK/DEMO/2026/001");
  if (!student) student = await step(admin, "Create student profile (MSc, matric NSUK/DEMO/2026/001)", () => admin.call("POST", `${I}/students`, { email: emailFor("STUDENT"), matriculationNumber: "NSUK/DEMO/2026/001", programmeId: programme.id, academicSessionId: session.id }), { critical: true });
  else log("SKIP", admin.name, "Student profile already exists");
  const supervisors = await admin.call("GET", `${I}/supervisors`);
  const supervisorProfile = {};
  for (const [role, number, title] of [["PRINCIPAL_SUPERVISOR", "DEMO-STAFF-001", "Professor of Computer Science"], ["CO_SUPERVISOR", "DEMO-STAFF-002", "Senior Lecturer"]]) {
    supervisorProfile[role] = supervisors.find((s) => s.user?.email === emailFor(role)) ?? await step(admin, `Create supervisor profile for ${role}`, () => admin.call("POST", `${I}/supervisors`, { email: emailFor(role), employeeNumber: number, jobTitle: title }), { critical: true });
  }

  // 5. Student drafts the project
  const S = actors.STUDENT;
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  const proposal = {
    studentProfileId: student.id,
    title: `Machine learning early warning system for student dropout in Nigerian universities (demo ${stamp})`,
    researchAim: "To design and evaluate a machine learning model that predicts the risk of student dropout early enough for academic advisers to intervene.",
    problemStatement: "Nigerian universities identify struggling students late, usually after examination results are released, when remedial support is less effective. Existing records are not used to flag risk early.",
    generalObjective: "Develop and validate an early warning model for student dropout risk using institutional records.",
    specificObjectives: ["Identify academic and demographic factors associated with dropout.", "Train and compare classification models on anonymised records.", "Evaluate the model with advisers and propose an intervention workflow."],
    researchQuestions: ["Which factors best predict dropout risk in the first two semesters?", "How accurately can dropout be predicted before the first examination?"],
    methodology: "Retrospective analysis of anonymised student records, followed by model training, cross-validation and a usability evaluation with academic advisers."
  };
  await step(S, "Preview similarity check before submitting", async () => { const r = await S.call("POST", `${I}/similarity-check`, { title: proposal.title, researchAim: proposal.researchAim, problemStatement: proposal.problemStatement, generalObjective: proposal.generalObjective, specificObjectives: proposal.specificObjectives }); return `highest match ${Math.round((r.topScore ?? 0) * 100)}% (threshold ${r.thresholdPercent ?? "?"}%)`; });
  const project = await step(S, "Submit draft project", () => S.call("POST", `${I}/projects`, proposal), { critical: true });
  const P = `${I}/projects/${project.id}`;
  const checklist = await step(S, "Read guideline checklist", () => S.call("GET", `${P}/compliance`));
  for (const g of (checklist ?? []).filter((x) => x.isRequired && !x.acknowledgement)) await step(S, `Acknowledge guideline: ${g.title}`, () => S.call("POST", `${P}/compliance/${g.id}/acknowledge`));

  // 6. Programme coordinator assigns supervisors and registers the project
  const PC = actors.PROGRAMME_COORDINATOR;
  await step(PC, "Assign Principal Supervisor", () => PC.call("POST", `${P}/supervisors`, { supervisorProfileId: supervisorProfile.PRINCIPAL_SUPERVISOR.id, isPrincipal: true }), { critical: true });
  await step(PC, "Assign Co-Supervisor", () => PC.call("POST", `${P}/supervisors`, { supervisorProfileId: supervisorProfile.CO_SUPERVISOR.id, isPrincipal: false }));
  await step(PC, "Register project", async () => {
    try { await PC.call("PATCH", `${P}/status`, { status: "REGISTERED" }); return "registered"; } catch (error) {
      if (error.data?.code !== "SIMILARITY_THRESHOLD" && !/similar/i.test(error.message)) throw error;
      await PC.call("PATCH", `${P}/status`, { status: "REGISTERED", overrideReason: "Demo run: this proposal intentionally repeats an earlier demo project, so the similarity override is recorded." });
      return "registered with a recorded similarity override (earlier demo projects use the same text)";
    }
  }, { critical: true });

  // 7. Document review cycle: proposal v1 -> co-supervisor requests changes -> v2 -> principal approves
  const D = `${P}/documents`;
  const v1Form = new FormData(); v1Form.set("kind", "PROPOSAL"); v1Form.set("title", "Research proposal"); v1Form.set("note", "First submission."); v1Form.set("file", pdf(`proposal v1 ${stamp}`), "proposal-v1.pdf");
  const document = await step(S, "Upload proposal (version 1, PDF)", () => S.call("POST", D, v1Form, { form: true }), { critical: true });
  const latestVersion = async (who) => (await who.call("GET", D)).find((d) => d.id === document.id).versions[0];
  const v1 = await latestVersion(actors.CO_SUPERVISOR);
  await step(actors.CO_SUPERVISOR, "Review v1: request changes", () => actors.CO_SUPERVISOR.call("PATCH", `${D}/${document.id}/versions/${v1.id}/review`, { status: "CHANGES_REQUESTED", reviewNote: "Please narrow the scope to one faculty and describe how records will be anonymised." }));
  await step(actors.PRINCIPAL_SUPERVISOR, "Download v1 to read it", async () => { const r = await fetch(`${API}${D}/${document.id}/versions/${v1.id}/download`, { headers: { cookie: [...actors.PRINCIPAL_SUPERVISOR.cookies].map(([k, v]) => `${k}=${v}`).join("; "), origin: BASE } }); if (!r.ok) throw new Error(`${r.status}`); return `${(await r.arrayBuffer()).byteLength} bytes`; });
  const v2Form = new FormData(); v2Form.set("note", "Scope narrowed to the Faculty of Computing; anonymisation plan added."); v2Form.set("file", pdf(`proposal v2 ${stamp}`), "proposal-v2.pdf");
  await step(S, "Upload revised proposal (version 2)", () => S.call("POST", `${D}/${document.id}/versions`, v2Form, { form: true }));
  const v2 = await latestVersion(actors.PRINCIPAL_SUPERVISOR);
  await step(actors.PRINCIPAL_SUPERVISOR, "Review v2: approve", () => actors.PRINCIPAL_SUPERVISOR.call("PATCH", `${D}/${document.id}/versions/${v2.id}/review`, { status: "APPROVED", reviewNote: "Approved. Proceed to data collection." }));

  // 8. Oversight roles look at the project
  for (const role of ["HEAD_OF_DEPARTMENT", "FACULTY_ADMIN", "POSTGRADUATE_COORDINATOR", "INSTITUTION_ADMIN"]) {
    await step(actors[role], "Open the project", async () => { const p = await actors[role].call("GET", P); return `status ${p.status}`; });
  }

  // 9. Postgraduate fees (MSc student)
  const PGC = actors.POSTGRADUATE_COORDINATOR;
  const feeItems = await step(PGC, "List fee items", () => PGC.call("GET", `${I}/fee-items`)) ?? [];
  const fee = feeItems.find((f) => f.code === "DEMO-BENCH") ?? await step(PGC, "Create fee item: Bench fee (demo) NGN 50,000", () => PGC.call("POST", `${I}/fee-items`, { code: "DEMO-BENCH", name: "Bench fee (demo)", amountMinor: 5_000_000, currency: "NGN", qualification: "MSC" }));
  const due = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
  if (fee) await step(PGC, "Issue invoice to the student", async () => { const inv = await PGC.call("POST", `${I}/invoices`, { studentProfileId: student.id, academicSessionId: session.id, feeItemIds: [fee.id], dueDate: due }); return inv.number; });
  await step(S, "View own invoices", async () => { const list = await S.call("GET", `${I}/invoices`); return `${list.length} invoice(s)`; });

  // 10. Full report, internal assessment, external examination, completion
  await runAssessment(actors, I, project.id, stamp);
  summary();
}

function summary() {
  const failed = results.filter((r) => r.status === "FAIL").length;
  const blocked = results.filter((r) => r.status === "BLOCK").length;
  console.log(`\nDone: ${results.filter((r) => r.status === "OK").length} OK, ${failed} failed, ${blocked} blocked. Project: ${BASE}/projects`);
  console.log(`Demo accounts use the password you chose; emails are demo.<role>@${DEMO_DOMAIN}. Log: ${LOG}`);
}

// ---------- assessment stage ----------
async function runAssessment(actors, I, projectId, stamp) {
  const S = actors.STUDENT, PC = actors.PROGRAMME_COORDINATOR, PGC = actors.POSTGRADUATE_COORDINATOR, PS = actors.PRINCIPAL_SUPERVISOR;
  const IA = actors.INTERNAL_ASSESSOR, EE = actors.EXTERNAL_EXAMINER, HOD = actors.HEAD_OF_DEPARTMENT;
  const P = `${I}/projects/${projectId}`;
  const D = `${P}/documents`;
  const overview = (who = PC) => who.call("GET", `${P}/assessment`);
  let state = await overview();

  // a. Student submits the full report; principal supervisor approves it
  if (state.status === "REGISTERED") {
    const docs = await S.call("GET", D);
    let report = docs.find((d) => d.kind === "FULL_REPORT");
    if (!report) {
      const form = new FormData(); form.set("kind", "FULL_REPORT"); form.set("title", "Dissertation – full report"); form.set("note", "Complete dissertation for supervisor sign-off."); form.set("file", pdf(`full report ${stamp}`), "dissertation.pdf");
      report = await step(S, "Upload full report (dissertation, PDF)", () => S.call("POST", D, form, { form: true }), { critical: true });
    } else log("SKIP", S.name, "Full report already uploaded");
    const latest = (await PS.call("GET", D)).find((d) => d.id === report.id).versions[0];
    if (latest.status === "SUBMITTED") await step(PS, "Review full report: approve for assessment", () => PS.call("PATCH", `${D}/${report.id}/versions/${latest.id}/review`, { status: "APPROVED", reviewNote: "Approved for internal assessment." }), { critical: true });
    else log("SKIP", PS.name, `Full report v${latest.versionNumber} already ${latest.status}`);

    // b. Programme coordinator assigns the internal assessor and starts internal assessment
    const candidates = await step(PC, "List available assessors and examiners", async () => { const c = await PC.call("GET", `${I}/assessors`); PC.candidates = c; return `${c.length} candidate(s)`; });
    const internal = (candidates === undefined ? [] : PC.candidates).find((c) => c.email === emailFor("INTERNAL_ASSESSOR") && c.kind === "INTERNAL");
    if (!state.assessors.some((a) => a.isActive && a.kind === "INTERNAL")) await step(PC, "Assign Internal Assessor", () => PC.call("POST", `${P}/assessors`, { userId: internal.id, kind: "INTERNAL" }), { critical: true });
    await expectRefused(PS, "Principal Supervisor tries to assign an assessor", () => PS.call("POST", `${P}/assessors`, { userId: internal.id, kind: "INTERNAL" }));
    await step(PC, "Start internal assessment", async () => { const r = await PC.call("POST", `${P}/assessment/stage`, { action: "START_INTERNAL" }); return `status ${r.status}`; }, { critical: true });
    state = await overview();
  }

  // c. Internal assessor reviews and reports
  if (state.status === "INTERNAL_ASSESSMENT") {
    await expectRefused(S, "Student tries to upload during assessment", async () => { const docs = await S.call("GET", D); const form = new FormData(); form.set("file", pdf("late change"), "late.pdf"); return S.call("POST", `${D}/${docs[0].id}/versions`, form, { form: true }); });
    await step(IA, "See the project in their list", async () => { const list = await IA.call("GET", `${I}/projects`); if (!list.some((p) => p.id === projectId)) throw new Error(`not visible (${list.length} project(s))`); return `${list.length} project(s) visible`; });
    await step(IA, "Download the full report", async () => { const report = (await IA.call("GET", D)).find((d) => d.kind === "FULL_REPORT"); const v = report.versions[0]; const r = await fetch(`${API}${D}/${report.id}/versions/${v.id}/download`, { headers: { cookie: [...IA.cookies].map(([k, v2]) => `${k}=${v2}`).join("; "), origin: BASE } }); if (!r.ok) throw new Error(`${r.status}`); return `${(await r.arrayBuffer()).byteLength} bytes`; });
    await expectRefused(EE, "External examiner tries to report during internal assessment", () => EE.call("POST", `${P}/assessment/reports`, { score: 70, recommendation: "PASS", comments: "This should be refused because the project is in internal assessment." }));
    const mine = await overview(IA);
    if (mine.canSubmit) await step(IA, "Submit internal assessment report", async () => { const r = await IA.call("POST", `${P}/assessment/reports`, { score: 68, recommendation: "MINOR_CORRECTIONS", comments: "A well-motivated study with a sound methodology. The literature review should engage more with African higher-education dropout studies, and the evaluation chapter needs a baseline comparison. Minor corrections." }); return `score ${r.score}, ${r.recommendation}`; }, { critical: true });
    else log("SKIP", IA.name, "Internal report already submitted for this round");
    await expectRefused(IA, "Internal assessor tries to submit a second report", () => IA.call("POST", `${P}/assessment/reports`, { score: 90, recommendation: "PASS", comments: "A second report in the same round must be refused by the system." }));

    // d. Postgraduate coordinator assigns the external examiner and starts external examination
    const candidates = await PGC.call("GET", `${I}/assessors`);
    const external = candidates.find((c) => c.email === emailFor("EXTERNAL_EXAMINER") && c.kind === "EXTERNAL");
    if (!state.assessors.some((a) => a.isActive && a.kind === "EXTERNAL")) await step(PGC, "Assign External Examiner", () => PGC.call("POST", `${P}/assessors`, { userId: external.id, kind: "EXTERNAL" }), { critical: true });
    await step(PGC, "Send to external examination", async () => { const r = await PGC.call("POST", `${P}/assessment/stage`, { action: "START_EXTERNAL" }); return `status ${r.status}`; }, { critical: true });
    state = await overview();
  }

  // e. External examiner reports; students cannot see reports before completion
  if (state.status === "EXTERNAL_EXAMINATION") {
    await step(EE, "Open the project", async () => { const p = await EE.call("GET", P); return `status ${p.status}`; });
    const mine = await overview(EE);
    if (mine.canSubmit) await step(EE, "Submit external examiner report", async () => { const r = await EE.call("POST", `${P}/assessment/reports`, { score: 72, recommendation: "PASS", comments: "The dissertation makes a clear, practical contribution and the corrections requested at internal assessment have been addressed. I recommend the award of the degree." }); return `score ${r.score}, ${r.recommendation}`; }, { critical: true });
    else log("SKIP", EE.name, "External report already submitted for this round");
    await step(S, "Check assessment progress (reports hidden until completion)", async () => { const o = await overview(S); return `${o.reports.length} report(s) visible, stage ${o.status}`; });
    await step(HOD, "Review assessment reports", async () => { const o = await overview(HOD); return o.reports.map((r) => `${r.kind.toLowerCase()} ${r.score}/100 ${r.recommendation}`).join("; "); });
    await step(PC, "Mark project completed", async () => { const r = await PC.call("POST", `${P}/assessment/stage`, { action: "COMPLETE" }); return `status ${r.status}`; }, { critical: true });
    state = await overview();
  }

  if (state.status !== "COMPLETED") { log("FAIL", "APMIS", "Project did not reach Completed", `stage ${state.status}`); return; }
  await step(S, "See final result", async () => { const o = await overview(S); return `${o.status}; ${o.reports.map((r) => `${r.assessor.fullName}: ${r.score}/100 ${r.recommendation}`).join("; ")}`; });
  await step(PS, "See final result", async () => { const p = await PS.call("GET", P); return `status ${p.status}`; });
  await expectRefused(S, "Student tries to upload after completion", async () => { const docs = await S.call("GET", D); const form = new FormData(); form.set("file", pdf("after completion"), "after.pdf"); return S.call("POST", `${D}/${docs[0].id}/versions`, form, { form: true }); });
}

// ---------- --continue: reuse the demo accounts and the latest registered demo project ----------
async function continueAssessment() {
  console.log(`\nAPMIS demo walkthrough (assessment only) on ${BASE}\n`);
  const demoPassword = await ask("Password of the demo accounts: ", true);
  console.log("");
  const actors = {};
  for (const role of ["STUDENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR", "PRINCIPAL_SUPERVISOR", "INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER", "HEAD_OF_DEPARTMENT"]) {
    actors[role] = new Actor(ROLES.find(([r]) => r === role)[1]);
    await step(actors[role], "Sign in", async () => { const u = await actors[role].login(emailFor(role), demoPassword); actors[role].me = u; return u.roles.map((r) => r.role).join(", "); }, { critical: true });
  }
  const inst = actors.STUDENT.me.roles.find((r) => r.role === "STUDENT").institutionId;
  const I = `/institutions/${inst}`;
  const projects = await actors.STUDENT.call("GET", `${I}/projects`);
  const project = projects.find((p) => p.title.includes("(demo") && ["REGISTERED", "INTERNAL_ASSESSMENT", "EXTERNAL_EXAMINATION"].includes(p.status));
  if (!project) throw new Error("No registered demo project found. Run the full walkthrough first.");
  log("INFO", actors.STUDENT.name, "Project", `${project.reference} — ${project.status}`);
  await runAssessment(actors, I, project.id, new Date().toISOString().slice(0, 16).replace("T", " "));
  summary();
}

(CONTINUE ? continueAssessment() : main()).catch((error) => { log("FAIL", "walkthrough", "Stopped", error.message); process.exitCode = 1; });
