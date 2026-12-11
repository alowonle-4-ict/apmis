export const MAX_DOCUMENT_BYTES = 4 * 1024 * 1024; // Vercel functions accept request bodies up to 4.5 MB.

export type UploadedFileLike = { originalname: string; mimetype: string; size: number; buffer: Buffer };
export type ValidatedDocumentFile = { fileName: string; contentType: string; extension: "pdf" | "docx"; buffer: Buffer };

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Detect the real type from file contents; the browser-supplied MIME type and extension are not trusted. */
export function detectDocumentType(buffer: Buffer): { contentType: string; extension: "pdf" | "docx" } | null {
  if (buffer.length >= 5 && buffer.subarray(0, 5).toString("latin1") === "%PDF-") return { contentType: "application/pdf", extension: "pdf" };
  const isZip = buffer.length >= 4 && buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04;
  if (isZip && buffer.includes("word/document.xml") && buffer.includes("[Content_Types].xml")) return { contentType: DOCX_TYPE, extension: "docx" };
  return null;
}

export function safeFileName(original: string, extension: string): string {
  const base = original.split(/[\\/]/).pop() ?? "";
  const cleaned = base.replace(/\.[^.]*$/, "").normalize("NFKC").replace(/[^\p{L}\p{N} ._()-]+/gu, "_").replace(/\s+/g, " ").trim().slice(0, 200);
  return `${cleaned || "document"}.${extension}`;
}

export function validateDocumentFile(file: UploadedFileLike | undefined): ValidatedDocumentFile {
  if (!file || !file.buffer?.length) throw new Error("Attach a PDF or Word (.docx) file.");
  if (file.size > MAX_DOCUMENT_BYTES || file.buffer.length > MAX_DOCUMENT_BYTES) throw new Error("Files must be 4 MB or smaller.");
  const detected = detectDocumentType(file.buffer);
  if (!detected) throw new Error("Only PDF and Word (.docx) files are accepted.");
  return { ...detected, fileName: safeFileName(file.originalname, detected.extension), buffer: file.buffer };
}

export function contentDisposition(fileName: string): string {
  const ascii = fileName.replace(/[^\x20-\x7e]|["\\]/g, "_");
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
