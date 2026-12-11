import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { AssessmentKind, DocumentKind, DocumentVersionStatus, Prisma, ProjectStatus, Role, type PrismaClient } from "@prisma/client";
import type { AdvanceAssessmentStageDto, AssignAssessorDto, SubmitAssessmentReportDto } from "../institution-management.dto";
import { ProjectManagementService } from "../project-management.service";
import { ASSIGNABLE_STATUSES, BLOCKING_RECOMMENDATIONS, decideStage, kindForStatus } from "./assessment-rules";

const MANAGER_ROLES: Role[] = [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR];
const ROLE_FOR_KIND: Record<AssessmentKind, Role> = { INTERNAL: Role.INTERNAL_ASSESSOR, EXTERNAL: Role.EXTERNAL_EXAMINER };
const KIND_LABEL: Record<AssessmentKind, string> = { INTERNAL: "Internal assessor", EXTERNAL: "External examiner" };

type Db = PrismaClient | Prisma.TransactionClient;

@Injectable()
export class AssessmentService {
  constructor(@Inject("PRISMA") private readonly db: PrismaClient, private readonly projects: ProjectManagementService) {}

  /** People who can be assigned: accounts holding the Internal Assessor or External Examiner role here. */
  async candidates(institutionId: string) {
    const roles = await this.db.userRole.findMany({
      where: { institutionId, role: { in: [Role.INTERNAL_ASSESSOR, Role.EXTERNAL_EXAMINER] }, user: { status: "ACTIVE" } },
      orderBy: { user: { fullName: "asc" } },
      select: { role: true, user: { select: { id: true, fullName: true, email: true } } }
    });
    return roles.map(({ role, user }) => ({ ...user, kind: role === Role.INTERNAL_ASSESSOR ? AssessmentKind.INTERNAL : AssessmentKind.EXTERNAL }));
  }

  /** Assessment view of a project, filtered by who is asking. */
  async overview(institutionId: string, projectId: string, userId: string) {
    const project = await this.projects.getProject(institutionId, projectId, userId);
    const roles = await this.roles(institutionId, userId);
    const isManager = roles.some((role) => MANAGER_ROLES.includes(role));
    const [assessors, events] = await Promise.all([
      this.db.projectAssessor.findMany({
        where: { institutionId, projectId },
        orderBy: [{ kind: "asc" }, { assignedAt: "asc" }],
        include: { user: { select: { id: true, fullName: true, email: true } }, reports: { orderBy: { round: "asc" } } }
      }),
      this.db.projectStageEvent.findMany({ where: { institutionId, projectId }, orderBy: { createdAt: "asc" }, include: { actor: { select: { fullName: true } } } })
    ]);
    const currentRound = project.assessmentRound;
    const myAssignments = assessors.filter((assessor) => assessor.userId === userId && assessor.isActive);
    const reportsVisibleToParticipants = (round: number) => round < currentRound || project.status === ProjectStatus.COMPLETED;

    const ordinal = new Map(assessors.map((assessor) => [assessor.id, assessors.filter((other) => other.kind === assessor.kind && other.assignedAt <= assessor.assignedAt).length]));
    const reports = assessors.flatMap((assessor) => assessor.reports.map((report) => ({ report, assessor, index: (ordinal.get(assessor.id) ?? 1) - 1 })))
      .filter(({ report, assessor }) => isManager || assessor.userId === userId || reportsVisibleToParticipants(report.round))
      .map(({ report, assessor, index }) => ({
        id: report.id, kind: report.kind, round: report.round, score: report.score, recommendation: report.recommendation, comments: report.comments, submittedAt: report.submittedAt,
        assessor: isManager || assessor.userId === userId ? { id: assessor.user.id, fullName: assessor.user.fullName } : { id: null, fullName: `${KIND_LABEL[assessor.kind]} ${index + 1}` }
      }));

    const active = assessors.filter((assessor) => assessor.isActive);
    const pending = (kind: AssessmentKind) => active.filter((assessor) => assessor.kind === kind && !assessor.reports.some((report) => report.round === currentRound)).length;
    const submitKind = kindForStatus(project.status);
    return {
      projectId, status: project.status, round: currentRound, completedAt: project.completedAt,
      isManager,
      canSubmit: submitKind !== null && myAssignments.some((assessor) => assessor.kind === submitKind && !assessor.reports.some((report) => report.round === currentRound)),
      myAssignments: myAssignments.map(({ id, kind }) => ({ id, kind })),
      summary: { activeInternal: active.filter((a) => a.kind === AssessmentKind.INTERNAL).length, activeExternal: active.filter((a) => a.kind === AssessmentKind.EXTERNAL).length, internalPending: pending(AssessmentKind.INTERNAL), externalPending: pending(AssessmentKind.EXTERNAL) },
      assessors: isManager ? assessors.map((assessor) => ({
        id: assessor.id, kind: assessor.kind, isActive: assessor.isActive, assignedAt: assessor.assignedAt, user: assessor.user,
        submittedThisRound: assessor.reports.some((report) => report.round === currentRound)
      })) : [],
      reports,
      events: events.map((event) => ({ id: event.id, fromStatus: event.fromStatus, toStatus: event.toStatus, round: event.round, note: event.note, createdAt: event.createdAt, actor: event.actor.fullName }))
    };
  }

