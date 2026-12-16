import assert from "node:assert/strict";
import test from "node:test";
import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { SignupDto } from "../src/signup/signup.dto";

const id = "7d1c2a4e-8f3b-4c5d-9e6f-0a1b2c3d4e5f";
const base = { institutionId: id, fullName: "  Ada Okafor ", email: " ada@uni.edu ", password: "a-long-password-1" };
const errorsFor = async (plain: object) => (await validate(plainToInstance(SignupDto, plain), { whitelist: true, forbidNonWhitelisted: true })).map((error) => error.property);

test("a student must give matric number, programme and session", async () => {
  assert.deepEqual((await errorsFor({ ...base, kind: "STUDENT" })).sort(), ["academicSessionId", "matriculationNumber", "programmeId"]);
  assert.deepEqual(await errorsFor({ ...base, kind: "STUDENT", matriculationNumber: "NSU/PG/001", programmeId: id, academicSessionId: id }), []);
});

test("a lecturer needs no student details; staff number and title are optional", async () => {
  assert.deepEqual(await errorsFor({ ...base, kind: "LECTURER" }), []);
  assert.deepEqual(await errorsFor({ ...base, kind: "LECTURER", employeeNumber: "STF-12", jobTitle: "Senior Lecturer" }), []);
});

test("other roles, short passwords and extra fields are refused", async () => {
  assert.ok((await errorsFor({ ...base, kind: "INSTITUTION_ADMIN" })).includes("kind"));
  assert.ok((await errorsFor({ ...base, kind: "LECTURER", password: "short" })).includes("password"));
  assert.ok((await errorsFor({ ...base, kind: "LECTURER", role: "INSTITUTION_ADMIN" })).includes("role"));
});

test("names and emails are trimmed", () => {
  const dto = plainToInstance(SignupDto, { ...base, kind: "LECTURER" });
  assert.equal(dto.fullName, "Ada Okafor");
  assert.equal(dto.email, "ada@uni.edu");
});
