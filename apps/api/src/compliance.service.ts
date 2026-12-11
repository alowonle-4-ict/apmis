import { ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma, type PrismaClient, type Qualification } from "@prisma/client";
import type { CheckSimilarityDto, CreateGuidelineDto, UpdateGuidelineDto } from "./institution-management.dto";
import { findSimilar, type ProposalText } from "./similarity/similarity";

type Db = PrismaClient | Prisma.TransactionClient;
export type MatchSummary = { projectId: string; reference: string; title: string; status: string; programme: string; session: string; score: number; titleScore: number; contentScore: number; sharedTerms: string[] };

const MAX_CANDIDATES = 3000;
const DEFAULT_THRESHOLD = 40;

@Injectable()
export class ComplianceService {
  constructor(@Inject("PRISMA") private readonly db: PrismaClient) {}

  // ---- Guidelines -------------------------------------------------------

  listGuidelines(institutionId: string, includeInactive: boolean) {
    return this.db.projectGuideline.findMany({
      where: { institutionId, ...(includeInactive ? {} : { isActive: true }) },
      orderBy: [{ isActive: "desc" }, { isRequired: "desc" }, { title: "asc" }],
      select: { id: true, title: true, body: true, qualification: true, isRequired: true, isActive: true, updatedAt: true, _count: { select: { acknowledgements: true } } }
    });
  }

  createGuideline(institutionId: string, userId: string, dto: CreateGuidelineDto) {
    return this.db.projectGuideline.create({ data: { institutionId, createdByUserId: userId, title: dto.title.trim(), body: dto.body.trim(), qualification: dto.qualification ?? null, isRequired: dto.isRequired ?? true } });
  }

  async updateGuideline(institutionId: string, guidelineId: string, dto: UpdateGuidelineDto) {
    const data: Prisma.ProjectGuidelineUpdateManyMutationInput = {};
    if (dto.title !== undefined) data.title = dto.title.trim();
    if (dto.body !== undefined) data.body = dto.body.trim();
    if (dto.qualification !== undefined) data.qualification = dto.qualification;
    if (dto.isRequired !== undefined) data.isRequired = dto.isRequired;
    if (dto.isActive !== undefined) data.isActive = dto.isActive;
    const result = await this.db.projectGuideline.updateMany({ where: { id: guidelineId, institutionId }, data });
    if (!result.count) throw new NotFoundException("Guideline not found.");
    return this.db.projectGuideline.findUniqueOrThrow({ where: { id: guidelineId } });
  }

  /** Active guidelines that apply to the project's qualification, with acknowledgement state. */
  async projectChecklist(institutionId: string, projectId: string, qualification: Qualification) {
    const guidelines = await this.db.projectGuideline.findMany({
      where: { institutionId, isActive: true, OR: [{ qualification: null }, { qualification }] },
      orderBy: [{ isRequired: "desc" }, { title: "asc" }],
      select: { id: true, title: true, body: true, qualification: true, isRequired: true, acknowledgements: { where: { projectId }, select: { acknowledgedAt: true, acknowledgedBy: { select: { fullName: true } } } } }
    });
    return guidelines.map(({ acknowledgements, ...guideline }) => ({ ...guideline, acknowledgement: acknowledgements[0] ?? null }));
  }

  async acknowledge(institutionId: string, projectId: string, qualification: Qualification, guidelineId: string, userId: string) {
    const guideline = await this.db.projectGuideline.findFirst({ where: { id: guidelineId, institutionId, isActive: true, OR: [{ qualification: null }, { qualification }] }, select: { id: true } });
    if (!guideline) throw new NotFoundException("This guideline does not apply to the project.");
    try {
      await this.db.projectGuidelineAcknowledgement.create({ data: { institutionId, projectId, guidelineId, acknowledgedByUserId: userId } });
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002")) throw error;
    }
    return this.projectChecklist(institutionId, projectId, qualification);
  }

  async missingRequiredGuidelines(db: Db, institutionId: string, projectId: string, qualification: Qualification) {
    const missing = await db.projectGuideline.findMany({
      where: { institutionId, isActive: true, isRequired: true, OR: [{ qualification: null }, { qualification }], acknowledgements: { none: { projectId } } },
      select: { title: true }, orderBy: { title: "asc" }
    });
    return missing.map(({ title }) => title);
  }

