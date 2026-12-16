"use client";

import { useRef, useState } from "react";
import { apiRequest } from "@/lib/api";

type Plan = { code: string; name: string; active: boolean };
export type InstitutionRow = { row: number; name: string; slug?: string; country?: string; currency?: string; plan?: string; adminEmail?: string; status?: string };
type Created = { row: number; name: string; slug: string; status: string; adminEmail: string | null; invitationUrl: string | null; adminAssigned: boolean; invitationExpiresAt: string | null };
type Result = {
  toCreate: number; alreadyExist: number; errors: Array<{ row: number; message: string }>;
  preview: Array<{ row: number; name: string; slug: string; plan: string; status: string; adminEmail: string | null }>;
  created: Created[];
};

const MAX_ROWS = 200;
const text = (value: unknown) => value === null || value === undefined ? "" : String(value).trim();
const COLUMNS: Array<[keyof Omit<InstitutionRow, "row">, (header: string) => boolean]> = [
  ["slug", (header) => header.includes("short") || header.includes("slug")],
  ["adminEmail", (header) => header.includes("email") || header.includes("admin")],
  ["name", (header) => (header.includes("institution") && header.includes("name")) || header === "name" || header === "institution"],
  ["country", (header) => header.includes("country")],
  ["currency", (header) => header.includes("currency")],
  ["plan", (header) => header.includes("plan")],
  ["status", (header) => header.includes("status")]
];

/** Finds the columns from the heading row (any order, below an optional title). Only the institution name is required. */
export function institutionRowsFromSheet(sheet: unknown[][]): { rows: InstitutionRow[]; problem?: string } {
  if (!sheet.some((row) => row.some((cell) => text(cell)))) return { rows: [], problem: "The sheet is empty." };
  const columnsOf = (row: unknown[]) => {
    const headers = row.map((cell) => text(cell).toLowerCase());
    const found = new Map<keyof Omit<InstitutionRow, "row">, number>();
    for (const [field, matches] of COLUMNS) {
      const index = headers.findIndex((header, position) => header && matches(header) && ![...found.values()].includes(position));
      if (index >= 0) found.set(field, index);
    }
    return found.has("name") ? found : null;
  };
  const headerIndex = sheet.slice(0, 20).findIndex((row) => columnsOf(row));
  if (headerIndex < 0) return { rows: [], problem: "Could not find an Institution name heading. Download the template to see the layout." };
  const columns = columnsOf(sheet[headerIndex])!;
  const rows = sheet.slice(headerIndex + 1).flatMap((cells, offset) => {
    const row: InstitutionRow = { row: headerIndex + offset + 2, name: "" };
    for (const [field, index] of columns) { const value = text(cells[index]); if (value) row[field] = value; }
    return Object.keys(row).length > 2 || row.name ? [row] : [];
  });
  if (!rows.length) return { rows, problem: "No institution rows were found under the headings." };
  if (rows.length > MAX_ROWS) return { rows: [], problem: `The sheet has ${rows.length} institutions. Upload at most ${MAX_ROWS} at a time.` };
  return { rows };
}

