import type { Role } from "@prisma/client";

export type AuthenticatedRequest = Express.Request & { user?: { sub: string } };
export type UserWithRoles = {
  id: string;
  email: string;
  fullName: string;
  roles: Array<{ role: Role; institutionId: string | null; institution: { id: string; name: string; slug: string } | null }>;
};