  // ---- Similarity -------------------------------------------------------

  async thresholdPercent(db: Db, institutionId: string) {
    const settings = await db.institutionSettings.findUnique({ where: { institutionId }, select: { similarityThresholdPercent: true } });
    return settings?.similarityThresholdPercent ?? DEFAULT_THRESHOLD;
  }

  /** Compare proposal text against other projects in the same institution. Matches never include student identities. */
  async compare(db: Db, institutionId: string, text: ProposalText, excludeProjectId?: string) {
    const rows = await db.project.findMany({
      where: { institutionId, ...(excludeProjectId ? { id: { not: excludeProjectId } } : {}) },
      orderBy: { createdAt: "desc" }, take: MAX_CANDIDATES,
      select: { id: true, reference: true, title: true, researchAim: true, problemStatement: true, generalObjective: true, specificObjectives: true, status: true, student: { select: { programme: { select: { name: true } }, academicSession: { select: { name: true } } } } }
    });
    const matches = findSimilar(text, rows.map((row) => ({ id: row.id, text: row, meta: row })), { limit: 10, minScore: 0.15 });
    const summaries: MatchSummary[] = matches.map(({ id, score, titleScore, contentScore, sharedTerms, meta }) => ({
      projectId: id, reference: meta.reference, title: meta.title, status: meta.status, programme: meta.student.programme.name, session: meta.student.academicSession.name, score, titleScore, contentScore, sharedTerms
    }));
    return { matches: summaries, candidateCount: rows.length, topScore: summaries[0]?.score ?? 0 };
  }

  async previewCheck(institutionId: string, dto: CheckSimilarityDto) {
    const [result, threshold] = await Promise.all([this.compare(this.db, institutionId, dto, dto.excludeProjectId), this.thresholdPercent(this.db, institutionId)]);
    return { ...result, thresholdPercent: threshold, exceedsThreshold: result.topScore * 100 >= threshold };
  }

  /** Run and record a check. When `enforce` is set, refuse if the top match reaches the threshold without an override reason. */
  async recordCheck(db: Db, institutionId: string, projectId: string, userId: string, options: { enforce: boolean; overrideReason?: string }) {
    const project = await db.project.findFirst({ where: { id: projectId, institutionId }, select: { title: true, researchAim: true, problemStatement: true, generalObjective: true, specificObjectives: true } });
    if (!project) throw new NotFoundException("Project not found.");
    const [result, thresholdPercent] = await Promise.all([this.compare(db, institutionId, project, projectId), this.thresholdPercent(db, institutionId)]);
    const exceeds = result.topScore * 100 >= thresholdPercent;
    const overrideReason = options.overrideReason?.trim() || null;
    if (options.enforce && exceeds && !overrideReason) {
      const top = result.matches[0];
      throw new ConflictException({
        statusCode: 409, error: "Conflict", code: "SIMILARITY_THRESHOLD", matches: result.matches.slice(0, 5), thresholdPercent,
        message: `This proposal is ${Math.round(result.topScore * 100)}% similar to ${top.reference} (“${top.title}”), which meets the ${thresholdPercent}% threshold. Review the overlap and give an override reason to register it anyway.`
      });
    }
    return db.projectSimilarityCheck.create({
      data: { institutionId, projectId, checkedByUserId: userId, topScore: result.topScore, thresholdPercent, candidateCount: result.candidateCount, matches: result.matches as unknown as Prisma.InputJsonValue, overrideReason: exceeds ? overrideReason : null },
      select: { id: true, topScore: true, thresholdPercent: true, candidateCount: true, matches: true, overrideReason: true, createdAt: true, checkedBy: { select: { fullName: true } } }
    });
  }

  listChecks(institutionId: string, projectId: string) {
    return this.db.projectSimilarityCheck.findMany({
      where: { institutionId, projectId }, orderBy: { createdAt: "desc" }, take: 20,
      select: { id: true, topScore: true, thresholdPercent: true, candidateCount: true, matches: true, overrideReason: true, createdAt: true, checkedBy: { select: { fullName: true } } }
    });
  }
}
