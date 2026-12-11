import { SetMetadata } from "@nestjs/common";
import type { Role } from "@prisma/client";

export const PERMISSIONS_KEY = "apmis:permissions";
export type Permission = "platform:overview" | "institutions:manage" | "institution:read" | "institution:manage" | "people:read" | "people:manage" | "academic-structure:read" | "academic-structure:manage" | "subscriptions:manage" | "students:read" | "students:manage" | "supervisors:read" | "supervisors:manage" | "projects:read" | "projects:create" | "projects:manage" | "documents:upload" | "documents:review" | "guidelines:manage" | "fees:read" | "fees:manage" | "assessments:manage" | "assessments:submit";
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

const rolePermissions: Record<Role, Permission[]> = {
  SAAS_SUPER_ADMIN: ["platform:overview", "institutions:manage", "subscriptions:manage"],
  INSTITUTION_ADMIN: ["institution:read", "institution:manage", "people:read", "people:manage", "academic-structure:read", "academic-structure:manage", "students:read", "students:manage", "supervisors:read", "supervisors:manage", "projects:read", "projects:create", "projects:manage", "documents:upload", "documents:review", "guidelines:manage", "fees:read", "fees:manage", "assessments:manage"],
  FACULTY_ADMIN: ["institution:read", "people:read", "academic-structure:read", "students:read", "supervisors:read", "projects:read", "projects:create", "projects:manage", "documents:upload", "documents:review", "assessments:manage"],
  HEAD_OF_DEPARTMENT: ["institution:read", "people:read", "academic-structure:read", "students:read", "supervisors:read", "projects:read", "projects:create", "projects:manage", "documents:upload", "documents:review", "guidelines:manage", "assessments:manage"],
  PROGRAMME_COORDINATOR: ["institution:read", "people:read", "academic-structure:read", "students:read", "supervisors:read", "projects:read", "projects:create", "projects:manage", "documents:upload", "documents:review", "guidelines:manage", "assessments:manage"],
  POSTGRADUATE_COORDINATOR: ["institution:read", "people:read", "academic-structure:read", "students:read", "supervisors:read", "projects:read", "projects:create", "projects:manage", "documents:upload", "documents:review", "guidelines:manage", "fees:read", "fees:manage", "assessments:manage"],
  PRINCIPAL_SUPERVISOR: ["projects:read", "supervisors:read", "documents:review"],
  CO_SUPERVISOR: ["projects:read", "supervisors:read", "documents:review"],
  STUDENT: ["projects:read", "projects:create", "students:read", "documents:upload", "fees:read"],
  INTERNAL_ASSESSOR: ["projects:read", "assessments:submit"],
  EXTERNAL_EXAMINER: ["projects:read", "assessments:submit"]
};

export function hasPermissions(roles: Role[], required: Permission[]): boolean {
  const granted = new Set(roles.flatMap((role) => rolePermissions[role]));
  return required.every((permission) => granted.has(permission));
}

export type ScopedRoleAssignment = { role: Role; institutionId: string | null };

export function hasScopedPermissions(assignments: ScopedRoleAssignment[], institutionId: string | undefined, required: Permission[]): boolean {
  const scoped = institutionId === undefined
    ? assignments
    : assignments.filter(({ role, institutionId: assignedInstitution }) => assignedInstitution === institutionId || (assignedInstitution === null && role === "SAAS_SUPER_ADMIN"));
  return hasPermissions(scoped.map(({ role }) => role), required);
}
