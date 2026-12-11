import assert from "node:assert/strict";
import test from "node:test";
import { clientIp } from "../src/client-ip";

const secret = "a-shared-proxy-secret-that-is-long-enough-123";
const request = (headers: Record<string, string>) => ({ ip: "10.0.0.9", headers });

test("trusts the forwarded client IP only with the correct shared secret", () => {
  assert.equal(clientIp(request({ "x-apmis-client-ip": "41.58.1.2", "x-apmis-proxy-secret": secret }), secret), "41.58.1.2");
  assert.equal(clientIp(request({ "x-apmis-client-ip": "2001:db8::1", "x-apmis-proxy-secret": secret }), secret), "2001:db8::1");
});

test("ignores spoofed or malformed forwarding headers", () => {
  assert.equal(clientIp(request({ "x-apmis-client-ip": "41.58.1.2" }), secret), "10.0.0.9");
  assert.equal(clientIp(request({ "x-apmis-client-ip": "41.58.1.2", "x-apmis-proxy-secret": "wrong" }), secret), "10.0.0.9");
  assert.equal(clientIp(request({ "x-apmis-client-ip": "not-an-ip", "x-apmis-proxy-secret": secret }), secret), "10.0.0.9");
  assert.equal(clientIp(request({ "x-apmis-client-ip": "41.58.1.2", "x-apmis-proxy-secret": secret }), undefined), "10.0.0.9");
  assert.equal(clientIp(request({ "x-apmis-client-ip": "41.58.1.2", "x-apmis-proxy-secret": "short" }), "short"), "10.0.0.9");
});
