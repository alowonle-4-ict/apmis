"use client";

import { useRef, useState } from "react";
import { apiRequest } from "@/lib/api";

type Faculty = { name: string; code: string };
type Row = { row: number; faculty: string; name: string; code: string };
type Result = { toCreate: number; alreadyExist: number; created: number; errors: Array<{ row: number; message: string }>; preview: Array<{ row: number; name: string; code: string; faculty: string }> };

const MAX_ROWS = 500;
const text = (value: unknown) => value === null || value === undefined ? "" : value instanceof Date ? value.toISOString().slice(0, 10) : String(value).trim();

/** Finds the faculty, department name and code columns from the header row, in any order. */
export function rowsFromSheet(sheet: unknown[][]): { rows: Row[]; problem?: string } {
  if (!sheet.some((row) => row.some((cell) => text(cell)))) return { rows: [], problem: "The sheet is empty." };
  const columnsOf = (row: unknown[]) => {
    const headers = row.map((cell) => text(cell).toLowerCase());
    const faculty = headers.findIndex((header) => header.includes("faculty"));
    const code = headers.findIndex((header) => header.includes("code") && !header.includes("faculty"));
    const name = headers.findIndex((header, index) => index !== faculty && index !== code && (header.includes("department") || header === "name"));
    return faculty >= 0 && code >= 0 && name >= 0 ? { faculty, code, name } : null;
  };
  // Allow a title or notes above the headings.
  const headerIndex = sheet.slice(0, 20).findIndex((row) => columnsOf(row));
  if (headerIndex < 0) return { rows: [], problem: "Could not find the headings Faculty, Department name and Department code. Download the template to see the layout." };
  const { faculty, code, name } = columnsOf(sheet[headerIndex])!;
  const rows = sheet.slice(headerIndex + 1).flatMap((cells, offset) => {
    const row = { row: headerIndex + offset + 2, faculty: text(cells[faculty]), name: text(cells[name]), code: text(cells[code]) };
    return row.faculty || row.name || row.code ? [row] : [];
  });
  if (!rows.length) return { rows, problem: "No department rows were found under the headings." };
  if (rows.length > MAX_ROWS) return { rows: [], problem: `The sheet has ${rows.length} departments. Upload at most ${MAX_ROWS} at a time.` };
  return { rows };
}

export function DepartmentImport({ institutionId, faculties, onImported }: { institutionId: string; faculties: Faculty[]; onImported: (message: string) => Promise<void> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<Row[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() { setRows([]); setResult(null); setFileName(""); if (fileInput.current) fileInput.current.value = ""; }

  async function downloadTemplate() {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const bold = (value: string) => ({ value, fontWeight: "bold" as const, backgroundColor: "#E8EEF8" });
    const example = faculties[0] ?? { name: "Faculty of Science", code: "SCI" };
    await writeXlsxFile([
      { sheet: "Departments", columns: [{ width: 34 }, { width: 40 }, { width: 20 }], data: [[bold("Faculty"), bold("Department name"), bold("Department code")], [example.name, "Computer Science", "CSC"], [example.code, "Mathematics", "MTH"]] },
      { sheet: "Faculties (reference)", columns: [{ width: 40 }, { width: 16 }], data: [[bold("Faculty name"), bold("Faculty code")], ...faculties.map((faculty) => [faculty.name, faculty.code])] }
    ]).toFile("apmis-departments-template.xlsx");
  }

  async function check(file: File) {
    setError(""); setResult(null); setRows([]); setFileName(file.name);
    if (!/\.xlsx$/i.test(file.name)) { setError("Choose an Excel .xlsx file. In Excel, use File › Save As › Excel Workbook (.xlsx)."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("That file is larger than 5 MB. Upload a smaller sheet."); return; }
    setBusy(true);
    try {
      const { readSheet } = await import("read-excel-file/browser");
      const parsed = rowsFromSheet(await readSheet(file) as unknown[][]);
      if (parsed.problem) { setError(parsed.problem); return; }
      setRows(parsed.rows);
      setResult(await apiRequest<Result>(`/institutions/${institutionId}/departments/bulk`, { method: "POST", body: JSON.stringify({ rows: parsed.rows, dryRun: true }) }));
    } catch (cause) {
      setError(cause instanceof Error && cause.name !== "Error" ? "This file could not be read as an Excel workbook." : cause instanceof Error ? cause.message : "The sheet could not be checked.");
    } finally { setBusy(false); }
  }

  async function runImport() {
    setBusy(true); setError("");
    try {
      const done = await apiRequest<Result>(`/institutions/${institutionId}/departments/bulk`, { method: "POST", body: JSON.stringify({ rows }) });
      if (done.errors.length) { setResult(done); return; }
      reset();
      await onImported(`${done.created} department${done.created === 1 ? "" : "s"} added from the sheet${done.alreadyExist ? `; ${done.alreadyExist} already existed and were skipped` : ""}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The import could not be completed."); }
    finally { setBusy(false); }
  }

  return <div className="bulk-import">
    <div className="bulk-import-head">
      <div><strong>Upload from Excel</strong><span>One department per row: faculty (name or code), department name, department code.</span></div>
      <button type="button" className="link-button" onClick={() => void downloadTemplate()}>Download template</button>
    </div>
    <label className={`bulk-drop${busy ? " is-busy" : ""}`}>
      <input ref={fileInput} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy || !faculties.length} onChange={(event) => { const file = event.target.files?.[0]; if (file) void check(file); }} />
      <span>{!faculties.length ? "Add a faculty first" : busy && !result ? "Checking the sheet…" : fileName || "Choose an .xlsx file"}</span>
    </label>
    {error && <div className="form-error" role="alert">{error}</div>}
    {result && <div className="bulk-result" role="status">
      <div className="bulk-counts">
        <span className="badge green">{result.toCreate} to add</span>
        {result.alreadyExist > 0 && <span className="badge">{result.alreadyExist} already exist</span>}
        {result.errors.length > 0 && <span className="badge amber">{result.errors.length} to fix</span>}
      </div>
      {result.errors.length > 0 ? <>
        <p className="bulk-hint">Fix these rows in the sheet and upload it again. Nothing has been added.</p>
        <ul className="bulk-errors">{result.errors.slice(0, 30).map((item) => <li key={item.row}><strong>Row {item.row}</strong> {item.message}</li>)}{result.errors.length > 30 && <li>…and {result.errors.length - 30} more.</li>}</ul>
      </> : result.toCreate > 0 ? <>
        <ul className="bulk-preview">{result.preview.map((item) => <li key={item.row}><strong>{item.name}</strong><span>{item.code} · {item.faculty}</span></li>)}{result.toCreate > result.preview.length && <li><span>…and {result.toCreate - result.preview.length} more</span></li>}</ul>
        <div className="bulk-actions"><button type="button" className="small-button" disabled={busy} onClick={() => void runImport()}>{busy ? "Adding…" : `Add ${result.toCreate} department${result.toCreate === 1 ? "" : "s"}`}</button><button type="button" className="link-button" disabled={busy} onClick={reset}>Cancel</button></div>
      </> : <p className="bulk-hint">Every department in this sheet already exists. Nothing to add.</p>}
    </div>}
  </div>;
}
