"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { BookOpenCheck, GraduationCap, LayoutDashboard, ListChecks, Users, WalletCards } from "lucide-react";
import { getCurrentUser, type CurrentUser } from "@/lib/api";

export const MANAGER_ROLES = ["INSTITUTION_ADMIN", "FACULTY_ADMIN", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR"];
export const GUIDELINE_MANAGER_ROLES = ["INSTITUTION_ADMIN", "HEAD_OF_DEPARTMENT", "PROGRAMME_COORDINATOR", "POSTGRADUATE_COORDINATOR"];
export const PROJECT_ROLES = [...MANAGER_ROLES, "PRINCIPAL_SUPERVISOR", "CO_SUPERVISOR", "STUDENT", "INTERNAL_ASSESSOR", "EXTERNAL_EXAMINER"];

export const ROLE_LABELS: Record<string, string> = {
  SAAS_SUPER_ADMIN: "SaaS administrator", INSTITUTION_ADMIN: "Institution administrator", FACULTY_ADMIN: "Faculty administrator",
  HEAD_OF_DEPARTMENT: "Head of department", PROGRAMME_COORDINATOR: "Programme coordinator", POSTGRADUATE_COORDINATOR: "Postgraduate coordinator",
  PRINCIPAL_SUPERVISOR: "Principal supervisor", CO_SUPERVISOR: "Co-supervisor", STUDENT: "Student", INTERNAL_ASSESSOR: "Internal assessor", EXTERNAL_EXAMINER: "External examiner"
};

export type Workspace = { user: CurrentUser; institutionId: string; institutionName: string; roles: string[] };

/** Loads the signed-in user and picks the first institution where they hold one of `allowedRoles`. */
export function useInstitutionWorkspace(allowedRoles: string[]): Workspace | null {
  const router = useRouter();
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const key = allowedRoles.join(",");

  useEffect(() => {
    let alive = true;
    const allowed = key.split(",");
    void getCurrentUser().then((current) => {
      if (!alive) return;
      if (!current) { router.replace("/login"); return; }
      const membership = current.roles.find((item) => item.institutionId && item.institution && allowed.includes(item.role));
      if (!membership?.institutionId || !membership.institution) { router.replace("/dashboard"); return; }
      const institutionId = membership.institutionId;
      setWorkspace({ user: current, institutionId, institutionName: membership.institution.name, roles: current.roles.filter((item) => item.institutionId === institutionId).map((item) => item.role) });
    }).catch(() => { if (alive) router.replace("/login"); });
    return () => { alive = false; };
  }, [key, router]);

  return workspace;
}

export function WorkspaceLoading({ label }: { label: string }) {
  return <main className="loading-screen"><div className="loading-mark">A</div><p>{label}</p></main>;
}

export function WorkspaceShell({ workspace, active, title, children }: { workspace: Workspace; active: string; title: string; children: ReactNode }) {
  const { roles } = workspace;
  const items = [
    { label: "Overview", href: "/dashboard", icon: LayoutDashboard, show: true },
    { label: "Academic setup", href: "/settings/academic", icon: GraduationCap, show: roles.includes("INSTITUTION_ADMIN") },
    { label: "People & access", href: "/people", icon: Users, show: roles.some((role) => MANAGER_ROLES.includes(role)) },
    { label: "Projects", href: "/projects", icon: BookOpenCheck, show: roles.some((role) => PROJECT_ROLES.includes(role)) },
    { label: "Guidelines", href: "/guidelines", icon: ListChecks, show: roles.some((role) => PROJECT_ROLES.includes(role)) },
    { label: "Fees & payments", href: "/fees", icon: WalletCards, show: roles.some((role) => ["INSTITUTION_ADMIN", "POSTGRADUATE_COORDINATOR", "STUDENT"].includes(role)) }
  ].filter((item) => item.show);

  return <div className="app-layout">
    <aside className="sidebar"><a href="/dashboard" className="brand"><span className="brand-mark">A</span><span>APMIS</span></a><div className="nav-label">Workspace</div>
      <nav aria-label="Main navigation">{items.map((item) => { const Icon = item.icon; const isActive = item.href === active; return <a key={item.href} href={item.href} className={`nav-link${isActive ? " active" : ""}`} aria-current={isActive ? "page" : undefined}><Icon className="nav-icon" strokeWidth={1.8}/>{item.label}</a>; })}</nav>
      <div className="sidebar-bottom"><div className="institution-mini">{workspace.institutionName}</div><div className="sidebar-hint">Institution workspace</div></div>
    </aside>
    <div className="main-area"><header className="topbar"><div className="crumb">Workspace <span aria-hidden="true"> / </span><strong>{title}</strong></div><div className="top-actions"><span className="profile-name">{workspace.user.fullName}</span></div></header>
      <main className="content">{children}</main>
    </div>
  </div>;
}

export function errorMessage(cause: unknown, fallback = "The request could not be completed.") {
  return cause instanceof Error ? cause.message : fallback;
}
