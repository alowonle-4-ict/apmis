import assert from "node:assert/strict";
import test from "node:test";
import { ProjectStatus, Role } from "@prisma/client";
import { decideStage, kindForStatus, type StageFacts } from "../src/assessment/assessment-rules";
import { hasPermissions } from "../src/auth/permissions";

const base: StageFacts = { status: ProjectStatus.REGISTERED, activeInternal: 1, activeExternal: 1, internalPending: 0, externalPending: 0, externalBlocking: 0, hasApprovedFullReport: true };

test("internal assessment needs an approved full report and an internal assessor", () => {
  assert.deepEqual(decideStage("START_INTERNAL", base), { ok: true, to: ProjectStatus.INTERNAL_ASSESSMENT, nextRound: false });
  assert.equal(decideStage("START_INTERNAL", { ...base, hasApprovedFullReport: false }).ok, false);
  assert.equal(decideStage("START_INTERNAL", { ...base, activeInternal: 0 }).ok, false);
  assert.equal(decideStage("START_INTERNAL", { ...base, status: ProjectStatus.DRAFT }).ok, false);
});

test("external examination waits for every internal report and an examiner", () => {
  const internal = { ...base, status: ProjectStatus.INTERNAL_ASSESSMENT };
  assert.deepEqual(decideStage("START_EXTERNAL", internal), { ok: true, to: ProjectStatus.EXTERNAL_EXAMINATION, nextRound: false });
  assert.equal(decideStage("START_EXTERNAL", { ...internal, internalPending: 1 }).ok, false);
  assert.equal(decideStage("START_EXTERNAL", { ...internal, activeExternal: 0 }).ok, false);
  assert.equal(decideStage("START_EXTERNAL", base).ok, false);
});

test("completion needs all external reports and none recommending major corrections or fail", () => {
  const external = { ...base, status: ProjectStatus.EXTERNAL_EXAMINATION };
  assert.deepEqual(decideStage("COMPLETE", external), { ok: true, to: ProjectStatus.COMPLETED, nextRound: false });
  assert.equal(decideStage("COMPLETE", { ...external, externalPending: 1 }).ok, false);
  assert.equal(decideStage("COMPLETE", { ...external, externalBlocking: 1 }).ok, false);
  assert.equal(decideStage("COMPLETE", { ...base, status: ProjectStatus.INTERNAL_ASSESSMENT }).ok, false);
});

test("returning for corrections needs a note and opens a new round", () => {
  const external = { ...base, status: ProjectStatus.EXTERNAL_EXAMINATION };
  assert.equal(decideStage("RETURN_FOR_CORRECTIONS", external).ok, false);
  assert.deepEqual(decideStage("RETURN_FOR_CORRECTIONS", { ...external, note: "Strengthen the evaluation chapter with a baseline comparison." }), { ok: true, to: ProjectStatus.REGISTERED, nextRound: true });
  assert.equal(decideStage("RETURN_FOR_CORRECTIONS", { ...base, note: "Not under assessment so this must be refused." }).ok, false);
});

test("only the matching assessor kind reports in each stage", () => {
  assert.equal(kindForStatus(ProjectStatus.INTERNAL_ASSESSMENT), "INTERNAL");
  assert.equal(kindForStatus(ProjectStatus.EXTERNAL_EXAMINATION), "EXTERNAL");
  assert.equal(kindForStatus(ProjectStatus.REGISTERED), null);
  assert.equal(kindForStatus(ProjectStatus.COMPLETED), null);
});

test("assessors submit reports; staff manage assessment; supervisors and students do neither", () => {
  assert.equal(hasPermissions([Role.INTERNAL_ASSESSOR], ["assessments:submit"]), true);
  assert.equal(hasPermissions([Role.EXTERNAL_EXAMINER], ["assessments:submit"]), true);
  assert.equal(hasPermissions([Role.INTERNAL_ASSESSOR], ["assessments:manage"]), false);
  assert.equal(hasPermissions([Role.PROGRAMME_COORDINATOR], ["assessments:manage"]), true);
  assert.equal(hasPermissions([Role.POSTGRADUATE_COORDINATOR], ["assessments:manage"]), true);
  for (const role of [Role.STUDENT, Role.PRINCIPAL_SUPERVISOR, Role.CO_SUPERVISOR]) {
    assert.equal(hasPermissions([role], ["assessments:submit"]), false);
    assert.equal(hasPermissions([role], ["assessments:manage"]), false);
  }
});
