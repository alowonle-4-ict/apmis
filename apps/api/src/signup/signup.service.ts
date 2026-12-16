import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { InstitutionStatus, Prisma, Role, SignupKind, SignupStatus, type PrismaClient } from "@prisma/client";
import { compare, hash } from "bcryptjs";
import { InstitutionManagementService } from "../institution-management.service";
import type { ApproveSignupDto, RejectSignupDto, SignupDto } from "./signup.dto";

const PENDING_MESSAGE = "Your sign-up request was sent. Your institution administrator must approve it before you can sign in.";

@Injectable()
export class SignupService {
  constructor(
    @Inject("PRISMA") private readonly db: PrismaClient,
    private readonly institutions: InstitutionManagementService
  ) {}

  /** Institutions that accept sign-ups (active ones), for the public sign-up form. */
  listInstitutions() {
    return this.db.institution.findMany({ where: { status: InstitutionStatus.ACTIVE }, orderBy: { name: "asc" }, select: { id: true, name: true } });
  }

  async institutionOptions(institutionId: string) {
    await this.activeInstitution(institutionId);
    const [programmes, sessions] = await Promise.all([
      this.db.programme.findMany({ where: { institutionId }, orderBy: { name: "asc" }, select: { id: true, name: true, qualification: true } }),
      this.db.academicSession.findMany({ where: { institutionId }, orderBy: { startsOn: "desc" }, select: { id: true, name: true, isCurrent: true } })
    ]);
    return { programmes, sessions };
  }

