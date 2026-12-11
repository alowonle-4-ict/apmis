import assert from "node:assert/strict";
import test from "node:test";
import { checkTokenInfo, googleClientId, verifyGoogleAccessToken } from "../src/auth/google";

const CLIENT = "123456789012-abcdefghijklmnop.apps.googleusercontent.com";
const good = { aud: CLIENT, azp: CLIENT, email: "Ada@Example.edu", email_verified: "true", expires_in: "3500", sub: "1", scope: "openid https://www.googleapis.com/auth/userinfo.email" };

test("accepts a verified Google token issued for APMIS and normalises the email", () => {
  assert.deepEqual(checkTokenInfo(good, CLIENT), { email: "ada@example.edu", subject: "1" });
});

test("rejects tokens for another app, expired, unverified or without the email scope", () => {
  assert.equal(typeof checkTokenInfo({ ...good, aud: "other", azp: "other" }, CLIENT), "string");
  assert.equal(typeof checkTokenInfo({ ...good, expires_in: "0" }, CLIENT), "string");
  assert.equal(typeof checkTokenInfo({ ...good, email_verified: "false" }, CLIENT), "string");
  assert.equal(typeof checkTokenInfo({ ...good, scope: "openid" }, CLIENT), "string");
});

test("treats Google's rejection of a token as a failed sign-in", async () => {
  const fake = (async () => new Response("{}", { status: 400 })) as unknown as typeof fetch;
  assert.equal(typeof await verifyGoogleAccessToken("x".repeat(30), CLIENT, fake), "string");
});

test("Google sign-in stays off until a well-formed client ID is configured", () => {
  const saved = process.env.GOOGLE_CLIENT_ID;
  try {
    delete process.env.GOOGLE_CLIENT_ID; assert.equal(googleClientId(), null);
    process.env.GOOGLE_CLIENT_ID = "not-a-client-id"; assert.equal(googleClientId(), null);
    process.env.GOOGLE_CLIENT_ID = CLIENT; assert.equal(googleClientId(), CLIENT);
  } finally { if (saved === undefined) delete process.env.GOOGLE_CLIENT_ID; else process.env.GOOGLE_CLIENT_ID = saved; }
});
