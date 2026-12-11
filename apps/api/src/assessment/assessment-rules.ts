import { AssessmentKind, AssessmentRecommendation, ProjectStatus } from "@prisma/client";
import type { AssessmentStageAction } from "../institution-management.dto";

/** Recommendations that block completion: the project must be returned for corrections instead. */
export const BLOCKING_RECOMMENDATIONS: AssessmentRecommendation[] = [AssessmentRecommendation.MAJOR_CORRECTIONS, AssessmentRecommendation.FAIL];

/** Which assessor kind may submit reports while a project is in a given status. */
export function kindForStatus(status: ProjectStatus): AssessmentKind | null {
  if (status === ProjectStatus.INTERNAL_ASSESSMENT) return AssessmentKind.INTERNAL;
  if (status === ProjectStatus.EXTERNAL_EXAMINATION) return AssessmentKind.EXTERNAL;
  return null;
}

/** Statuses in which assessors may be assigned or removed. */
export const ASSIGNABLE_STATUSES: ProjectStatus[] = [ProjectStatus.REGISTERED, ProjectStatus.INTERNAL_ASSESSMENT, ProjectStatus.EXTERNAL_EXAMINATION];

export type StageFacts = {
  status: ProjectStatus;
  activeInternal: number;
  activeExternal: number;
  internalPending: number;
  externalPending: number;
  externalBlocking: number;
  hasApprovedFullReport: boolean;
  note?: string;
};

export type StageDecision = { ok: true; to: ProjectStatus; nextRound: boolean } | { ok: false; reason: string };

/** Pure stage-transition rules for the assessment workflow. */
export function decideStage(action: AssessmentStageAction, facts: StageFacts): StageDecision {
  switch (action) {
    case "START_INTERNAL":
      if (facts.status !== ProjectStatus.REGISTERED) return { ok: false, reason: `Internal assessment can start only from Registered (the project is ${facts.status}).` };
      if (!facts.hasApprovedFullReport) return { ok: false, reason: "The project needs a full report whose latest version has been approved by a supervisor." };
      if (facts.activeInternal < 1) return { ok: false, reason: "Assign at least one internal assessor first." };
      return { ok: true, to: ProjectStatus.INTERNAL_ASSESSMENT, nextRound: false };
    case "START_EXTERNAL":
      if (facts.status !== ProjectStatus.INTERNAL_ASSESSMENT) return { ok: false, reason: `External examination can start only after internal assessment (the project is ${facts.status}).` };
      if (facts.internalPending > 0) return { ok: false, reason: `${facts.internalPending} internal assessor report(s) are still outstanding.` };
      if (facts.activeExternal < 1) return { ok: false, reason: "Assign at least one external examiner first." };
      return { ok: true, to: ProjectStatus.EXTERNAL_EXAMINATION, nextRound: false };
    case "COMPLETE":
      if (facts.status !== ProjectStatus.EXTERNAL_EXAMINATION) return { ok: false, reason: `Only a project under external examination can be completed (the project is ${facts.status}).` };
      if (facts.externalPending > 0) return { ok: false, reason: `${facts.externalPending} external examiner report(s) are still outstanding.` };
      if (facts.externalBlocking > 0) return { ok: false, reason: "An external examiner recommended major corrections or a fail. Return the project for corrections instead." };
      return { ok: true, to: ProjectStatus.COMPLETED, nextRound: false };
    case "RETURN_FOR_CORRECTIONS":
      if (facts.status !== ProjectStatus.INTERNAL_ASSESSMENT && facts.status !== ProjectStatus.EXTERNAL_EXAMINATION) return { ok: false, reason: "Only a project under assessment can be returned for corrections." };
      if (!facts.note?.trim()) return { ok: false, reason: "Explain the corrections required (at least 20 characters)." };
      return { ok: true, to: ProjectStatus.REGISTERED, nextRound: true };
  }
}
