import assert from "node:assert/strict";
import test from "node:test";
import { planInstitutionImport, slugFromName } from "../src/institution-import";

const plans = [{ id: "p1", code: "pilot", name: "Pilot", active: true }, { id: "p2", code: "campus", name: "Campus Plus", active: true }, { id: "p3", code: "old", name: "Legacy", active: false }];
const existing = [{ name: "Nasarawa State University Keffi", slug: "nsuk" }];
const none = new Map<string, string>();

test("makes short names from institution names", () => {
  assert.equal(slugFromName("University of Abuja"), "university-of-abuja");
  assert.equal(slugFromName("  Ahmadu Bello University, Zaria "), "ahmadu-bello-university-zaria");
  assert.equal(slugFromName("Université Côte d'Ivoire"), "universite-cote-d-ivoire");
});

test("fills defaults: pilot plan, NG / NGN, Pending without an admin and Active with one", () => {
  const plan = planInstitutionImport([
    { row: 2, name: "University of Abuja" },
    { row: 3, name: "Federal University Lafia", slug: "FULafia", plan: "campus plus", adminEmail: " Registrar@FULafia.edu.ng " }
  ], plans, existing, none);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.create.map((item) => [item.slug, item.planId, item.country, item.currency, item.status, item.adminEmail]), [
    ["university-of-abuja", "p1", "NG", "NGN", "PENDING", null],
    ["fulafia", "p2", "NG", "NGN", "ACTIVE", "registrar@fulafia.edu.ng"]
  ]);
});

test("skips an institution that already exists with the same name and short name", () => {
  const plan = planInstitutionImport([{ row: 2, name: "Nasarawa State University Keffi", slug: "nsuk" }], plans, existing, none);
  assert.equal(plan.existing.length, 1);
  assert.equal(plan.create.length, 0);
});

test("reports bad rows by row number", () => {
  const plan = planInstitutionImport([
    { row: 2, name: "Keffi Polytechnic", slug: "nsuk" },
    { row: 3, name: "nasarawa state university keffi", slug: "nsuk-2" },
    { row: 4, name: "Uni A", plan: "Legacy" },
    { row: 5, name: "Uni B", country: "Nigeria", currency: "naira" },
    { row: 6, name: "Uni C", adminEmail: "not-an-email" },
    { row: 7, name: "Uni D", adminEmail: "a@b.co", status: "Pending" },
    { row: 8, name: "Uni E", adminEmail: "locked@b.co" },
    { row: 9, name: "Uni F", slug: "uni-f" },
    { row: 10, name: "Uni G", slug: "uni-f" },
    { row: 11, name: "Uni H", status: "maybe" }
  ], plans, existing, new Map([["locked@b.co", "SUSPENDED"]]));
  assert.deepEqual(plan.errors.map((error) => error.row), [2, 3, 4, 5, 6, 7, 8, 10, 11]);
  assert.deepEqual(plan.create.map((item) => item.row), [9]);
});

test("an existing active account can be made administrator", () => {
  const plan = planInstitutionImport([{ row: 2, name: "Uni X", adminEmail: "admin@x.edu" }], plans, existing, new Map([["admin@x.edu", "ACTIVE"]]));
  assert.deepEqual(plan.errors, []);
  assert.equal(plan.create[0].adminEmail, "admin@x.edu");
});
