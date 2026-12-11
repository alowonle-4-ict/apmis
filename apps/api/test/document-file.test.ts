import assert from "node:assert/strict";
import test from "node:test";
import { contentDisposition, detectDocumentType, MAX_DOCUMENT_BYTES, safeFileName, validateDocumentFile } from "../src/storage/document-file";

const pdf = Buffer.from("%PDF-1.7\n%âãÏÓ\n1 0 obj\n<<>>\nendobj\n");
const docx = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("....[Content_Types].xml....word/document.xml....")]);
const file = (buffer: Buffer, originalname = "chapter.pdf", mimetype = "application/pdf") => ({ buffer, originalname, mimetype, size: buffer.length });

test("detects PDF and DOCX from content, not the declared type", () => {
  assert.equal(detectDocumentType(pdf)?.extension, "pdf");
  assert.equal(detectDocumentType(docx)?.extension, "docx");
  assert.equal(detectDocumentType(Buffer.from("<html><script>alert(1)</script>")), null);
  assert.equal(detectDocumentType(Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.from("xl/workbook.xml")])), null);
});

test("rejects disguised, empty and oversized uploads", () => {
  assert.throws(() => validateDocumentFile(file(Buffer.from("MZ executable"), "thesis.pdf")), /Only PDF and Word/);
  assert.throws(() => validateDocumentFile(undefined), /Attach/);
  assert.throws(() => validateDocumentFile(file(Buffer.alloc(0))), /Attach/);
  const big = Buffer.concat([pdf, Buffer.alloc(MAX_DOCUMENT_BYTES)]);
  assert.throws(() => validateDocumentFile(file(big)), /4 MB/);
});

test("file names are sanitised and take the detected extension", () => {
  assert.equal(validateDocumentFile(file(pdf, "Chapter 1.docx")).fileName, "Chapter 1.pdf");
  assert.equal(safeFileName("../../etc/passwd", "pdf"), "passwd.pdf");
  assert.equal(safeFileName("C:\\Users\\x\\Résumé<script>.docx", "docx"), "Résumé_script_.docx");
  assert.equal(safeFileName("", "pdf"), "document.pdf");
});

test("content disposition is always an attachment with a safe ASCII fallback", () => {
  assert.equal(contentDisposition('Ré"sumé.pdf'), `attachment; filename="R__sum_.pdf"; filename*=UTF-8''R%C3%A9%22sum%C3%A9.pdf`);
});
