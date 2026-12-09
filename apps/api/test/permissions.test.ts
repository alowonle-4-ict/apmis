import assert from "node:assert/strict";
import test from "node:test";
import { Role } from "@prisma/client";
import { hasPermissions } from "../src/auth/permissions";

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
});

test("all required permissions must be present", () => {
  assert.equal(hasPermissions([Role.FACULTY_ADMIN], ["institution:read", "institution:manage"]), false);
});
