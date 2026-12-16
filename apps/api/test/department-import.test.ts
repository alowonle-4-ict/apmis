import assert from "node:assert/strict";
import test from "node:test";
import { planDepartmentImport } from "../src/department-import";

const faculties = [{ id: "f1", name: "Faculty of Science", code: "SCI" }, { id: "f2", name: "Faculty of Arts", code: "ART" }];
const existing = [{ name: "Physics", code: "PHY", facultyId: "f1" }];
const row = (n: number, faculty: string, name: string, code: string) => ({ row: n, faculty, name, code });

test("matches faculties by name or code, ignoring case and spacing", () => {
  const plan = planDepartmentImport([row(2, "faculty of  science", "Chemistry", "chm"), row(3, "art", "History", "HIS")], faculties, existing);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.create.map((item) => [item.facultyId, item.name, item.code]), [["f1", "Chemistry", "CHM"], ["f2", "History", "HIS"]]);
});

test("skips rows that already exist unchanged, so re-uploading a sheet is safe", () => {
  const plan = planDepartmentImport([row(2, "SCI", "Physics", "phy")], faculties, existing);
  assert.equal(plan.existing.length, 1);
  assert.equal(plan.create.length, 0);
  assert.equal(plan.errors.length, 0);
});

test("reports each bad row with its row number", () => {
  const plan = planDepartmentImport([
    row(2, "Engineering", "Civil", "CVE"),
    row(3, "SCI", "Maths", "PHY"),
    row(4, "SCI", "physics", "PHX"),
    row(5, "SCI", "X", "a b"),
    row(6, "ART", "Music", "MUS"),
    row(7, "ART", "Music", "MUZ"),
    row(8, "ART", "Drama", "MUS")
  ], faculties, existing);
  assert.deepEqual(plan.errors.map((error) => error.row), [2, 3, 4, 5, 7, 8]);
  assert.match(plan.errors[0].message, /No faculty called "Engineering"/);
  assert.match(plan.errors[4].message, /also on row 6/);
  assert.deepEqual(plan.create.map((item) => item.code), ["MUS"]);
});

test("creates a missing faculty when the row gives its name and code, once per sheet", () => {
  const plan = planDepartmentImport([
    row2(2, "Faculty of Engineering", "eng", "Civil Engineering", "CVE"),
    row2(3, "faculty of engineering", "", "Mechanical Engineering", "MEE"),
    row2(4, "", "ENG", "Electrical Engineering", "EEE"),
    row2(5, "Faculty of Science", "SCI", "Biology", "BIO")
  ], faculties, existing);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.createFaculties, [{ row: 2, name: "Faculty of Engineering", code: "ENG" }]);
  assert.deepEqual(plan.create.map((item) => item.newFacultyCode ?? item.facultyId), ["ENG", "ENG", "ENG", "f1"]);
});

test("refuses faculty clashes: code owned by another name, name reused with another code, code with no name", () => {
  const plan = planDepartmentImport([
    row2(2, "Faculty of Law", "SCI", "Private Law", "PVL"),
    row2(3, "Faculty of Arts", "ARTS", "Music", "MUS"),
    row2(4, "", "MED", "Surgery", "SUR"),
    row2(5, "Faculty of Law", "LAW", "Public Law", "PBL"),
    row2(6, "Faculty of Law", "LAWS", "Tax Law", "TXL")
  ], faculties, existing);
  assert.deepEqual(plan.errors.map((error) => error.row), [2, 3, 4, 6]);
  assert.deepEqual(plan.createFaculties.map((faculty) => faculty.code), ["LAW"]);
});

test("does not create a new faculty when all of its departments fail", () => {
  const plan = planDepartmentImport([row2(2, "Faculty of Law", "LAW", "Physics", "PHZ")], faculties, existing);
  assert.equal(plan.errors.length, 1);
  assert.deepEqual(plan.createFaculties, []);
});

function row2(n: number, faculty: string, facultyCode: string, name: string, code: string) { return { row: n, faculty, facultyCode, name, code }; }