  async assign(institutionId: string, projectId: string, actorUserId: string, dto: AssignAssessorDto) {
    await this.requireManager(institutionId, actorUserId);
    return this.db.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const project = await tx.project.findFirst({
        where: { id: projectId, institutionId },
        select: { status: true, student: { select: { userId: true } }, supervisors: { where: { isActive: true }, select: { supervisorProfile: { select: { userId: true } } } } }
      });
      if (!project) throw new NotFoundException("Project not found.");
      if (!ASSIGNABLE_STATUSES.includes(project.status)) throw new BadRequestException("Assessors can be assigned once the project is registered and until it is completed.");
      const hasRole = await tx.userRole.findFirst({ where: { institutionId, userId: dto.userId, role: ROLE_FOR_KIND[dto.kind], user: { status: "ACTIVE" } } });
      if (!hasRole) throw new BadRequestException(`The account needs the ${KIND_LABEL[dto.kind]} role in this institution.`);
      if (project.student.userId === dto.userId) throw new BadRequestException("A student cannot assess their own project.");
      if (project.supervisors.some(({ supervisorProfile }) => supervisorProfile.userId === dto.userId)) throw new BadRequestException("A supervisor of this project cannot also assess it.");
      const otherKind = await tx.projectAssessor.findFirst({ where: { projectId, userId: dto.userId, isActive: true, kind: { not: dto.kind } } });
      if (otherKind) throw new ConflictException("This person is already assessing the project in another capacity.");
      await tx.projectAssessor.upsert({
        where: { projectId_userId_kind: { projectId, userId: dto.userId, kind: dto.kind } },
        create: { institutionId, projectId, userId: dto.userId, kind: dto.kind, assignedByUserId: actorUserId },
        update: { isActive: true, endedAt: null, assignedByUserId: actorUserId, assignedAt: new Date() }
      });
      return { success: true };
    }, { timeout: 20_000 });
  }

  async remove(institutionId: string, projectId: string, assessorId: string, actorUserId: string) {
    await this.requireManager(institutionId, actorUserId);
    return this.db.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const assessor = await tx.projectAssessor.findFirst({ where: { id: assessorId, projectId, institutionId }, include: { project: { select: { assessmentRound: true, status: true } }, reports: { select: { round: true } } } });
      if (!assessor || !assessor.isActive) throw new NotFoundException("Active assessor assignment not found.");
      if (assessor.project.status === ProjectStatus.COMPLETED) throw new BadRequestException("Assessors cannot be changed after the project is completed.");
      if (assessor.reports.some((report) => report.round === assessor.project.assessmentRound)) throw new ConflictException("This assessor has already submitted a report for the current round.");
      await tx.projectAssessor.update({ where: { id: assessorId }, data: { isActive: false, endedAt: new Date() } });
      return { success: true };
    }, { timeout: 20_000 });
  }

  async submitReport(institutionId: string, projectId: string, userId: string, dto: SubmitAssessmentReportDto) {
    await this.projects.getProject(institutionId, projectId, userId);
    return this.db.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const project = await tx.project.findFirstOrThrow({ where: { id: projectId, institutionId }, select: { status: true, assessmentRound: true } });
      const kind = kindForStatus(project.status);
      if (!kind) throw new BadRequestException("This project is not currently under assessment.");
      const assessor = await tx.projectAssessor.findFirst({ where: { institutionId, projectId, userId, kind, isActive: true } });
      if (!assessor) throw new ForbiddenException(kind === AssessmentKind.INTERNAL ? "Only the project's assigned internal assessors can report during internal assessment." : "Only the project's assigned external examiners can report during external examination.");
      try {
        return await tx.projectAssessmentReport.create({
          data: { institutionId, projectId, assessorId: assessor.id, kind, round: project.assessmentRound, score: dto.score, recommendation: dto.recommendation, comments: dto.comments.trim() },
          select: { id: true, kind: true, round: true, score: true, recommendation: true, submittedAt: true }
        });
      } catch (error) {
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("You have already submitted your report for this round.");
        throw error;
      }
    }, { timeout: 20_000 });
  }

  async advance(institutionId: string, projectId: string, actorUserId: string, dto: AdvanceAssessmentStageDto) {
    await this.requireManager(institutionId, actorUserId);
    return this.db.$transaction(async (tx) => {
      await this.lockProject(tx, projectId);
      const project = await tx.project.findFirst({ where: { id: projectId, institutionId }, select: { status: true, assessmentRound: true } });
      if (!project) throw new NotFoundException("Project not found.");
      const facts = await this.stageFacts(tx, institutionId, projectId, project.status, project.assessmentRound);
      const decision = decideStage(dto.action, { ...facts, note: dto.note });
      if (!decision.ok) throw new BadRequestException(decision.reason);
      const round = decision.nextRound ? project.assessmentRound + 1 : project.assessmentRound;
      await tx.project.update({ where: { id: projectId }, data: { status: decision.to, assessmentRound: round, completedAt: decision.to === ProjectStatus.COMPLETED ? new Date() : null } });
      await tx.projectStageEvent.create({ data: { institutionId, projectId, fromStatus: project.status, toStatus: decision.to, round: project.assessmentRound, note: dto.note?.trim() || null, actorUserId } });
      return { status: decision.to, round };
    }, { timeout: 20_000 });
  }

  private async stageFacts(tx: Db, institutionId: string, projectId: string, status: ProjectStatus, round: number) {
    const [active, fullReports] = await Promise.all([
      tx.projectAssessor.findMany({ where: { institutionId, projectId, isActive: true }, select: { kind: true, reports: { where: { round }, select: { recommendation: true } } } }),
      tx.projectDocument.findMany({ where: { institutionId, projectId, kind: DocumentKind.FULL_REPORT }, select: { versions: { orderBy: { versionNumber: "desc" }, take: 1, select: { status: true } } } })
    ]);
    const of = (kind: AssessmentKind) => active.filter((assessor) => assessor.kind === kind);
    return {
      status,
      activeInternal: of(AssessmentKind.INTERNAL).length,
      activeExternal: of(AssessmentKind.EXTERNAL).length,
      internalPending: of(AssessmentKind.INTERNAL).filter((assessor) => !assessor.reports.length).length,
      externalPending: of(AssessmentKind.EXTERNAL).filter((assessor) => !assessor.reports.length).length,
      externalBlocking: of(AssessmentKind.EXTERNAL).filter((assessor) => assessor.reports.some((report) => BLOCKING_RECOMMENDATIONS.includes(report.recommendation))).length,
      hasApprovedFullReport: fullReports.some((document) => document.versions[0]?.status === DocumentVersionStatus.APPROVED)
    };
  }

  private async requireManager(institutionId: string, userId: string) {
    const roles = await this.roles(institutionId, userId);
    if (!roles.some((role) => MANAGER_ROLES.includes(role))) throw new ForbiddenException("Only authorised academic staff can manage assessment.");
  }

  private roles(institutionId: string, userId: string) {
    return this.db.userRole.findMany({ where: { institutionId, userId }, select: { role: true } }).then((items) => items.map(({ role }) => role));
  }

  private async lockProject(tx: Prisma.TransactionClient, projectId: string) {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${projectId}, 1))`;
  }
}
