import { createHash, createHmac } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

export interface ObjectStorage {
  readonly name: string;
  put(key: string, body: Buffer, contentType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}

const sha256Hex = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const hmac = (key: string | Buffer, value: string) => createHmac("sha256", key).update(value).digest();
const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9/_.-]{0,299}$/;

export function assertSafeKey(key: string) {
  if (!KEY_PATTERN.test(key) || key.includes("..") || key.includes("//")) throw new Error("Invalid storage key.");
}

export type SigV4Input = {
  method: string;
  host: string;
  /** Already URI-encoded absolute path, e.g. /bucket/a/b.pdf */
  canonicalPath: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  payloadHash: string;
  amzDate: string;
  extraHeaders?: Record<string, string>;
};

/** AWS Signature Version 4 for S3-compatible services. Returns the headers to send. */
export function signS3Request(input: SigV4Input): Record<string, string> {
  const headers: Record<string, string> = { host: input.host, "x-amz-content-sha256": input.payloadHash, "x-amz-date": input.amzDate };
  for (const [name, value] of Object.entries(input.extraHeaders ?? {})) headers[name.toLowerCase()] = value.trim();
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map((name) => `${name}:${headers[name]}\n`).join("");
  const signedHeaders = names.join(";");
  const canonicalRequest = [input.method, input.canonicalPath, "", canonicalHeaders, signedHeaders, input.payloadHash].join("\n");
  const dateStamp = input.amzDate.slice(0, 8);
  const scope = `${dateStamp}/${input.region}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", input.amzDate, scope, sha256Hex(canonicalRequest)].join("\n");
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${input.secretAccessKey}`, dateStamp), input.region), "s3"), "aws4_request");
  const signature = createHmac("sha256", signingKey).update(stringToSign).digest("hex");
  const { host: _host, ...sendable } = headers;
  void _host;
  return { ...sendable, authorization: `AWS4-HMAC-SHA256 Credential=${input.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}` };
}

/** Path-style S3-compatible storage (AWS S3, Cloudflare R2, MinIO, etc.) without an SDK dependency. */
export class S3CompatibleStorage implements ObjectStorage {
  readonly name = "s3";
  constructor(private readonly config: { endpoint: string; bucket: string; region: string; accessKeyId: string; secretAccessKey: string }) {}

  private async send(method: "PUT" | "GET" | "DELETE", key: string, body?: Buffer, contentType?: string) {
    assertSafeKey(key);
    const endpoint = new URL(this.config.endpoint);
    const basePath = endpoint.pathname.replace(/\/$/, "");
    const canonicalPath = `${basePath}/${encodeURIComponent(this.config.bucket)}/${key.split("/").map(encodeURIComponent).join("/")}`;
    const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
    const headers = signS3Request({
      method, host: endpoint.host, canonicalPath, region: this.config.region, accessKeyId: this.config.accessKeyId, secretAccessKey: this.config.secretAccessKey,
      payloadHash: sha256Hex(body ?? ""), amzDate, extraHeaders: contentType ? { "content-type": contentType } : undefined
    });
    const response = await fetch(`${endpoint.origin}${canonicalPath}`, { method, headers, body: body ? new Uint8Array(body) : undefined });
    if (!response.ok && !(method === "DELETE" && response.status === 404)) throw new Error(`Object storage ${method} failed with status ${response.status}.`);
    return response;
  }

  async put(key: string, body: Buffer, contentType: string) { await this.send("PUT", key, body, contentType); }
  async get(key: string) { return Buffer.from(await (await this.send("GET", key)).arrayBuffer()); }
  async delete(key: string) { await this.send("DELETE", key); }
}

/** Development-only storage on local disk. Never used in production (serverless disks are ephemeral). */
export class LocalDiskStorage implements ObjectStorage {
  readonly name = "local";
  constructor(private readonly root: string) {}
  private resolve(key: string) {
    assertSafeKey(key);
    const target = path.resolve(this.root, key);
    if (!target.startsWith(path.resolve(this.root) + path.sep)) throw new Error("Invalid storage key.");
    return target;
  }
  async put(key: string, body: Buffer) { const target = this.resolve(key); await mkdir(path.dirname(target), { recursive: true }); await writeFile(target, body, { flag: "wx" }); }
  async get(key: string) { return readFile(this.resolve(key)); }
  async delete(key: string) { await rm(this.resolve(key), { force: true }); }
}

export function createObjectStorage(env: NodeJS.ProcessEnv = process.env): ObjectStorage | null {
  const { OBJECT_STORAGE_ENDPOINT: endpoint, OBJECT_STORAGE_BUCKET: bucket, OBJECT_STORAGE_ACCESS_KEY_ID: accessKeyId, OBJECT_STORAGE_SECRET_ACCESS_KEY: secretAccessKey } = env;
  if (endpoint && bucket && accessKeyId && secretAccessKey) {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" && env.NODE_ENV === "production") throw new Error("OBJECT_STORAGE_ENDPOINT must use HTTPS in production.");
    return new S3CompatibleStorage({ endpoint, bucket, accessKeyId, secretAccessKey, region: env.OBJECT_STORAGE_REGION || "auto" });
  }
  if (env.NODE_ENV === "production") return null;
  return new LocalDiskStorage(path.resolve(env.LOCAL_STORAGE_DIR || path.join(process.cwd(), ".storage")));
}
