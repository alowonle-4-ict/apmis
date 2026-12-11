import { createHash, randomUUID } from "node:crypto";
import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, Logger, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import { DocumentVersionStatus, Prisma, ProjectStatus, Role, type PrismaClient } from "@prisma/client";
import type { AddDocumentVersionDto, CreateProjectDocumentDto, ReviewDocumentVersionDto } from "./institution-management.dto";
import { ProjectManagementService } from "./project-management.service";
import { validateDocumentFile, type UploadedFileLike, type ValidatedDocumentFile } from "./storage/document-file";
import type { ObjectStorage } from "./storage/object-storage";

export const OBJECT_STORAGE = "OBJECT_STORAGE";

const MANAGER_ROLES: Role[] = [Role.INSTITUTION_ADMIN, Role.FACULTY_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR];
const person = { select: { id: true, fullName: true } } as const;
const versionSelect = {
  id: true, versionNumber: true, fileName: true, contentType: true, sizeBytes: true, sha256: true, note: true, status: true,
  reviewNote: true, reviewedAt: true, createdAt: true, uploadedBy: person, reviewedBy: person
} as const;

type AccessibleProject = Awaited<ReturnType<ProjectManagementService["getProject"]>>;

@Injectable()
export class ProjectDocumentService {
  private readonly logger = new Logger(ProjectDocumentService.name);

  constructor(
    @Inject("PRISMA") private readonly db: PrismaClient,
    @Inject(OBJECT_STORAGE) private readonly storage: ObjectStorage | null,
    private readonly projects: ProjectManagementService
  ) {}

  async listDocuments(institutionId: string, projectId: string, userId: string) {
    await this.projects.getProject(institutionId, projectId, userId);
    return this.db.projectDocument.findMany({
      where: { institutionId, projectId },
      orderBy: [{ kind: "asc" }, { title: "asc" }],
      select: { id: true, kind: true, title: true, createdAt: true, updatedAt: true, versions: { orderBy: { versionNumber: "desc" }, select: versionSelect } }
    });
  }

  async createDocument(institutionId: string, projectId: string, userId: string, dto: CreateProjectDocumentDto, upload: UploadedFileLike | undefined) {
    const project = await this.projects.getProject(institutionId, projectId, userId);
    await this.assertCanUpload(project, institutionId, userId);
    const file = this.validate(upload);
    const storageKey = await this.store(institutionId, projectId, file);
    try {
      return await this.db.$transaction(async (tx) => {
        const document = await tx.projectDocument.create({ data: { institutionId, projectId, kind: dto.kind, title: dto.title.trim(), createdByUserId: userId } });
        await tx.projectDocumentVersion.create({ data: this.versionData(institutionId, document.id, 1, storageKey, file, userId, dto.note) });
        return tx.projectDocument.findUniqueOrThrow({ where: { id: document.id }, select: { id: true, kind: true, title: true, versions: { orderBy: { versionNumber: "desc" }, select: versionSelect } } });
      });
    } catch (error) {
      await this.discard(storageKey);
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ConflictException("A document with this type and title already exists. Upload a new version of it instead.");
      throw error;
    }
  }

