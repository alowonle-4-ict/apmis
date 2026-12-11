import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { assertSafeKey, createObjectStorage, LocalDiskStorage, signS3Request } from "../src/storage/object-storage";

test("SigV4 signer matches the AWS S3 documentation example", () => {
  const headers = signS3Request({
    method: "GET", host: "examplebucket.s3.amazonaws.com", canonicalPath: "/test.txt", region: "us-east-1",
    accessKeyId: "AKIAIOSFODNN7EXAMPLE", secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
    payloadHash: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855", amzDate: "20130524T000000Z",
    extraHeaders: { Range: "bytes=0-9" }
  });
  assert.equal(headers.authorization, "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41");
});

test("storage keys reject traversal and odd characters", () => {
  assert.doesNotThrow(() => assertSafeKey("inst/proj/abc-123.pdf"));
  for (const key of ["../etc/passwd", "a/../b", "/abs", "a//b", "a b", ""]) assert.throws(() => assertSafeKey(key));
});

test("production without object storage config refuses to fall back to disk", () => {
  assert.equal(createObjectStorage({ NODE_ENV: "production" }), null);
  assert.equal(createObjectStorage({ NODE_ENV: "development", LOCAL_STORAGE_DIR: tmpdir() })?.name, "local");
  assert.equal(createObjectStorage({ NODE_ENV: "production", OBJECT_STORAGE_ENDPOINT: "https://s3.example.com", OBJECT_STORAGE_BUCKET: "b", OBJECT_STORAGE_ACCESS_KEY_ID: "k", OBJECT_STORAGE_SECRET_ACCESS_KEY: "s" })?.name, "s3");
});

test("local disk storage round-trips and never overwrites", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "apmis-storage-"));
  try {
    const storage = new LocalDiskStorage(root);
    await storage.put("i/p/file.pdf", Buffer.from("hello"));
    assert.equal((await storage.get("i/p/file.pdf")).toString(), "hello");
    await assert.rejects(storage.put("i/p/file.pdf", Buffer.from("again")));
    await storage.delete("i/p/file.pdf");
    await assert.rejects(storage.get("i/p/file.pdf"));
  } finally { await rm(root, { recursive: true, force: true }); }
});
