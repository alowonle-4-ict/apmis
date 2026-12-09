import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AccountStatus, type PrismaClient } from "@prisma/client";
import type { AuthenticatedRequest } from "./auth.types";

@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(private readonly jwt: JwtService, @Inject("PRISMA") private readonly db: PrismaClient) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest & { cookies?: Record<string, string | undefined>; headers: Record<string, string | string[] | undefined> }>();
    const cookieToken = request.cookies?.apmis_access;
    const authorization = request.headers.authorization;
    const bearerToken = typeof authorization === "string" && authorization.startsWith("Bearer ") ? authorization.slice(7) : undefined;
    const token = cookieToken || bearerToken;
    if (!token) throw new UnauthorizedException("Authentication is required.");
    try {
      const claims = await this.jwt.verifyAsync<{ sub?: string; typ?: string }>(token);
      if (!claims.sub || claims.typ !== "access") throw new UnauthorizedException("Invalid access token.");
      const account = await this.db.user.findUnique({ where: { id: claims.sub }, select: { status: true } });
      if (!account || account.status !== AccountStatus.ACTIVE) throw new UnauthorizedException("Account access is disabled.");
      request.user = { sub: claims.sub };
      return true;
    } catch {
      throw new UnauthorizedException("Your session has expired. Sign in again.");
    }
  }
}