export function InstitutionImport({ plans, onImported }: { plans: Plan[]; onImported: (message: string) => Promise<void> }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<InstitutionRow[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [created, setCreated] = useState<Created[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  function reset() { setRows([]); setResult(null); setFileName(""); if (fileInput.current) fileInput.current.value = ""; }
  const bold = (value: string) => ({ value, fontWeight: "bold" as const, backgroundColor: "#E8EEF8" });

  async function downloadTemplate() {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    const active = plans.filter((plan) => plan.active);
    const example = active.find((plan) => plan.code === "pilot") ?? active[0];
    await writeXlsxFile([
      { sheet: "Institutions", columns: [{ width: 40 }, { width: 18 }, { width: 10 }, { width: 10 }, { width: 18 }, { width: 32 }, { width: 12 }], data: [
        [bold("Institution name"), bold("Short name"), bold("Country"), bold("Currency"), bold("Plan"), bold("Administrator email"), bold("Status")],
        ["University of Example", "uni-example", "NG", "NGN", example?.name ?? "Pilot", "registrar@example.edu.ng", "Active"],
        ["Example Polytechnic", "", "NG", "NGN", "", "", "Pending"]
      ] },
      { sheet: "Notes", columns: [{ width: 24 }, { width: 90 }], data: [
        [bold("Column"), bold("What to enter")],
        ["Institution name", "Required. The full official name."],
        ["Short name", "Optional. Lower-case letters, numbers and hyphens. Made from the name when left empty."],
        ["Country / Currency", "Optional. 2-letter country (NG) and 3-letter currency (NGN). Default NG and NGN."],
        ["Plan", "Optional. An active plan's name or code (see the Plans sheet). Default: the pilot plan."],
        ["Administrator email", "Optional. Gets a one-time invitation link, or the role straight away if they already have an account."],
        ["Status", "Optional. Active or Pending. Default: Active when an administrator email is given, otherwise Pending."]
      ] },
      { sheet: "Plans", columns: [{ width: 30 }, { width: 18 }], data: [[bold("Plan name"), bold("Plan code")], ...active.map((plan) => [plan.name, plan.code])] }
    ]).toFile("apmis-institutions-template.xlsx");
  }

  async function downloadLinks(list: Created[]) {
    const { default: writeXlsxFile } = await import("write-excel-file/browser");
    await writeXlsxFile([
      [bold("Institution"), bold("Short name"), bold("Administrator email"), bold("Invitation link"), bold("Link expires")],
      ...list.filter((item) => item.adminEmail).map((item) => [item.name, item.slug, item.adminEmail, item.invitationUrl ?? "Already has an account: administrator role added", item.invitationExpiresAt ? new Date(item.invitationExpiresAt).toLocaleString() : ""])
    ], { sheet: "Administrator invitations", columns: [{ width: 40 }, { width: 18 }, { width: 32 }, { width: 90 }, { width: 22 }] }).toFile("apmis-admin-invitations.xlsx");
  }

  async function check(file: File) {
    setError(""); setResult(null); setRows([]); setCreated(null); setFileName(file.name);
    if (!/\.xlsx$/i.test(file.name)) { setError("Choose an Excel .xlsx file. In Excel, use File › Save As › Excel Workbook (.xlsx)."); return; }
    if (file.size > 5 * 1024 * 1024) { setError("That file is larger than 5 MB. Upload a smaller sheet."); return; }
    setBusy(true);
    try {
      const { readSheet } = await import("read-excel-file/browser");
      const parsed = institutionRowsFromSheet(await readSheet(file) as unknown[][]);
      if (parsed.problem) { setError(parsed.problem); return; }
      setRows(parsed.rows);
      setResult(await apiRequest<Result>("/admin/institutions/bulk", { method: "POST", body: JSON.stringify({ rows: parsed.rows, dryRun: true }) }));
    } catch (cause) {
      setError(cause instanceof Error && cause.name !== "Error" ? "This file could not be read as an Excel workbook." : cause instanceof Error ? cause.message : "The sheet could not be checked.");
    } finally { setBusy(false); }
  }

  async function runImport() {
    setBusy(true); setError("");
    try {
      const done = await apiRequest<Result>("/admin/institutions/bulk", { method: "POST", body: JSON.stringify({ rows }) });
      if (done.errors.length) { setResult(done); return; }
      reset(); setCreated(done.created);
      await onImported(`${done.created.length} institution${done.created.length === 1 ? "" : "s"} registered from the sheet${done.alreadyExist ? `; ${done.alreadyExist} already existed and were skipped` : ""}.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "The import could not be completed."); }
    finally { setBusy(false); }
  }

  const invited = created?.filter((item) => item.invitationUrl) ?? [];
  const assigned = created?.filter((item) => item.adminAssigned) ?? [];

  return <article className="panel"><div className="panel-head"><div><h2 className="panel-title">Upload institutions from Excel</h2><p className="panel-subtitle">Register many institutions at once, each with a trial plan and, optionally, an administrator invitation.</p></div><button type="button" className="link-button" onClick={() => void downloadTemplate()}>Download template</button></div>
    <div className="bulk-import">
      <label className={`bulk-drop${busy ? " is-busy" : ""}`}>
        <input ref={fileInput} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; if (file) void check(file); }} />
        <span>{busy && !result ? "Checking the sheet…" : fileName || "Choose an .xlsx file"}</span>
      </label>
      {error && <div className="form-error" role="alert">{error}</div>}
      {result && <div className="bulk-result" role="status">
        <div className="bulk-counts">
          <span className="badge green">{result.toCreate} to register</span>
          {result.alreadyExist > 0 && <span className="badge">{result.alreadyExist} already exist</span>}
          {result.errors.length > 0 && <span className="badge amber">{result.errors.length} to fix</span>}
        </div>
        {result.errors.length > 0 ? <>
          <p className="bulk-hint">Fix these rows in the sheet and upload it again. Nothing has been registered.</p>
          <ul className="bulk-errors">{result.errors.slice(0, 30).map((item) => <li key={item.row}><strong>Row {item.row}</strong> {item.message}</li>)}{result.errors.length > 30 && <li>…and {result.errors.length - 30} more.</li>}</ul>
        </> : result.toCreate > 0 ? <>
          <ul className="bulk-preview">{result.preview.map((item) => <li key={item.row}><strong>{item.name}</strong><span>{item.slug} · {item.plan} · {item.status === "ACTIVE" ? "Active" : "Pending"}{item.adminEmail ? ` · admin ${item.adminEmail}` : ""}</span></li>)}{result.toCreate > result.preview.length && <li><span>…and {result.toCreate - result.preview.length} more</span></li>}</ul>
          <div className="bulk-actions"><button type="button" className="small-button" disabled={busy} onClick={() => void runImport()}>{busy ? "Registering…" : `Register ${result.toCreate} institution${result.toCreate === 1 ? "" : "s"}`}</button><button type="button" className="link-button" disabled={busy} onClick={reset}>Cancel</button></div>
        </> : <p className="bulk-hint">Every institution in this sheet already exists. Nothing to register.</p>}
      </div>}
      {created && (invited.length > 0 || assigned.length > 0) && <div className="invite-link-box bulk-links">
        <div><strong>Administrator invitations</strong><p>{invited.length} one-time link{invited.length === 1 ? "" : "s"} created{assigned.length ? `; ${assigned.length} existing account${assigned.length === 1 ? " was" : "s were"} made administrator straight away` : ""}. Email delivery is not configured, so send each link through a secure channel. Links expire in 72 hours and are shown only now.</p></div>
        <div className="bulk-actions"><button type="button" className="small-button" onClick={() => void downloadLinks(created)}>Download links (.xlsx)</button><button type="button" className="link-button" onClick={() => setCreated(null)}>I&apos;ve saved them</button></div>
        <ul className="bulk-preview">{created.filter((item) => item.adminEmail).slice(0, 20).map((item) => <li key={item.row}><strong>{item.name}</strong><span>{item.adminEmail} · {item.invitationUrl ? "link ready" : "role added"}</span></li>)}</ul>
      </div>}
    </div>
  </article>;
}