  async submit(dto: SignupDto) {
    const email = dto.email.toLowerCase();
    await this.activeInstitution(dto.institutionId);
    if (await this.db.user.findUnique({ where: { email }, select: { id: true } })) {
      throw new ConflictException("An account already uses this email. Sign in instead, or ask your institution administrator to add your role.");
    }
    const kind = dto.kind === "STUDENT" ? SignupKind.STUDENT : SignupKind.LECTURER;
    if (kind === SignupKind.STUDENT) await this.checkStudentDetails(dto.institutionId, dto.programmeId!, dto.academicSessionId!, dto.matriculationNumber!);
    if (kind === SignupKind.LECTURER && dto.employeeNumber) await this.checkEmployeeNumber(dto.institutionId, dto.employeeNumber);

    const passwordHash = await hash(dto.password, 12);
    try {
      await this.db.signupRequest.create({
        data: {
          institutionId: dto.institutionId, kind, email, fullName: dto.fullName, passwordHash,
          phoneNumber: dto.phoneNumber || null,
          matriculationNumber: kind === SignupKind.STUDENT ? dto.matriculationNumber! : null,
          programmeId: kind === SignupKind.STUDENT ? dto.programmeId! : null,
          academicSessionId: kind === SignupKind.STUDENT ? dto.academicSessionId! : null,
          employeeNumber: kind === SignupKind.LECTURER ? dto.employeeNumber || null : null,
          jobTitle: kind === SignupKind.LECTURER ? dto.jobTitle || null : null
        }
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("A sign-up request for this email is already waiting for approval at this institution.");
      throw error;
    }
    return { success: true, message: PENDING_MESSAGE };
  }

  /** Used by sign-in: explains a pending or declined sign-up, but only to someone who knows its password. */
  async statusForLogin(email: string, password: string): Promise<string | null> {
    const request = await this.db.signupRequest.findFirst({ where: { email: email.trim().toLowerCase(), status: { in: [SignupStatus.PENDING, SignupStatus.REJECTED] } }, orderBy: { createdAt: "desc" } });
    if (!request || !(await compare(password, request.passwordHash))) return null;
    if (request.status === SignupStatus.PENDING) return "Your sign-up is still waiting for approval by your institution administrator.";
    return `Your sign-up was not approved${request.decisionNote ? `: ${request.decisionNote}` : "."} Contact your institution administrator.`;
  }

  async listPending(institutionId: string) {
    const requests = await this.db.signupRequest.findMany({ where: { institutionId, status: SignupStatus.PENDING }, orderBy: { createdAt: "asc" } });
    const programmeIds = requests.flatMap((request) => request.programmeId ? [request.programmeId] : []);
    const sessionIds = requests.flatMap((request) => request.academicSessionId ? [request.academicSessionId] : []);
    const [programmes, sessions] = await Promise.all([
      this.db.programme.findMany({ where: { institutionId, id: { in: programmeIds } }, select: { id: true, name: true } }),
      this.db.academicSession.findMany({ where: { institutionId, id: { in: sessionIds } }, select: { id: true, name: true } })
    ]);
    const programmeName = new Map(programmes.map((programme) => [programme.id, programme.name]));
    const sessionName = new Map(sessions.map((session) => [session.id, session.name]));
    return requests.map((request) => ({
      id: request.id, kind: request.kind, email: request.email, fullName: request.fullName, phoneNumber: request.phoneNumber,
      matriculationNumber: request.matriculationNumber, employeeNumber: request.employeeNumber, jobTitle: request.jobTitle,
      programme: request.programmeId ? programmeName.get(request.programmeId) ?? null : null,
      academicSession: request.academicSessionId ? sessionName.get(request.academicSessionId) ?? null : null,
      createdAt: request.createdAt
    }));
  }

  async approve(institutionId: string, requestId: string, reviewerId: string, dto: ApproveSignupDto) {
    await this.activeInstitution(institutionId);
    try {
      return await this.db.$transaction(async (tx) => {
        await this.institutions.lockInstitution(tx, institutionId);
        const request = await tx.signupRequest.findFirst({ where: { id: requestId, institutionId } });
        if (!request) throw new NotFoundException("Sign-up request not found.");
        if (request.status !== SignupStatus.PENDING) throw new ConflictException("This sign-up request was already decided.");
        if (await tx.user.findUnique({ where: { email: request.email }, select: { id: true } })) {
          throw new ConflictException("An account with this email now exists. Decline this request and invite the person instead.");
        }
        if (request.kind === SignupKind.STUDENT) {
          const [programme, session] = await Promise.all([
            tx.programme.findFirst({ where: { id: request.programmeId!, institutionId }, select: { id: true } }),
            tx.academicSession.findFirst({ where: { id: request.academicSessionId!, institutionId }, select: { id: true } })
          ]);
          if (!programme || !session) throw new BadRequestException("The programme or session in this request no longer exists. Decline it and ask the student to sign up again.");
        }
        await this.institutions.assertCapacity(tx, institutionId, 1);

        const role = request.kind === SignupKind.STUDENT ? Role.STUDENT : (dto.supervisorRole === "CO_SUPERVISOR" ? Role.CO_SUPERVISOR : Role.PRINCIPAL_SUPERVISOR);
        const user = await tx.user.create({ data: { email: request.email, fullName: request.fullName, passwordHash: request.passwordHash, status: "ACTIVE" }, select: { id: true, email: true, fullName: true } });
        await tx.userRole.create({ data: { userId: user.id, institutionId, role } });
        if (request.kind === SignupKind.STUDENT) {
          await tx.studentProfile.create({ data: { institutionId, userId: user.id, programmeId: request.programmeId!, academicSessionId: request.academicSessionId!, matriculationNumber: request.matriculationNumber!, phoneNumber: request.phoneNumber } });
        } else {
          await tx.supervisorProfile.create({ data: { institutionId, userId: user.id, employeeNumber: request.employeeNumber, jobTitle: request.jobTitle } });
        }
        await tx.signupRequest.update({ where: { id: request.id }, data: { status: SignupStatus.APPROVED, reviewedByUserId: reviewerId, reviewedAt: new Date() } });
        return { user, role };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("The email, matriculation number or staff number in this request is already in use. Decline it and ask the person to check their details.");
      throw error;
    }
  }

  async reject(institutionId: string, requestId: string, reviewerId: string, dto: RejectSignupDto) {
    const result = await this.db.signupRequest.updateMany({
      where: { id: requestId, institutionId, status: SignupStatus.PENDING },
      data: { status: SignupStatus.REJECTED, reviewedByUserId: reviewerId, reviewedAt: new Date(), decisionNote: dto.note || null }
    });
    if (result.count !== 1) throw new NotFoundException("No pending sign-up request with that id.");
    return { success: true };
  }

  private async activeInstitution(institutionId: string) {
    const institution = await this.db.institution.findUnique({ where: { id: institutionId }, select: { status: true } });
    if (!institution || institution.status !== InstitutionStatus.ACTIVE) throw new NotFoundException("That institution is not accepting sign-ups.");
  }

  private async checkStudentDetails(institutionId: string, programmeId: string, academicSessionId: string, matriculationNumber: string) {
    const [programme, session, taken, waiting] = await Promise.all([
      this.db.programme.findFirst({ where: { id: programmeId, institutionId }, select: { id: true } }),
      this.db.academicSession.findFirst({ where: { id: academicSessionId, institutionId }, select: { id: true } }),
      this.db.studentProfile.findFirst({ where: { institutionId, matriculationNumber }, select: { id: true } }),
      this.db.signupRequest.findFirst({ where: { institutionId, matriculationNumber, status: SignupStatus.PENDING }, select: { id: true } })
    ]);
    if (!programme || !session) throw new BadRequestException("Choose a programme and academic session from your institution.");
    if (taken || waiting) throw new ConflictException("That matriculation number is already registered or waiting for approval.");
  }

  private async checkEmployeeNumber(institutionId: string, employeeNumber: string) {
    const [taken, waiting] = await Promise.all([
      this.db.supervisorProfile.findFirst({ where: { institutionId, employeeNumber }, select: { id: true } }),
      this.db.signupRequest.findFirst({ where: { institutionId, employeeNumber, status: SignupStatus.PENDING }, select: { id: true } })
    ]);
    if (taken || waiting) throw new ConflictException("That staff number is already registered or waiting for approval.");
  }
}
