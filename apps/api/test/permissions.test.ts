import assert from "node:assert/strict";
import test from "node:test";
import { Role } from "@prisma/client";
import { hasPermissions, hasScopedPermissions } from "../src/auth/permissions";

test("SaaS administrators can access platform setup only", () => {
  assert.equal(hasPermissions([Role.SAAS_SUPER_ADMIN], ["platform:overview"]), true);
  assert.equal(hasPermissions([Role.SAAS_SUPER_ADMIN], ["institution:manage"]), false);
});

test("institution administrators can read and manage their institution", () => {
  assert.equal(hasPermissions([Role.INSTITUTION_ADMIN], ["institution:read"]), true);
  assert.equal(hasPermissions([Role.INSTITUTION_ADMIN], ["institution:manage", "people:read"]), true);
  assert.equal(hasPermissions([Role.INSTITUTION_ADMIN], ["platform:overview"]), false);
});

test("student and supervisor roles receive no administrative permissions", () => {
  assert.equal(hasPermissions([Role.STUDENT], ["institution:read"]), false);
  assert.equal(hasPermissions([Role.PRINCIPAL_SUPERVISOR, Role.CO_SUPERVISOR], ["institution:manage"]), false);
  assert.equal(hasPermissions([Role.STUDENT], ["students:manage"]), false);
  assert.equal(hasPermissions([Role.PRINCIPAL_SUPERVISOR], ["projects:manage"]), false);
});

test("students can read and draft projects but not manage them", () => {
  assert.equal(hasPermissions([Role.STUDENT], ["projects:read", "projects:create"]), true);
  assert.equal(hasPermissions([Role.STUDENT], ["projects:manage"]), false);
  assert.equal(hasPermissions([Role.STUDENT], ["people:manage"]), false);
});

test("supervisors and assessors can only read projects", () => {
  for (const role of [Role.PRINCIPAL_SUPERVISOR, Role.CO_SUPERVISOR, Role.INTERNAL_ASSESSOR, Role.EXTERNAL_EXAMINER]) {
    assert.equal(hasPermissions([role], ["projects:read"]), true);
    assert.equal(hasPermissions([role], ["projects:create"]), false);
  }
});

test("only institution administrators manage people and profiles", () => {
  assert.equal(hasPermissions([Role.INSTITUTION_ADMIN], ["people:manage", "students:manage", "supervisors:manage"]), true);
  assert.equal(hasPermissions([Role.HEAD_OF_DEPARTMENT], ["people:manage"]), false);
  assert.equal(hasPermissions([Role.HEAD_OF_DEPARTMENT], ["projects:manage"]), true);
});

test("project permissions stay inside the assigned institution", () => {
  const assignments = [{ role: Role.PROGRAMME_COORDINATOR, institutionId: "institution-a" }];
  assert.equal(hasScopedPermissions(assignments, "institution-a", ["projects:manage"]), true);
  assert.equal(hasScopedPermissions(assignments, "institution-b", ["projects:read"]), false);
});

test("SaaS administrators cannot read tenant project records", () => {
  const assignments = [{ role: Role.SAAS_SUPER_ADMIN, institutionId: null }];
  assert.equal(hasScopedPermissions(assignments, "institution-a", ["projects:read"]), false);
  assert.equal(hasScopedPermissions(assignments, "institution-a", ["students:read"]), false);
});

test("all required permissions must be present", () => {
  assert.equal(hasPermissions([Role.FACULTY_ADMIN], ["institution:read", "institution:manage"]), false);
});

test("institution roles cannot grant access to another institution", () => {
  const assignments = [{ role: Role.INSTITUTION_ADMIN, institutionId: "institution-a" }];
  assert.equal(hasScopedPermissions(assignments, "institution-a", ["academic-structure:manage"]), true);
  assert.equal(hasScopedPermissions(assignments, "institution-b", ["academic-structure:manage"]), false);
});

test("global SaaS role does not grant institution-workspace permissions", () => {
  const assignments = [{ role: Role.SAAS_SUPER_ADMIN, institutionId: null }];
  assert.equal(hasScopedPermissions(assignments, "institution-a", ["institutions:manage"]), true);
  assert.equal(hasScopedPermissions(assignments, "institution-a", ["academic-structure:manage"]), false);
});

test("students upload documents; supervisors review but cannot upload", () => {
  assert.equal(hasPermissions([Role.STUDENT], ["documents:upload"]), true);
  assert.equal(hasPermissions([Role.STUDENT], ["documents:review"]), false);
  assert.equal(hasPermissions([Role.PRINCIPAL_SUPERVISOR], ["documents:review"]), true);
  assert.equal(hasPermissions([Role.CO_SUPERVISOR], ["documents:upload"]), false);
  assert.equal(hasPermissions([Role.EXTERNAL_EXAMINER], ["documents:review"]), false);
  assert.equal(hasPermissions([Role.PROGRAMME_COORDINATOR], ["documents:upload", "documents:review"]), true);
});

test("coordinators and administrators manage guidelines; students and supervisors do not", () => {
  for (const role of [Role.INSTITUTION_ADMIN, Role.HEAD_OF_DEPARTMENT, Role.PROGRAMME_COORDINATOR, Role.POSTGRADUATE_COORDINATOR]) assert.equal(hasPermissions([role], ["guidelines:manage"]), true);
  for (const role of [Role.FACULTY_ADMIN, Role.STUDENT, Role.PRINCIPAL_SUPERVISOR, Role.EXTERNAL_EXAMINER, Role.SAAS_SUPER_ADMIN]) assert.equal(hasPermissions([role], ["guidelines:manage"]), false);
});

test("only administrators and postgraduate coordinators manage fees; students read their own", () => {
  for (const role of [Role.INSTITUTION_ADMIN, Role.POSTGRADUATE_COORDINATOR]) assert.equal(hasPermissions([role], ["fees:manage", "fees:read"]), true);
  assert.equal(hasPermissions([Role.STUDENT], ["fees:read"]), true);
  assert.equal(hasPermissions([Role.STUDENT], ["fees:manage"]), false);
  for (const role of [Role.HEAD_OF_DEPARTMENT, Role.PRINCIPAL_SUPERVISOR, Role.SAAS_SUPER_ADMIN, Role.EXTERNAL_EXAMINER]) assert.equal(hasPermissions([role], ["fees:read"]), false);
  assert.equal(hasScopedPermissions([{ role: Role.POSTGRADUATE_COORDINATOR, institutionId: "a" }], "b", ["fees:manage"]), false);
});
