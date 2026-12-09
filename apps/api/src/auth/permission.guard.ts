import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Role } from "@prisma/client";
import { prisma } from "../database/prisma-client";
import type { AuthenticatedRequest } from "./auth.types";
import { hasPermissions, PERMISSIONS_KEY, type Permission } from "./permissions";

@Injectable()
export class PermissionGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<Permission[]>(PERMISSIONS_KEY, [context.getHandler(), context.getClass()]) ?? [];
    if (required.length === 0) return true;
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.user?.sub) throw new UnauthorizedException();
    const roles = await prisma.userRole.findMany({ where: { userId: request.user.sub }, select: { role: true } });
    const validRoles = roles.map(({ role }) => role).filter((role): role is Role => Object.values(Role).includes(role));
    if (!hasPermissions(validRoles, required)) throw new ForbiddenException("You do not have permission to access this resource.");
    return true;
  }
}
