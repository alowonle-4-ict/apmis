import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { Inject, Injectable, UnauthorizedException, ConflictException, ServiceUnavailableException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import { AccountStatus, Prisma, Role, type PrismaClient } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import type { BootstrapDto, GoogleLoginDto, LoginDto } from "./dto";
import { googleClientId, verifyGoogleAccessToken } from "./google";
import { SignupService } from "../signup/signup.service";

const ACCESS_COOKIE = "apmis_access";
const REFRESH_COOKIE = "apmis_refresh";
const REFRESH_PATH = "/api/v1/auth";

@Injectable()
export class AuthService {
  constructor(
    @Inject("PRISMA") private readonly db: PrismaClient,
    private readonly jwt: JwtService,
    private readonly signups: SignupService
  ) {}

  private accessTtlSeconds(): number {
    const value = process.env.JWT_ACCESS_TTL ?? "15m";
    const match = /^(\d+)(s|m|h)$/.exec(value);
    if (!match) throw new ServiceUnavailableException("JWT_ACCESS_TTL must use seconds, minutes or hours.");
    const amount = Number(match[1]);
    return amount * ({ s: 1, m: 60, h: 3600 } as const)[match[2] as "s" | "m" | "h"];
  }

  private refreshTtlSeconds(): number {
    const days = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? "14");
    if (!Number.isInteger(days) || days < 1 || days > 90) throw new ServiceUnavailableException("REFRESH_TOKEN_TTL_DAYS must be between 1 and 90.");
    return days * 86_400;
  }

  private async publicUser(userId: string) {
    const user = await this.db.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, fullName: true, roles: { select: { role: true, institutionId: true, institution: { select: { id: true, name: true, slug: true } } } } }
    });
    if (!user || user.roles.length === 0) throw new UnauthorizedException("Account access is not configured.");
    return user;
  }

  async bootstrap(dto: BootstrapDto, suppliedSecret: string | undefined) {
    const expected = process.env.APMIS_BOOTSTRAP_SECRET;
    if (!expected || expected.length < 32) throw new ServiceUnavailableException("Initial account setup is disabled until a strong APMIS_BOOTSTRAP_SECRET is configured.");
    const supplied = Buffer.from(suppliedSecret ?? "");
    const expectedBuffer = Buffer.from(expected);
    if (supplied.length !== expectedBuffer.length || !timingSafeEqual(supplied, expectedBuffer)) throw new UnauthorizedException("Setup secret is incorrect.");

    const passwordHash = await hash(dto.password, 12);
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(82931122)`;
        if (await tx.user.count() > 0) throw new ConflictException("Initial setup has already been completed.");
        const pilotPlan = await tx.subscriptionPlan.findUnique({ where: { code: "pilot" }, select: { id: true } });
        const institution = await tx.institution.create({
          data: {
            name: dto.institutionName.trim(), slug: dto.institutionSlug.toLowerCase(),
            settings: { create: {} },
            ...(pilotPlan ? { subscriptions: { create: { planId: pilotPlan.id, status: "TRIAL" } } } : {})
          }
        });
        const user = await tx.user.create({
          data: {
            email: dto.email.trim().toLowerCase(), fullName: dto.fullName.trim(), passwordHash, status: AccountStatus.ACTIVE,
            roles: { create: [
              { role: Role.SAAS_SUPER_ADMIN },
              { role: Role.INSTITUTION_ADMIN, institutionId: institution.id }
            ] }
          },
          select: { id: true, email: true, fullName: true }
        });
        return { id: user.id, email: user.email, fullName: user.fullName, institution: { id: institution.id, name: institution.name, slug: institution.slug } };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("That institution slug or email is already in use.");
      throw error;
    }
  }

  async login(dto: LoginDto) {
    const user = await this.db.user.findUnique({ where: { email: dto.email.trim().toLowerCase() }, include: { roles: { select: { id: true } } } });
    if (!user) {
      const signupStatus = await this.signups.statusForLogin(dto.email, dto.password);
      if (signupStatus) throw new UnauthorizedException(signupStatus);
    }
    if (!user || user.status !== AccountStatus.ACTIVE || user.roles.length === 0 || !(await compare(dto.password, user.passwordHash))) throw new UnauthorizedException("Email or password is incorrect.");
    const tokens = await this.newSession(user.id);
    return { user: await this.publicUser(user.id), ...tokens };
  }

  async loginWithGoogle(dto: GoogleLoginDto) {
    const clientId = googleClientId();
    if (!clientId) throw new ServiceUnavailableException("Google sign-in is not enabled.");
    let identity: Awaited<ReturnType<typeof verifyGoogleAccessToken>>;
    try { identity = await verifyGoogleAccessToken(dto.accessToken, clientId); }
    catch { throw new ServiceUnavailableException("Could not reach Google. Try again or use your password."); }
    if (typeof identity === "string") throw new UnauthorizedException(identity);
    const user = await this.db.user.findUnique({ where: { email: identity.email }, include: { roles: { select: { id: true } } } });
    if (!user || user.status !== AccountStatus.ACTIVE || user.roles.length === 0) throw new UnauthorizedException("No active APMIS account uses this Google email. Ask your institution administrator for an invitation.");
    const tokens = await this.newSession(user.id);
    return { user: await this.publicUser(user.id), ...tokens };
  }

  googleConfig() { return { clientId: googleClientId() }; }

  async refresh(token: string | undefined) {
    if (!token) throw new UnauthorizedException("Refresh token is missing.");
    const currentHash = this.tokenHash(token);
    const session = await this.db.refreshSession.findUnique({ where: { tokenHash: currentHash }, include: { user: true } });
    if (!session || session.revokedAt || session.expiresAt <= new Date() || session.user.status !== AccountStatus.ACTIVE) throw new UnauthorizedException("Session expired. Sign in again.");

    const rawRefreshToken = randomBytes(48).toString("base64url");
    const nextSessionId = randomUUID();
    const nextExpiresAt = new Date(Date.now() + this.refreshTtlSeconds() * 1000);
    const changed = await this.db.$transaction(async (tx) => {
      const revoked = await tx.refreshSession.updateMany({ where: { id: session.id, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date(), replacedBy: nextSessionId } });
      if (revoked.count !== 1) return false;
      await tx.refreshSession.create({ data: { id: nextSessionId, userId: session.userId, tokenHash: this.tokenHash(rawRefreshToken), expiresAt: nextExpiresAt } });
      return true;
    });
    if (!changed) throw new UnauthorizedException("Session was already rotated. Sign in again.");
    const accessTtl = this.accessTtlSeconds();
    const accessToken = await this.jwt.signAsync({ sub: session.userId, typ: "access" }, { expiresIn: accessTtl });
    return { accessToken, refreshToken: rawRefreshToken, accessTtl, refreshTtl: this.refreshTtlSeconds(), user: await this.publicUser(session.userId) };
  }

  async logout(token: string | undefined) {
    if (token) await this.db.refreshSession.updateMany({ where: { tokenHash: this.tokenHash(token), revokedAt: null }, data: { revokedAt: new Date() } });
  }

  async me(userId: string) { return this.publicUser(userId); }

  async institutionSummary(userId: string) {
    const role = await this.db.userRole.findFirst({
      where: { userId, role: { in: [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR] }, institutionId: { not: null } },
      include: { institution: true }
    });
    if (!role?.institution) throw new UnauthorizedException("No institution workspace is assigned to this account.");
    const peopleCount = await this.db.userRole.count({ where: { institutionId: role.institutionId } });
    return { institution: { id: role.institution.id, name: role.institution.name, slug: role.institution.slug, country: role.institution.country, currency: role.institution.currency, status: role.institution.status }, roleAssignmentCount: peopleCount };
  }

  async platformSummary() {
    const [institutions, activeInstitutions, pendingInstitutions, suspendedInstitutions, users, plans] = await Promise.all([
      this.db.institution.count(),
      this.db.institution.count({ where: { status: "ACTIVE" } }),
      this.db.institution.count({ where: { status: "PENDING" } }),
      this.db.institution.count({ where: { status: "SUSPENDED" } }),
      this.db.user.count(),
      this.db.subscriptionPlan.count({ where: { active: true } })
    ]);
    return { institutions, activeInstitutions, pendingInstitutions, suspendedInstitutions, users, activePlans: plans };
  }

  cookieValues(tokens: { accessToken: string; refreshToken: string; accessTtl: number; refreshTtl: number }) {
    return [
      { name: ACCESS_COOKIE, value: tokens.accessToken, maxAge: tokens.accessTtl * 1000, path: "/api/v1" },
      { name: REFRESH_COOKIE, value: tokens.refreshToken, maxAge: tokens.refreshTtl * 1000, path: REFRESH_PATH }
    ];
  }

  clearCookies() { return [{ name: ACCESS_COOKIE, path: "/api/v1" }, { name: REFRESH_COOKIE, path: REFRESH_PATH }]; }

  private async newSession(userId: string) {
    const accessTtl = this.accessTtlSeconds();
    const refreshTtl = this.refreshTtlSeconds();
    const accessToken = await this.jwt.signAsync({ sub: userId, typ: "access" }, { expiresIn: accessTtl });
    const refreshToken = randomBytes(48).toString("base64url");
    await this.db.refreshSession.create({ data: { userId, tokenHash: this.tokenHash(refreshToken), expiresAt: new Date(Date.now() + refreshTtl * 1000) } });
    return { accessToken, refreshToken, accessTtl, refreshTtl };
  }

  private tokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }
}
