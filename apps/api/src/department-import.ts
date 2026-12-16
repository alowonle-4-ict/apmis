/** Pure planning for a bulk department upload: every row is checked before anything is written. */
export type DepartmentImportRow = { row: number; faculty: string; name: string; code: string };
export type ImportFaculty = { id: string; name: string; code: string };
export type ImportDepartment = { name: string; code: string; facultyId: string };
export type DepartmentImportPlan = {
  create: Array<{ row: number; facultyId: string; facultyName: string; name: string; code: string }>;
  existing: Array<{ row: number; name: string; code: string }>;
  errors: Array<{ row: number; message: string }>;
};

const CODE = /^[A-Za-z0-9_-]{2,32}$/;
const key = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function planDepartmentImport(rows: DepartmentImportRow[], faculties: ImportFaculty[], departments: ImportDepartment[]): DepartmentImportPlan {
  const plan: DepartmentImportPlan = { create: [], existing: [], errors: [] };
  const facultyByKey = new Map<string, ImportFaculty>();
  for (const faculty of faculties) { facultyByKey.set(key(faculty.code), faculty); facultyByKey.set(key(faculty.name), faculty); }
  const byCode = new Map(departments.map((department) => [department.code.toUpperCase(), department]));
  const byName = new Map(departments.map((department) => [key(department.name), department]));
  const seenCodes = new Map<string, number>();
  const seenNames = new Map<string, number>();

  for (const input of rows) {
    const name = input.name.trim().replace(/\s+/g, " ");
    const code = input.code.trim().toUpperCase();
    const facultyText = input.faculty.trim();
    const problems: string[] = [];
    if (!facultyText) problems.push("Faculty is empty.");
    if (name.length < 2 || name.length > 120) problems.push("Department name must be 2–120 characters.");
    if (!CODE.test(code)) problems.push("Code must be 2–32 letters, numbers, - or _.");
    const faculty = facultyText ? facultyByKey.get(key(facultyText)) : undefined;
    if (facultyText && !faculty) problems.push(`No faculty called "${facultyText}". Add it first, or use its exact name or code.`);
    if (problems.length) { plan.errors.push({ row: input.row, message: problems.join(" ") }); continue; }

    const sameCode = byCode.get(code);
    const sameName = byName.get(key(name));
    if (sameCode && key(sameCode.name) === key(name) && sameCode.facultyId === faculty!.id) { plan.existing.push({ row: input.row, name, code }); continue; }
    if (sameCode) { plan.errors.push({ row: input.row, message: `Code ${code} is already used by "${sameCode.name}".` }); continue; }
    if (sameName) { plan.errors.push({ row: input.row, message: `A department called "${sameName.name}" already exists with code ${sameName.code}.` }); continue; }
    const earlierCode = seenCodes.get(code);
    if (earlierCode) { plan.errors.push({ row: input.row, message: `Code ${code} is repeated (also on row ${earlierCode}).` }); continue; }
    const earlierName = seenNames.get(key(name));
    if (earlierName) { plan.errors.push({ row: input.row, message: `"${name}" is repeated (also on row ${earlierName}).` }); continue; }
    seenCodes.set(code, input.row); seenNames.set(key(name), input.row);
    plan.create.push({ row: input.row, facultyId: faculty!.id, facultyName: faculty!.name, name, code });
  }
  return plan;
}
