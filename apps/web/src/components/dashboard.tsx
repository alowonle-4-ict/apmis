"use client";

import { useEffect, useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Activity, Bell, BookOpenCheck, Building2, CalendarDays, CircleHelp, ClipboardCheck, FileText, GraduationCap, LayoutDashboard, LogOut, Settings2, ShieldCheck, Users, WalletCards } from "lucide-react";
import { API_URL, getCurrentUser, type CurrentUser } from "@/lib/api";

const navItems = [
  { label: "Overview", icon: LayoutDashboard, href: "/dashboard", roles: ["SAAS_SUPER_ADMIN", "INSTITUTION_ADMIN", "FACULTY_ADMIN", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR", "PRINCIPAL_SUPERVISOR", "CO_SUPERVISOR", "STUDENT", "INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER"] },
  { label: "Institutions", icon: Building2, href: "/admin/institutions", roles: ["SAAS_SUPER_ADMIN"] },
  { label: "Academic setup", icon: GraduationCap, href: "/settings/academic", roles: ["INSTITUTION_ADMIN"] },
  { label: "People & access", icon: Users, href: "/people", roles: ["INSTITUTION_ADMIN", "FACULTY_ADMIN", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR"] },
  { label: "Fees & payments", icon: WalletCards, href: "/fees", roles: ["INSTITUTION_ADMIN", "POSTGRADUATE_COORDINATOR", "STUDENT"] },
  { label: "Guidelines", icon: ClipboardCheck, href: "/guidelines", roles: ["INSTITUTION_ADMIN", "FACULTY_ADMIN", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR", "PRINCIPAL_SUPERVISOR", "CO_SUPERVISOR", "STUDENT", "INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER"] },
  { label: "Projects", icon: BookOpenCheck, href: "/projects", roles: ["INSTITUTION_ADMIN", "FACULTY_ADMIN", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR", "PRINCIPAL_SUPERVISOR", "CO_SUPERVISOR", "STUDENT", "INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER"] }
];

const plannedItems = [
  { label: "Assessments", icon: ClipboardCheck, roles: ["INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER", "INSTITUTION_ADMIN"] }
];

const roleLabels: Record<string, string> = {
  SAAS_SUPER_ADMIN: "SaaS administrator", INSTITUTION_ADMIN: "Institution administrator", FACULTY_ADMIN: "Faculty administrator",
  HEAD_OF_DEPARTMENT: "Head of department", PROGRAMME_COORDINATOR: "Programme coordinator", POSTGRADUATE_COORDINATOR: "Postgraduate coordinator",
  PRINCIPAL_SUPERVISOR: "Principal supervisor", CO_SUPERVISOR: "Co-supervisor", STUDENT: "Student", INTERNAL_ASSESSOR: "Internal assessor", EXTERNAL_EXAMINER: "External examiner"
};

function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? "").join(""); }

export function Dashboard() {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const roleNames = useMemo(() => user?.roles.map((item) => item.role) ?? [], [user]);
  const primaryRole = roleNames[0] ?? "";
  const institutionAdmin = roleNames.includes("INSTITUTION_ADMIN");
  const platformAdmin = roleNames.includes("SAAS_SUPER_ADMIN");
  const institution = user?.roles.find((item) => item.institution)?.institution;
  const nav = navItems.filter((item) => item.roles.some((role) => roleNames.includes(role)));
  const planned = plannedItems.filter((item) => item.roles.some((role) => roleNames.includes(role)));

  useEffect(() => {
    let alive = true;
    void getCurrentUser().then((result) => {
      if (!alive) return;
      setUser(result);
      setLoading(false);
      if (!result) router.replace("/login");
    }).catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [router]);

  async function signOut() {
    setSigningOut(true);
    try { await fetch(`${API_URL}/auth/logout`, { method: "POST", credentials: "include" }); } finally { router.replace("/login"); }
  }

  if (loading || !user) return <main className="loading-screen"><div className="loading-mark">A</div><p>{error ? "Could not reach the APMIS service." : "Opening your secure workspace…"}</p>{error && <button className="subtle-button" onClick={() => window.location.reload()}>Try again</button>}</main>;

  return (
    <div className="app-layout">
      <aside className="sidebar">
        <a href="/dashboard" className="brand"><span className="brand-mark">A</span><span>APMIS</span></a>
        <div className="nav-label">Workspace</div>
        <nav aria-label="Main navigation">{nav.map((item) => {
          const Icon = item.icon;
          const active = pathname === item.href;
          return <a key={item.label} href={item.href} className={`nav-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined}><Icon className="nav-icon" strokeWidth={1.8}/>{item.label}</a>;
        })}
        {planned.length > 0 && <><div className="nav-label">Coming in later phases</div>{planned.map((item) => { const Icon = item.icon; return <div key={item.label} className="nav-link nav-disabled" aria-disabled="true" title="This module is not available yet"><Icon className="nav-icon" strokeWidth={1.8}/>{item.label}</div>; })}</>}
        </nav>
        <div className="nav-label">Support</div>
        <div className="nav-link nav-disabled" aria-disabled="true" title="Support contact details are not configured"><CircleHelp className="nav-icon" strokeWidth={1.8}/>Help & support</div>
        <div className="sidebar-bottom"><div className="institution-mini">{institution?.name ?? "APMIS platform"}</div><div className="sidebar-hint">{institution ? "Institution workspace" : "Platform workspace"}</div></div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="crumb">Workspace <span aria-hidden="true"> / </span> <strong>Overview</strong></div>
          <div className="top-actions"><span className="icon-button" title="Notifications are not configured yet" aria-hidden="true"><Bell size={17}/></span><span className="avatar">{initials(user.fullName)}</span><div><div className="profile-name">{user.fullName}</div><div className="profile-role">{roleLabels[primaryRole] ?? "APMIS user"}</div></div><button className="icon-button" aria-label="Sign out" onClick={() => void signOut()} disabled={signingOut}><LogOut size={16}/></button></div>
        </header>
        <main className="content">
          <div className="page-heading">
            <div><div className="eyebrow">{institution?.name ?? "Platform administration"}</div><h1 className="page-title">Good day, {user.fullName.split(" ")[0]}</h1><p className="page-subtitle">Your workspace is ready. Here’s the current setup status.</p></div>
            <div className="date-chip"><CalendarDays size={13} style={{verticalAlign:"-2px",marginRight:7}}/>{new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(new Date())}</div>
          </div>
          <section className="stats-grid" aria-label="Workspace setup">
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Your access</span><span className="stat-icon"><ShieldCheck size={16}/></span></div><div className="stat-value">Active</div><div className="stat-foot">Signed in securely</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Assigned roles</span><span className="stat-icon green"><Users size={16}/></span></div><div className="stat-value">{user.roles.length}</div><div className="stat-foot">Scoped to your permissions</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Institution</span><span className="stat-icon amber"><Building2 size={16}/></span></div><div className="stat-value stat-text">{institution ? institution.name : "Platform"}</div><div className="stat-foot">{institution ? "Workspace connected" : "SaaS administration"}</div></article>
            <article className="stat-card"><div className="stat-top"><span className="stat-label">Academic records</span><span className="stat-icon purple"><FileText size={16}/></span></div><div className="stat-value stat-text"><a className="text-link" href="/projects">Projects</a></div><div className="stat-foot">Registration and supervision</div></article>
          </section>
          <section className="columns">
            <article className="panel setup-panel"><div className="panel-head"><div><h2 className="panel-title">Getting started</h2><p className="panel-subtitle">The platform foundation is in place. Domain modules are being added in phases.</p></div><Settings2 size={17} color="#8996a9"/></div>
              <div className="setup-list">
                <div className="setup-row"><span className="setup-check done"><ShieldCheck size={14}/></span><span><strong>Secure access</strong><small>Account and role scope are active.</small></span><span className="badge green">Ready</span></div>
                <div className="setup-row"><span className="setup-check done"><Building2 size={14}/></span><span><strong>Workspace connection</strong><small>{institution ? institution.name : "Platform administration workspace"}</small></span><span className="badge green">Ready</span></div>
                <div className="setup-row"><span className="setup-check done"><GraduationCap size={14}/></span><span><strong>Academic structure</strong><small>Faculties, departments and programmes · {institutionAdmin ? <a className="text-link" href="/settings/academic">Open setup</a> : platformAdmin ? <a className="text-link" href="/admin/institutions">Manage institutions</a> : "Ask your institution administrator to configure this."}</small></span><span className="badge green">Available</span></div>
                <div className="setup-row"><span className="setup-check"><Activity size={14}/></span><span><strong>Project workflows</strong><small>Project registration and supervision · <a className="text-link" href="/projects">Open projects</a></small></span><span className="badge green">Available</span></div>
              </div>
            </article>
            <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Your roles</h2><p className="panel-subtitle">Permissions are checked by the API.</p></div><ShieldCheck size={17} color="#8996a9"/></div>
              <div className="role-list">{user.roles.map((item) => <div className="role-row" key={`${item.role}:${item.institutionId ?? "global"}`}><span className="role-icon"><Users size={15}/></span><span><strong>{roleLabels[item.role] ?? item.role}</strong><small>{item.institution?.name ?? "Global platform scope"}</small></span></div>)}</div>
              <div className="privacy-note">Only account details and assigned role scope are shown here. Financial and student records are shown only to people with access.</div>
            </article>
          </section>
          <section className="panel phase-panel"><div className="panel-head"><div><h2 className="panel-title">APMIS project status</h2><p className="panel-subtitle">Fees, invoices and verified payments · Phase 6</p></div><span className="badge blue">Fees & payments</span></div><div className="phase-footer"><span><span className="phase-dot"/> Project registration, versioned documents with supervisor review, similarity checks, guideline acknowledgement and postgraduate fee invoicing with verified Paystack payments are available.</span><span className="version">v0.6</span></div></section>
        </main>
      </div>
    </div>
  );
}