  async addVersion(institutionId: string, projectId: string, documentId: string, userId: string, dto: AddDocumentVersionDto, upload: UploadedFileLike | undefined) {
    const project = await this.projects.getProject(institutionId, projectId, userId);
    await this.assertCanUpload(project, institutionId, userId);
    const document = await this.db.projectDocument.findFirst({ where: { id: documentId, projectId, institutionId }, select: { id: true } });
    if (!document) throw new NotFoundException("Document not found.");
    const file = this.validate(upload);
    const storageKey = await this.store(institutionId, projectId, file);
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${documentId}, 2))`;
        const latest = await tx.projectDocumentVersion.findFirst({ where: { documentId }, orderBy: { versionNumber: "desc" }, select: { versionNumber: true, sha256: true } });
        if (latest?.sha256 === this.hash(file.buffer)) throw new ConflictException("This file is identical to the latest version.");
        const version = await tx.projectDocumentVersion.create({ data: this.versionData(institutionId, documentId, (latest?.versionNumber ?? 0) + 1, storageKey, file, userId, dto.note), select: versionSelect });
        await tx.projectDocument.update({ where: { id: documentId }, data: { updatedAt: new Date() } });
        return version;
      });
    } catch (error) {
      await this.discard(storageKey);
      throw error;
    }
  }

  async reviewVersion(institutionId: string, projectId: string, documentId: string, versionId: string, userId: string, dto: ReviewDocumentVersionDto) {
    if (dto.status === DocumentVersionStatus.SUBMITTED) throw new BadRequestException("Choose Approved or Changes requested.");
    if (dto.status === DocumentVersionStatus.CHANGES_REQUESTED && !dto.reviewNote?.trim()) throw new BadRequestException("Explain the changes you are requesting.");
    const project = await this.projects.getProject(institutionId, projectId, userId);
    const roles = await this.roles(institutionId, userId);
    const isManager = roles.some((role) => MANAGER_ROLES.includes(role));
    const isAssignedSupervisor = project.supervisors.some(({ supervisorProfile }) => supervisorProfile.userId === userId);
    if (!isManager && !isAssignedSupervisor) throw new ForbiddenException("Only this project's supervisors or authorised academic staff can review its documents.");
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${documentId}, 2))`;
      const version = await tx.projectDocumentVersion.findFirst({ where: { id: versionId, documentId, institutionId, document: { projectId } }, select: { id: true, versionNumber: true, status: true, uploadedByUserId: true } });
      if (!version) throw new NotFoundException("Document version not found.");
      if (version.uploadedByUserId === userId) throw new ForbiddenException("You cannot review a version you uploaded.");
      const latest = await tx.projectDocumentVersion.findFirst({ where: { documentId }, orderBy: { versionNumber: "desc" }, select: { id: true } });
      if (latest?.id !== version.id) throw new ConflictException("Only the latest version can be reviewed.");
      if (version.status !== DocumentVersionStatus.SUBMITTED) throw new ConflictException("This version has already been reviewed.");
      return tx.projectDocumentVersion.update({ where: { id: version.id }, data: { status: dto.status, reviewNote: dto.reviewNote?.trim() || null, reviewedByUserId: userId, reviewedAt: new Date() }, select: versionSelect });
    });
  }

  async download(institutionId: string, projectId: string, documentId: string, versionId: string, userId: string) {
    await this.projects.getProject(institutionId, projectId, userId);
    const version = await this.db.projectDocumentVersion.findFirst({ where: { id: versionId, documentId, institutionId, document: { projectId } }, select: { storageKey: true, fileName: true, contentType: true, sha256: true } });
    if (!version) throw new NotFoundException("Document version not found.");
    const body = await this.requireStorage().get(version.storageKey);
    if (this.hash(body) !== version.sha256) {
      this.logger.error(`Integrity check failed for stored object ${version.storageKey}`);
      throw new ServiceUnavailableException("The stored file failed an integrity check. Contact your administrator.");
    }
    return { body, fileName: version.fileName, contentType: version.contentType };
  }

  private async assertCanUpload(project: AccessibleProject, institutionId: string, userId: string) {
    const roles = await this.roles(institutionId, userId);
    if (roles.some((role) => MANAGER_ROLES.includes(role))) return;
    if (roles.includes(Role.STUDENT) && project.student.user.id === userId) {
      if (project.status === ProjectStatus.ON_HOLD) throw new ForbiddenException("Uploads are paused while this project is on hold.");
      if (project.status === ProjectStatus.INTERNAL_ASSESSMENT || project.status === ProjectStatus.EXTERNAL_EXAMINATION) throw new ForbiddenException("Uploads are frozen while the project is under assessment. Corrections can be uploaded if it is returned to you.");
      if (project.status === ProjectStatus.COMPLETED) throw new ForbiddenException("This project is completed; its documents are final.");
      return;
    }
    throw new ForbiddenException("Only the project's student or authorised academic staff can upload documents.");
  }

  private validate(upload: UploadedFileLike | undefined): ValidatedDocumentFile {
    try { return validateDocumentFile(upload); }
    catch (error) { throw new BadRequestException(error instanceof Error ? error.message : "Invalid file."); }
  }

  private requireStorage(): ObjectStorage {
    if (!this.storage) throw new ServiceUnavailableException("Document storage is not configured. Set the OBJECT_STORAGE_* environment variables.");
    return this.storage;
  }

  private async store(institutionId: string, projectId: string, file: ValidatedDocumentFile) {
    const storageKey = `${institutionId}/${projectId}/${randomUUID()}.${file.extension}`;
    await this.requireStorage().put(storageKey, file.buffer, file.contentType);
    return storageKey;
  }

  private async discard(storageKey: string) {
    try { await this.storage?.delete(storageKey); }
    catch (error) { this.logger.warn(`Could not remove orphaned object ${storageKey}: ${error instanceof Error ? error.message : String(error)}`); }
  }

  private versionData(institutionId: string, documentId: string, versionNumber: number, storageKey: string, file: ValidatedDocumentFile, userId: string, note?: string) {
    return { institutionId, documentId, versionNumber, storageKey, fileName: file.fileName, contentType: file.contentType, sizeBytes: file.buffer.length, sha256: this.hash(file.buffer), note: note?.trim() || null, uploadedByUserId: userId };
  }

  private hash(buffer: Buffer) { return createHash("sha256").update(buffer).digest("hex"); }

  private roles(institutionId: string, userId: string) {
    return this.db.userRole.findMany({ where: { institutionId, userId }, select: { role: true } }).then((items) => items.map(({ role }) => role));
  }
}
