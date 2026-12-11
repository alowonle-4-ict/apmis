import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { prisma } from "../database/prisma-client";
import type { AuthenticatedRequest } from "./auth.types";
import { hasScopedPermissions, PERMISSIONS_KEY, type Permission } from "./permissions";

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]) ?? [];
    if (required.length === 0) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user?.sub) throw new UnauthorizedException();
    const targetInstitutionId = (request as typeof request & { params?: Record<string, string> }).params?.institutionId;
    const roles = await prisma.userRole.findMany({ where: { userId: request.user.sub }, select: { role: true, institutionId: true } });
    if (!hasScopedPermissions(roles, typeof targetInstitutionId === "string" ? targetInstitutionId : undefined, required)) throw new ForbiddenException("You do not have permission to access this resource.");
    return true;
  }
}
