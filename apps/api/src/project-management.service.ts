import { randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { AccountStatus, InstitutionStatus, Prisma, ProjectStatus, Role, SubscriptionStatus, type PrismaClient } from "@prisma/client";
import { ComplianceService } from "./compliance.service";
import type { AssignProjectSupervisorDto, CreateProjectDto, CreateStudentProfileDto, CreateSupervisorProfileDto, UpdateProjectDto, UpdateProjectStatusDto } from "./institution-management.dto";

const projectInclude = {
  student: {
    include: {
      user: { select: { id: true, email: true, fullName: true } },
      programme: { include: { department: { include: { faculty: true } } } },
      academicSession: true
    }
  },
  supervisors: {
    where: { isActive: true },
    orderBy: [{ isPrincipal: "desc" as const }, { assignedAt: "asc" as const }],
    include: { supervisorProfile: { include: { user: { select: { id: true, email: true, fullName: true } } } } }
  },
  createdBy: { select: { id: true, email: true, fullName: true } }
};

const managementRoles: Role[] = [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR];
const projectAdminRoles: Role[] = [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR];

@Injectable()
export class ProjectManagementService {
  constructor(@Inject("PRISMA") private readonly db: PrismaClient, private readonly compliance: ComplianceService) {}

  async listMembers(institutionId: string) {
    await this.requireActiveInstitution(institutionId);
    const [roles, invitations] = await Promise.all([
      this.db.userRole.findMany({ where: { institutionId }, orderBy: [{ user: { fullName: "asc" } }, { role: "asc" }], select: { role: true, user: { select: { id: true, email: true, fullName: true, status: true } } } }),
      this.db.institutionInvitation.findMany({ where: { institutionId, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, select: { id: true, email: true, role: true, expiresAt: true } })
    ]);
    const members = new Map<string, { id: string; email: string; fullName: string; status: AccountStatus; roles: Role[] }>();
    for (const { role, user } of roles) {
      const member = members.get(user.id) ?? { ...user, roles: [] };
      member.roles.push(role);
      members.set(user.id, member);
    }
    return { members: [...members.values()], pendingInvitations: invitations };
  }

  async listStudents(institutionId: string, userId: string) {
    await this.requireActiveInstitution(institutionId);
    const roles = await this.roles(institutionId, userId);
    return this.db.studentProfile.findMany({
      where: { institutionId, ...(roles.some((role) => managementRoles.includes(role)) ? {} : { userId }) },
      orderBy: [{ programme: { name: "asc" } }, { matriculationNumber: "asc" }],
      include: { user: { select: { id: true, email: true, fullName: true } }, programme: { include: { department: { include: { faculty: true } } } }, academicSession: true }
    });
  }

  async getStudentSelf(institutionId: string, userId: string) {
    await this.requireActiveInstitution(institutionId);
    const student = await this.db.studentProfile.findFirst({ where: { institutionId, userId }, include: { user: { select: { id: true, email: true, fullName: true } }, programme: { include: { department: { include: { faculty: true } } } }, academicSession: true } });
    if (!student) throw new NotFoundException("Your student profile has not been set up yet. Contact your institution administrator.");
    return student;
  }

  async createStudent(institutionId: string, dto: CreateStudentProfileDto) {
    await this.requireActiveInstitution(institutionId);
    const [user, programme, session] = await Promise.all([
      this.db.user.findUnique({ where: { email: dto.email.trim().toLowerCase() }, select: { id: true, status: true } }),
      this.db.programme.findFirst({ where: { id: dto.programmeId, institutionId }, select: { id: true } }),
      this.db.academicSession.findFirst({ where: { id: dto.academicSessionId, institutionId }, select: { id: true } })
    ]);
    if (!user) throw new NotFoundException("No APMIS account exists for this email. Invite the student and have them accept before creating their profile.");
    if (user.status !== AccountStatus.ACTIVE) throw new BadRequestException("The student account is not active.");
    if (!programme || !session) throw new BadRequestException("Choose a programme and academic session from this institution.");
    const membership = await this.db.userRole.findFirst({ where: { userId: user.id, institutionId, role: Role.STUDENT } });
    if (!membership) throw new BadRequestException("Invite the account as a student before creating a student profile.");
    try {
      return await this.db.studentProfile.create({
        data: { institutionId, userId: user.id, programmeId: programme.id, academicSessionId: session.id, matriculationNumber: dto.matriculationNumber.trim(), phoneNumber: dto.phoneNumber?.trim() || null },
        include: { user: { select: { id: true, email: true, fullName: true } }, programme: { include: { department: { include: { faculty: true } } } }, academicSession: true }
      });
    } catch (error) { this.throwUnique(error, "This student already has a profile here, or the matriculation number is already in use."); }
  }

  async listSupervisors(institutionId: string, userId: string) {
    await this.requireActiveInstitution(institutionId);
    const roles = await this.roles(institutionId, userId);
    return this.db.supervisorProfile.findMany({
      where: { institutionId, ...(roles.some((role) => managementRoles.includes(role)) ? {} : { userId }) },
      orderBy: [{ user: { fullName: "asc" } }],
      include: { user: { select: { id: true, email: true, fullName: true } }, _count: { select: { projectAssignments: true } } }
    });
  }

  async createSupervisor(institutionId: string, dto: CreateSupervisorProfileDto) {
    await this.requireActiveInstitution(institutionId);
    const user = await this.db.user.findUnique({ where: { email: dto.email.trim().toLowerCase() }, select: { id: true, status: true } });
    if (!user) throw new NotFoundException("No APMIS account exists for this email. Invite the supervisor and have them accept before creating their profile.");
    if (user.status !== AccountStatus.ACTIVE) throw new BadRequestException("The supervisor account is not active.");
    const role = await this.db.userRole.findFirst({ where: { userId: user.id, institutionId, role: { in: [Role.PRINCIPAL_SUPERVISOR, Role.CO_SUPERVISOR] } } });
    if (!role) throw new BadRequestException("Invite the account as a Principal Supervisor or Co-Supervisor before creating a profile.");
    try {
      return await this.db.supervisorProfile.create({ data: { institutionId, userId: user.id, employeeNumber: dto.employeeNumber?.trim() || null, jobTitle: dto.jobTitle?.trim() || null }, include: { user: { select: { id: true, email: true, fullName: true } } } });
    } catch (error) { this.throwUnique(error, "This supervisor already has a profile here, or that employee number is already in use."); }
  }

  async listProjects(institutionId: string, userId: string) {
    await this.requireActiveInstitution(institutionId);
    const roles = await this.roles(institutionId, userId);
    const where: Prisma.ProjectWhereInput = { institutionId };
    if (!roles.some((role) => managementRoles.includes(role))) {
      const [students, supervisors] = await Promise.all([
        this.db.studentProfile.findMany({ where: { institutionId, userId }, select: { id: true } }),
        this.db.supervisorProfile.findMany({ where: { institutionId, userId }, select: { id: true } })
      ]);
      const profileIds = students.map(({ id }) => id);
      const supervisorIds = supervisors.map(({ id }) => id);
      const conditions: Prisma.ProjectWhereInput[] = [];
      if (profileIds.length) conditions.push({ studentProfileId: { in: profileIds } });
      if (supervisorIds.length) conditions.push({ supervisors: { some: { supervisorProfileId: { in: supervisorIds }, isActive: true } } });
      conditions.push({ assessors: { some: { userId, isActive: true } } });
      where.OR = conditions;
    }
    return this.db.project.findMany({ where, orderBy: { updatedAt: "desc" }, include: projectInclude });
  }

  async getProject(institutionId: string, projectId: string, userId: string) {
    await this.requireActiveInstitution(institutionId);
    const project = await this.db.project.findFirst({ where: { id: projectId, institutionId }, include: projectInclude });
    if (!project) throw new NotFoundException("Project not found.");
    await this.assertCanReadProject(project, institutionId, userId);
    return project;
  }

  async createProject(institutionId: string, userId: string, dto: CreateProjectDto) {
    await this.requireActiveInstitution(institutionId);
    const roles = await this.roles(institutionId, userId);
    const student = await this.db.studentProfile.findFirst({ where: { id: dto.studentProfileId, institutionId }, include: { programme: { select: { qualification: true } }, user: { select: { id: true } } } });
    if (!student) throw new BadRequestException("Select a student profile from this institution.");
    if (roles.includes(Role.STUDENT) && !roles.some((role) => projectAdminRoles.includes(role)) && student.user.id !== userId) throw new ForbiddenException("Students may register projects only for their own profile.");
    const reference = `AP-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`;
    try {
      return await this.db.$transaction(async (tx) => {
        await this.lockInstitution(tx, institutionId);
        await this.assertProjectCapacity(tx, institutionId);
        return tx.project.create({
          data: {
            institutionId, studentProfileId: student.id, createdByUserId: userId, reference, title: dto.title.trim(),
            researchAim: dto.researchAim.trim(), problemStatement: dto.problemStatement.trim(), generalObjective: dto.generalObjective.trim(),
            specificObjectives: dto.specificObjectives.map((item) => item.trim()).filter(Boolean), researchQuestions: (dto.researchQuestions ?? []).map((item) => item.trim()).filter(Boolean),
            abstract: dto.abstract?.trim() || null, researchScope: dto.researchScope?.trim() || null, methodology: dto.methodology?.trim() || null, status: ProjectStatus.DRAFT
          }, include: projectInclude
        });
      });
    } catch (error) { this.throwUnique(error, "This project could not be registered. Check the student record and project reference."); }
  }

  async updateProject(institutionId: string, projectId: string, userId: string, dto: UpdateProjectDto) {
    if (!Object.keys(dto).length) throw new BadRequestException("Provide at least one project field to update.");
    const project = await this.db.project.findFirst({ where: { id: projectId, institutionId }, include: { student: { select: { userId: true } } } });
    if (!project) throw new NotFoundException("Project not found.");
    const roles = await this.roles(institutionId, userId);
    const isStudentOwner = project.student.userId === userId && roles.includes(Role.STUDENT);
    const isManager = roles.some((role) => projectAdminRoles.includes(role));
    if ((!isStudentOwner && !isManager) || (isStudentOwner && project.status !== ProjectStatus.DRAFT)) throw new ForbiddenException("You cannot edit this project in its current state.");
    const updated = await this.db.project.updateMany({ where: { id: projectId, institutionId, status: project.status }, data: dto });
    if (!updated.count) throw new ConflictException("The project changed while you were editing it. Reload and try again.");
    return this.getProject(institutionId, projectId, userId);
  }

  async assignSupervisor(institutionId: string, projectId: string, userId: string, dto: AssignProjectSupervisorDto) {
    const roles = await this.roles(institutionId, userId);
    if (!roles.some((role) => projectAdminRoles.includes(role))) throw new ForbiddenException("Only authorised academic personnel can assign project supervisors.");
    try {
      await this.db.$transaction(async (tx) => {
        await this.lockProject(tx, projectId);
        const project = await tx.project.findFirst({ where: { id: projectId, institutionId }, select: { id: true } });
        if (!project) throw new NotFoundException("Project not found.");
        const supervisor = await tx.supervisorProfile.findFirst({ where: { id: dto.supervisorProfileId, institutionId }, include: { user: { select: { roles: { where: { institutionId, role: dto.isPrincipal ? Role.PRINCIPAL_SUPERVISOR : Role.CO_SUPERVISOR }, select: { id: true } } } } } });
        if (!supervisor) throw new BadRequestException("Select a supervisor profile from this institution.");
        if (!supervisor.user.roles.length) throw new BadRequestException(dto.isPrincipal ? "The assigned account needs the Principal Supervisor role." : "The assigned account needs the Co-Supervisor role.");
        if (dto.isPrincipal) await tx.projectSupervisor.updateMany({ where: { projectId, institutionId, isPrincipal: true, isActive: true }, data: { isActive: false, endedAt: new Date() } });
        const assignment = await tx.projectSupervisor.findUnique({ where: { projectId_supervisorProfileId: { projectId, supervisorProfileId: dto.supervisorProfileId } } });
        if (assignment) {
          if (!dto.isPrincipal && assignment.isPrincipal && assignment.isActive) throw new ConflictException("Assign another Principal Supervisor before changing this assignment.");
          await tx.projectSupervisor.update({ where: { id: assignment.id }, data: { isPrincipal: dto.isPrincipal, isActive: true, assignedAt: new Date(), endedAt: null } });
        } else {
          await tx.projectSupervisor.create({ data: { institutionId, projectId, supervisorProfileId: dto.supervisorProfileId, isPrincipal: dto.isPrincipal } });
        }
      });
    } catch (error) { this.throwUnique(error, "A project can have only one active Principal Supervisor."); }
    return this.getProject(institutionId, projectId, userId);
  }

  async updateProjectStatus(institutionId: string, projectId: string, userId: string, dto: UpdateProjectStatusDto) {
    const roles = await this.roles(institutionId, userId);
    if (!roles.some((role) => projectAdminRoles.includes(role))) throw new ForbiddenException("Only authorised academic personnel can register a project.");
    return this.db.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const project = await tx.project.findFirst({ where: { id: projectId, institutionId }, select: { id: true, status: true } });
      if (!project) throw new NotFoundException("Project not found.");
      if (!([ProjectStatus.DRAFT, ProjectStatus.REGISTERED, ProjectStatus.ON_HOLD] as ProjectStatus[]).includes(project.status)) throw new BadRequestException("This project is in the assessment workflow. Use the assessment stage controls instead.");
      const allowed = (project.status === ProjectStatus.DRAFT && ([ProjectStatus.REGISTERED, ProjectStatus.ON_HOLD] as ProjectStatus[]).includes(dto.status)) || (project.status === ProjectStatus.REGISTERED && dto.status === ProjectStatus.ON_HOLD) || (project.status === ProjectStatus.ON_HOLD && dto.status === ProjectStatus.REGISTERED);
      if (!allowed) throw new BadRequestException(`Cannot change project status from ${project.status} to ${dto.status}.`);
      if (dto.status === ProjectStatus.REGISTERED) {
        const principalCount = await tx.projectSupervisor.count({ where: { projectId, institutionId, isPrincipal: true, isActive: true } });
        if (principalCount !== 1) throw new BadRequestException("Assign exactly one active Principal Supervisor before registering the project.");
        const { student } = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { student: { select: { programme: { select: { qualification: true } } } } } });
        const missing = await this.compliance.missingRequiredGuidelines(tx, institutionId, projectId, student.programme.qualification);
        if (missing.length) throw new BadRequestException(`The student must acknowledge all required guidelines before registration. Outstanding: ${missing.join("; ")}.`);
        await this.compliance.recordCheck(tx, institutionId, projectId, userId, { enforce: true, overrideReason: dto.overrideReason });
      }
      await tx.project.update({ where: { id: projectId }, data: { status: dto.status } });
      return tx.project.findUniqueOrThrow({ where: { id: projectId }, include: projectInclude });
    }, { timeout: 20_000 });
  }

  private async assertCanReadProject(project: { id: string; institutionId: string; student: { userId: string }; supervisors: Array<{ supervisorProfile: { userId: string } }> }, institutionId: string, userId: string) {
    const roles = await this.roles(institutionId, userId);
    if (roles.some((role) => managementRoles.includes(role))) return;
    if (project.student.userId === userId || project.supervisors.some(({ supervisorProfile }) => supervisorProfile.userId === userId)) return;
    const assessor = await this.db.projectAssessor.findFirst({ where: { institutionId, projectId: project.id, userId, isActive: true }, select: { id: true } });
    if (assessor) return;
    throw new ForbiddenException("You do not have access to this project.");
  }

  private roles(institutionId: string, userId: string) {
    return this.db.userRole.findMany({ where: { institutionId, userId }, select: { role: true } }).then((items) => items.map(({ role }) => role));
  }

  private async requireActiveInstitution(institutionId: string) {
    const institution = await this.db.institution.findUnique({ where: { id: institutionId }, select: { status: true } });
    if (!institution) throw new NotFoundException("Institution not found.");
    if (institution.status !== InstitutionStatus.ACTIVE) throw new ForbiddenException("This institution workspace is not active.");
  }

  private async assertProjectCapacity(tx: Prisma.TransactionClient, institutionId: string) {
    const now = new Date();
    const subscription = await tx.institutionSubscription.findFirst({
      where: { institutionId, status: { in: [SubscriptionStatus.ACTIVE, SubscriptionStatus.TRIAL] }, startsAt: { lte: now }, OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
      orderBy: { startsAt: "desc" }, include: { plan: { select: { maxProjects: true } } }
    });
    if (!subscription) throw new ForbiddenException("This institution has no active subscription.");
    const count = await tx.project.count({ where: { institutionId } });
    if (count >= subscription.plan.maxProjects) throw new ConflictException("The institution has reached its project limit. Change its subscription plan before registering another project.");
  }

  private async lockInstitution(tx: Prisma.TransactionClient, institutionId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${institutionId}, 0))`;
  }

  private async lockProject(tx: Prisma.TransactionClient, projectId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 1))`;
  }

  private throwUnique(error: unknown, message: string): never {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException(message);
    throw error;
  }
}
