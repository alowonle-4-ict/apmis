import { SetMetadata } from "@nestjs/common";
import type { Role } from "@prisma/client";

export const PERMISSIONS_KEY = "apmis:permissions";
export type Permission = "platform:overview" | "institutions:manage" | "institution:read" | "institution:manage" | "people:read" | "academic-structure:read" | "academic-structure:manage" | "subscriptions:manage";
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

const rolePermissions: Record<Role, Permission[]> = {
  SAAS_SUPER_ADMIN: ["platform:overview", "institutions:manage", "subscriptions:manage"],
  INSTITUTION_ADMIN: ["institution:read", "institution:manage", "people:read", "academic-structure:read", "academic-structure:manage"],
  FACULTY_ADMIN: ["institution:read", "people:read", "academic-structure:read"],
  HEAD_OF_DEPARTMENT: ["institution:read", "people:read", "academic-structure:read"],
  PROGRAMME_COORDINATOR: ["institution:read", "people:read", "academic-structure:read"],
  POSTGRADUATE_COORDINATOR: ["institution:read", "people:read", "academic-structure:read"],
  PRINCIPAL_SUPERVISOR: [],
  CO_SUPERVISOR: [],
  STUDENT: [],
  INTERNAL_ASSESSOR: [],
  EXTERNAL_EXAMINER: []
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
