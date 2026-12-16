import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, ConflictException, ForbiddenException, NotFoundException, BadRequestException } from "@nestjs/common";
import { InstitutionStatus, Prisma, Qualification, Role, SubscriptionStatus, type PrismaClient } from "@prisma/client";
import { hash } from "bcryptjs";
import { planDepartmentImport } from "./department-import";
import { planInstitutionImport } from "./institution-import";
import type { AssignSubscriptionDto, BulkDepartmentsDto, BulkInstitutionsDto, CreateAcademicSessionDto, CreateDepartmentDto, CreateFacultyDto, CreateInstitutionDto, CreatePlanDto, CreateProgrammeDto, InviteInstitutionMemberDto, LinkInstitutionAdminDto, UpdateInstitutionSettingsDto, UpdateInstitutionStatusDto, UpdatePlanDto } from "./institution-management.dto";

@Injectable()
export class InstitutionManagementService {
  constructor(@Inject("PRISMA") private readonly db: PrismaClient) {}

  async listInstitutions() {
    return this.db.institution.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        _count: { select: { users: true, faculties: true, departments: true, programmes: true } },
        subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } }
      }
    });
  }

  listPlans() { return this.db.subscriptionPlan.findMany({ orderBy: [{ active: "desc" }, { monthlyPriceMinor: "asc" }] }); }

  async createPlan(dto: CreatePlanDto) {
    try {
      return await this.db.subscriptionPlan.create({ data: { ...dto, code: dto.code.toLowerCase(), currency: dto.currency.toUpperCase(), description: dto.description ?? "" } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("That subscription plan code is already in use.");
      throw error;
    }
  }

  async updatePlan(planId: string, dto: UpdatePlanDto) {
    if (Object.keys(dto).length === 0) throw new BadRequestException("Provide at least one plan field to update.");
    try { return await this.db.subscriptionPlan.update({ where: { id: planId }, data: dto }); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") throw new NotFoundException("Subscription plan not found.");
      throw error;
    }
  }

  async createInstitution(dto: CreateInstitutionDto) {
    const plan = dto.planId
      ? await this.db.subscriptionPlan.findFirst({ where: { id: dto.planId, active: true } })
      : await this.db.subscriptionPlan.findFirst({ where: { code: "pilot", active: true } });
    if (!plan) throw new BadRequestException("Select an active subscription plan first.");
    try {
      return await this.db.$transaction(async (tx) => {
        const institution = await tx.institution.create({
          data: {
            name: dto.name.trim(), slug: dto.slug.toLowerCase(), country: dto.country.toUpperCase(), currency: dto.currency.toUpperCase(), status: InstitutionStatus.PENDING,
            settings: { create: {} }, subscriptions: { create: { planId: plan.id, status: SubscriptionStatus.TRIAL } }
          },
          include: { settings: true, subscriptions: { include: { plan: true } } }
        });
        return institution;
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("That institution slug is already in use.");
      throw error;
    }
  }

  /**
   * Bulk registration from a spreadsheet (super admin). All rows must be valid; institutions that already
   * exist with the same name and short name are skipped. Administrators get the same one-time invitation
   * links as single registration (or the role straight away when they already have an active account).
   */
  async importInstitutions(invitedByUserId: string, dto: BulkInstitutionsDto) {
    const emails = [...new Set(dto.rows.flatMap((row) => row.adminEmail?.trim() ? [row.adminEmail.trim().toLowerCase()] : []))];
    const [plans, institutions, users] = await Promise.all([
      this.db.subscriptionPlan.findMany({ select: { id: true, code: true, name: true, active: true } }),
      this.db.institution.findMany({ select: { name: true, slug: true } }),
      emails.length ? this.db.user.findMany({ where: { email: { in: emails } }, select: { id: true, email: true, status: true } }) : Promise.resolve([])
    ]);
    const plan = planInstitutionImport(dto.rows, plans, institutions, new Map(users.map((user) => [user.email, user.status])));
    const summary = {
      toCreate: plan.create.length, alreadyExist: plan.existing.length, errors: plan.errors,
      preview: plan.create.slice(0, 50).map(({ row, name, slug, planName, status, adminEmail }) => ({ row, name, slug, plan: planName, status, adminEmail }))
    };
    if (dto.dryRun || plan.errors.length || !plan.create.length) return { ...summary, created: [] as Array<Record<string, unknown>> };

    const userByEmail = new Map(users.map((user) => [user.email, user.id]));
    const origin = process.env.WEB_APP_ORIGIN ?? "http://localhost:3000";
    try {
      const created = await this.db.$transaction(async (tx) => {
        const results: Array<{ row: number; name: string; slug: string; status: string; adminEmail: string | null; invitationUrl: string | null; adminAssigned: boolean; invitationExpiresAt: Date | null }> = [];
        for (const item of plan.create) {
          const institution = await tx.institution.create({
            data: { name: item.name, slug: item.slug, country: item.country, currency: item.currency, status: item.status, settings: { create: {} }, subscriptions: { create: { planId: item.planId, status: SubscriptionStatus.TRIAL } } },
            select: { id: true }
          });
          let invitationUrl: string | null = null; let expiresAt: Date | null = null; let adminAssigned = false;
          if (item.adminEmail) {
            const existingUserId = userByEmail.get(item.adminEmail);
            if (existingUserId) {
              await tx.userRole.create({ data: { userId: existingUserId, institutionId: institution.id, role: Role.INSTITUTION_ADMIN } });
              adminAssigned = true;
            } else {
              const token = randomBytes(32).toString("base64url");
              expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
              await tx.institutionInvitation.create({ data: { institutionId: institution.id, invitedByUserId, email: item.adminEmail, role: Role.INSTITUTION_ADMIN, tokenHash: this.tokenHash(token), expiresAt } });
              invitationUrl = `${origin}/accept-invitation?token=${encodeURIComponent(token)}`;
            }
          }
          results.push({ row: item.row, name: item.name, slug: item.slug, status: item.status, adminEmail: item.adminEmail, invitationUrl, adminAssigned, invitationExpiresAt: expiresAt });
        }
        return results;
      }, { timeout: 60_000, maxWait: 10_000 });
      return { ...summary, created };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("Another change registered an institution with the same short name while importing. Upload the sheet again.");
      throw error;
    }
  }

  async updateInstitutionStatus(institutionId: string, dto: UpdateInstitutionStatusDto) {
    try { return await this.db.institution.update({ where: { id: institutionId }, data: { status: dto.status } }); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") throw new NotFoundException("Institution not found.");
      throw error;
    }
  }

  async assignSubscription(institutionId: string, dto: AssignSubscriptionDto) {
    const plan = await this.db.subscriptionPlan.findFirst({ where: { id: dto.planId, active: true } });
    if (!plan) throw new NotFoundException("Active subscription plan not found.");
    const startsAt = dto.startsAt ? new Date(dto.startsAt) : new Date();
    const endsAt = dto.endsAt ? new Date(dto.endsAt) : null;
    if (Number.isNaN(startsAt.getTime()) || startsAt > new Date() || (dto.endsAt && (!endsAt || Number.isNaN(endsAt.getTime()))) || (endsAt && endsAt <= startsAt)) throw new BadRequestException("Subscription dates are invalid. A plan change cannot be scheduled in the future.");
    try {
      return await this.db.$transaction(async (tx) => {
        const institution = await tx.institution.findUnique({ where: { id: institutionId }, select: { id: true } });
        if (!institution) throw new NotFoundException("Institution not found.");
        await tx.institutionSubscription.updateMany({ where: { institutionId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL] } }, data: { status: SubscriptionStatus.CANCELLED, endsAt: new Date() } });
        return tx.institutionSubscription.create({ data: { institutionId, planId: plan.id, startsAt, endsAt, status: SubscriptionStatus.ACTIVE }, include: { plan: true } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2025") throw new NotFoundException("Institution not found.");
      throw error;
    }
  }

  async inviteOrAssignInstitutionAdmin(institutionId: string, invitedByUserId: string, dto: LinkInstitutionAdminDto) {
    return this.inviteOrAssignRole(institutionId, invitedByUserId, dto.email, Role.INSTITUTION_ADMIN);
  }

  async inviteInstitutionMember(institutionId: string, invitedByUserId: string, dto: InviteInstitutionMemberDto) {
    const inviteableRoles: Role[] = [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR, Role.PRINCIPAL_SUPERVISOR, Role.CO_SUPERVISOR, Role.STUDENT, Role.INTERNAL_ASSESSOR, Role.EXTERNAL_EXAMINER];
    if (!inviteableRoles.includes(dto.role)) throw new BadRequestException("That role cannot be assigned through an institution invitation.");
    return this.inviteOrAssignRole(institutionId, invitedByUserId, dto.email, dto.role);
  }

  private async inviteOrAssignRole(institutionId: string, invitedByUserId: string, email: string, role: Role) {
    const [institution, user] = await Promise.all([
      this.db.institution.findUnique({ where: { id: institutionId }, select: { id: true, name: true, status: true } }),
      this.db.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id: true, email: true, fullName: true, status: true } })
    ]);
    if (!institution) throw new NotFoundException("Institution not found.");
    if (institution.status !== InstitutionStatus.ACTIVE) throw new BadRequestException("Activate the institution before inviting its members.");
    if (!user) {
      const token = randomBytes(32).toString("base64url");
      const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
      await this.db.$transaction(async (tx) => {
        await this.lockInstitution(tx, institutionId);
        await tx.institutionInvitation.updateMany({ where: { institutionId, email: email.trim().toLowerCase(), acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, data: { revokedAt: new Date() } });
        await this.assertCapacity(tx, institutionId, 1);
        await tx.institutionInvitation.create({ data: { institutionId, invitedByUserId, email: email.trim().toLowerCase(), role, tokenHash: this.tokenHash(token), expiresAt } });
      });
      const origin = process.env.WEB_APP_ORIGIN ?? "http://localhost:3000";
      return { invitationUrl: `${origin}/accept-invitation?token=${encodeURIComponent(token)}`, expiresAt, email: email.trim().toLowerCase(), role };
    }
    if (user.status !== "ACTIVE") throw new BadRequestException("That account is not active and cannot be assigned an institution role.");
    return this.db.$transaction(async (tx) => {
      await this.lockInstitution(tx, institutionId);
      const existing = await tx.userRole.findFirst({ where: { userId: user.id, institutionId, role } });
      if (existing) return { user, institution, alreadyAssigned: true };
      const existingMembership = await tx.userRole.findFirst({ where: { userId: user.id, institutionId }, select: { id: true } });
      if (!existingMembership) await this.assertCapacity(tx, institutionId, 1);
      try { await tx.userRole.create({ data: { userId: user.id, institutionId, role } }); }
      catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("That administrator role was assigned by another request.");
        throw error;
      }
      return { user, institution, alreadyAssigned: false };
    });
  }

  async acceptInstitutionInvitation(dto: { token: string; fullName: string; password: string }) {
    const tokenHash = this.tokenHash(dto.token);
    const invitation = await this.db.institutionInvitation.findUnique({ where: { tokenHash }, include: { institution: { select: { status: true } } } });
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) throw new BadRequestException("This invitation is invalid, expired or already used.");
    if (invitation.institution.status !== InstitutionStatus.ACTIVE) throw new BadRequestException("This institution workspace is not active.");
    const passwordHash = await hash(dto.password, 12);
    try {
      return await this.db.$transaction(async (tx) => {
        await this.lockInstitution(tx, invitation.institutionId);
        const claimed = await tx.institutionInvitation.updateMany({ where: { id: invitation.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, data: { acceptedAt: new Date() } });
        if (claimed.count !== 1) throw new ConflictException("This invitation was already used.");
        const institution = await tx.institution.findUnique({ where: { id: invitation.institutionId }, select: { id: true, status: true } });
        if (!institution || institution.status !== InstitutionStatus.ACTIVE) throw new BadRequestException("This institution workspace is not active.");
        const existingUser = await tx.user.findUnique({ where: { email: invitation.email }, select: { id: true, status: true } });
        if (existingUser && existingUser.status !== "ACTIVE") throw new BadRequestException("The account for this email is not active.");
        const user = existingUser
          ? existingUser
          : await tx.user.create({ data: { email: invitation.email, fullName: dto.fullName.trim(), passwordHash, status: "ACTIVE" }, select: { id: true, status: true } });
        const existingRole = await tx.userRole.findFirst({ where: { userId: user.id, institutionId: invitation.institutionId, role: invitation.role } });
        if (!existingRole) {
          const existingMembership = await tx.userRole.findFirst({ where: { userId: user.id, institutionId: invitation.institutionId }, select: { id: true } });
          if (!existingMembership) await this.assertCapacity(tx, invitation.institutionId, 1);
          await tx.userRole.create({ data: { userId: user.id, institutionId: invitation.institutionId, role: invitation.role } });
        }
        return { success: true, email: invitation.email, role: invitation.role };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("An account with this email was created while accepting the invitation. Sign in and ask the institution administrator to assign your role.");
      throw error;
    }
  }

  async previewInstitutionInvitation(token: string) {
    const invitation = await this.db.institutionInvitation.findUnique({ where: { tokenHash: this.tokenHash(token) }, include: { institution: { select: { name: true, status: true } } } });
    if (!invitation || invitation.acceptedAt || invitation.revokedAt || invitation.expiresAt <= new Date()) throw new BadRequestException("This invitation is invalid, expired or already used.");
    if (invitation.institution.status !== InstitutionStatus.ACTIVE) throw new BadRequestException("This institution workspace is not active.");
    return { email: invitation.email, institutionName: invitation.institution.name, expiresAt: invitation.expiresAt, role: invitation.role };
  }

  async getInstitution(institutionId: string) {
    const institution = await this.db.institution.findUnique({ where: { id: institutionId }, include: { settings: true, subscriptions: { orderBy: { createdAt: "desc" }, take: 1, include: { plan: true } } } });
    if (!institution) throw new NotFoundException("Institution not found.");
    return institution;
  }

  async getStructure(institutionId: string) {
    await this.requireActiveInstitution(institutionId);
    const [faculties, academicSessions, settings] = await Promise.all([
      this.db.faculty.findMany({ where: { institutionId }, orderBy: { name: "asc" }, include: { departments: { orderBy: { name: "asc" }, include: { programmes: { orderBy: { name: "asc" } } } } } }),
      this.db.academicSession.findMany({ where: { institutionId }, orderBy: { startsOn: "desc" } }),
      this.db.institutionSettings.findUnique({ where: { institutionId } })
    ]);
    return { faculties, academicSessions, settings };
  }

  async createFaculty(institutionId: string, dto: CreateFacultyDto) {
    await this.requireActiveInstitution(institutionId);
    return this.createUnique(() => this.db.faculty.create({ data: { institutionId, name: dto.name.trim(), code: dto.code.toUpperCase() } }));
  }

  async createDepartment(institutionId: string, dto: CreateDepartmentDto) {
    await this.requireActiveInstitution(institutionId);
    try {
      return await this.db.department.create({ data: { institutionId, facultyId: dto.facultyId, name: dto.name.trim(), code: dto.code.toUpperCase() } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") throw new BadRequestException("The selected faculty does not belong to this institution.");
      return this.mapUnique(error);
    }
  }

  /** Bulk upload from a spreadsheet. All rows must be valid; rows that already exist unchanged are skipped. */
  async importDepartments(institutionId: string, dto: BulkDepartmentsDto) {
    await this.requireActiveInstitution(institutionId);
    const run = async (tx: Prisma.TransactionClient) => {
      const [faculties, departments] = await Promise.all([
        tx.faculty.findMany({ where: { institutionId }, select: { id: true, name: true, code: true } }),
        tx.department.findMany({ where: { institutionId }, select: { name: true, code: true, facultyId: true } })
      ]);
      const plan = planDepartmentImport(dto.rows, faculties, departments);
      const summary = {
        toCreate: plan.create.length, alreadyExist: plan.existing.length, errors: plan.errors,
        newFaculties: plan.createFaculties.map(({ name, code }) => ({ name, code })),
        preview: plan.create.slice(0, 50).map(({ row, name, code, facultyName, newFacultyCode }) => ({ row, name, code, faculty: facultyName, newFaculty: Boolean(newFacultyCode) }))
      };
      if (dto.dryRun || plan.errors.length || !plan.create.length) return { ...summary, created: 0, createdFaculties: 0 };
      const facultyIds = new Map<string, string>();
      for (const faculty of plan.createFaculties) {
        const created = await tx.faculty.create({ data: { institutionId, name: faculty.name, code: faculty.code }, select: { id: true } });
        facultyIds.set(faculty.code, created.id);
      }
      await tx.department.createMany({ data: plan.create.map((item) => ({ institutionId, facultyId: item.facultyId ?? facultyIds.get(item.newFacultyCode!)!, name: item.name, code: item.code })) });
      return { ...summary, created: plan.create.length, createdFaculties: plan.createFaculties.length };
    };
    try {
      if (dto.dryRun) return await run(this.db);
      return await this.db.$transaction(async (tx) => { await this.lockInstitution(tx, institutionId); return run(tx); }, { timeout: 60_000, maxWait: 10_000 });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("Another change added a faculty or department with the same name or code while importing. Upload the sheet again.");
      throw error;
    }
  }

  async createProgramme(institutionId: string, dto: CreateProgrammeDto) {
    await this.requireActiveInstitution(institutionId);
    try {
      return await this.db.programme.create({ data: { institutionId, departmentId: dto.departmentId, name: dto.name.trim(), code: dto.code.toUpperCase(), qualification: dto.qualification ?? Qualification.UNDERGRADUATE } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2003") throw new BadRequestException("The selected department does not belong to this institution.");
      return this.mapUnique(error);
    }
  }

  async createAcademicSession(institutionId: string, dto: CreateAcademicSessionDto) {
    await this.requireActiveInstitution(institutionId);
    const startsOn = new Date(dto.startsOn);
    const endsOn = new Date(dto.endsOn);
    if (Number.isNaN(startsOn.getTime()) || Number.isNaN(endsOn.getTime()) || startsOn >= endsOn) throw new BadRequestException("Session dates must be valid and the end date must follow the start date.");
    try {
      return await this.db.$transaction(async (tx) => {
        if (dto.isCurrent) await tx.academicSession.updateMany({ where: { institutionId, isCurrent: true }, data: { isCurrent: false } });
        return tx.academicSession.create({ data: { institutionId, name: dto.name.trim(), startsOn, endsOn, isCurrent: dto.isCurrent ?? false } });
      }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    } catch (error) { return this.mapUnique(error); }
  }

  async updateSettings(institutionId: string, dto: UpdateInstitutionSettingsDto) {
    if (Object.keys(dto).length === 0) throw new BadRequestException("Provide at least one institution setting to update.");
    await this.requireActiveInstitution(institutionId);
    return this.db.institutionSettings.upsert({ where: { institutionId }, create: { institutionId, ...dto }, update: dto });
  }

  private async requireActiveInstitution(institutionId: string) {
    const institution = await this.db.institution.findUnique({ where: { id: institutionId }, select: { status: true } });
    if (!institution) throw new NotFoundException("Institution not found.");
    if (institution.status !== InstitutionStatus.ACTIVE) throw new ForbiddenException("This institution workspace is not active.");
  }

  private async createUnique<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); } catch (error) { return this.mapUnique(error); }
  }

  private mapUnique<T>(error: unknown): T {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("A record with that name or code already exists in this institution.");
    throw error;
  }

  private tokenHash(token: string) { return createHash("sha256").update(token).digest("hex"); }

  async lockInstitution(tx: Prisma.TransactionClient, institutionId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${institutionId}, 0))`;
  }

  async assertCapacity(tx: Prisma.TransactionClient, institutionId: string, reservationsToAdd: number) {
    const now = new Date();
    const subscription = await tx.institutionSubscription.findFirst({
      where: { institutionId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL] }, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      orderBy: { startsAt: "desc" },
      include: { plan: { select: { maxUsers: true } } }
    });
    if (!subscription) throw new ForbiddenException("This institution has no active subscription.");
    const [memberships, invitations] = await Promise.all([
      tx.userRole.groupBy({ by: ["userId"], where: { institutionId } }),
      tx.institutionInvitation.count({ where: { institutionId, acceptedAt: null, revokedAt: null, expiresAt: { gt: now } } })
    ]);
    if (memberships.length + invitations + reservationsToAdd > subscription.plan.maxUsers) throw new ConflictException("The institution has reached its user limit. Change its subscription plan before adding another administrator.");
  }
}
