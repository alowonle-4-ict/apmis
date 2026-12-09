import { SetMetadata } from "@nestjs/common";
import type { Role } from "@prisma/client";

export const PERMISSIONS_KEY = "apmis:permissions";
export type Permission = "platform:overview" | "institutions:manage" | "institution:read" | "institution:manage" | "people:read";
export const RequirePermissions = (...permissions: Permission[]) => SetMetadata(PERMISSIONS_KEY, permissions);

const rolePermissions: Record<Role, Permission[]> = {
  SAAS_SUPER_ADMIN: ["platform:overview", "institutions:manage"],
  INSTITUTION_ADMIN: ["institution:read", "institution:manage", "people:read"],
  FACULTY_ADMIN: ["institution:read", "people:read"],
  HEAD_OF_DEPARTMENT: ["institution:read", "people:read"],
  PROGRAMME_COORDINATOR: ["institution:read", "people:read"],
  POSTGRADUATE_COORDINATOR: ["institution:read", "people:read"],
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
