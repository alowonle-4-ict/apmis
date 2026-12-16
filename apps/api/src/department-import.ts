/** Pure planning for a bulk faculty + department upload: every row is checked before anything is written. */
export type DepartmentImportRow = { row: number; faculty: string; facultyCode?: string; name: string; code: string };
export type ImportFaculty = { id: string; name: string; code: string };
export type ImportDepartment = { name: string; code: string; facultyId: string };
/** A department's faculty: an existing one (id) or one this upload creates (newFacultyCode). */
export type FacultyRef = { facultyId: string; newFacultyCode?: undefined } | { facultyId?: undefined; newFacultyCode: string };
export type DepartmentImportPlan = {
  createFaculties: Array<{ row: number; name: string; code: string }>;
  create: Array<{ row: number; facultyName: string; name: string; code: string } & FacultyRef>;
  existing: Array<{ row: number; name: string; code: string }>;
  errors: Array<{ row: number; message: string }>;
};

const CODE = /^[A-Za-z0-9_-]{2,32}$/;
const key = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
const clean = (value: string) => value.trim().replace(/\s+/g, " ");

export function planDepartmentImport(rows: DepartmentImportRow[], faculties: ImportFaculty[], departments: ImportDepartment[]): DepartmentImportPlan {
  const plan: DepartmentImportPlan = { createFaculties: [], create: [], existing: [], errors: [] };
  const facultyByKey = new Map<string, ImportFaculty>();
  for (const faculty of faculties) { facultyByKey.set(key(faculty.code), faculty); facultyByKey.set(key(faculty.name), faculty); }
  const facultyByCode = new Map(faculties.map((faculty) => [faculty.code.toUpperCase(), faculty]));
  const facultyByName = new Map(faculties.map((faculty) => [key(faculty.name), faculty]));
  const newFaculties = new Map<string, { row: number; name: string }>(); // by code
  const newFacultyNames = new Map<string, string>(); // name key -> code
  const byCode = new Map(departments.map((department) => [department.code.toUpperCase(), department]));
  const byName = new Map(departments.map((department) => [key(department.name), department]));
  const seenCodes = new Map<string, number>();
  const seenNames = new Map<string, number>();

  for (const input of rows) {
    const name = clean(input.name);
    const code = input.code.trim().toUpperCase();
    const facultyText = clean(input.faculty);
    const facultyCode = (input.facultyCode ?? "").trim().toUpperCase();
    const problems: string[] = [];
    if (!facultyText && !facultyCode) problems.push("Faculty is empty.");
    if (name.length < 2 || name.length > 120) problems.push("Department name must be 2–120 characters.");
    if (!CODE.test(code)) problems.push("Department code must be 2–32 letters, numbers, - or _.");
    if (facultyCode && !CODE.test(facultyCode)) problems.push("Faculty code must be 2–32 letters, numbers, - or _.");
    if (problems.length) { plan.errors.push({ row: input.row, message: problems.join(" ") }); continue; }

    // Work out the faculty: existing, already planned in this sheet, or new.
    let ref: FacultyRef | null = null;
    let facultyName = "";
    const existingFaculty = facultyCode ? facultyByCode.get(facultyCode) : facultyByKey.get(key(facultyText));
    if (existingFaculty) {
      if (facultyCode && facultyText && key(facultyText) !== key(existingFaculty.name) && key(facultyText) !== key(existingFaculty.code)) {
        plan.errors.push({ row: input.row, message: `Faculty code ${facultyCode} already belongs to "${existingFaculty.name}", not "${facultyText}".` }); continue;
      }
      ref = { facultyId: existingFaculty.id }; facultyName = existingFaculty.name;
    } else if (facultyCode && newFaculties.has(facultyCode)) {
      const planned = newFaculties.get(facultyCode)!;
      if (facultyText && key(facultyText) !== key(planned.name)) { plan.errors.push({ row: input.row, message: `Faculty code ${facultyCode} is used for "${planned.name}" on row ${planned.row}, but "${facultyText}" here.` }); continue; }
      ref = { newFacultyCode: facultyCode }; facultyName = planned.name;
    } else if (!facultyCode && newFacultyNames.has(key(facultyText))) {
      const plannedCode = newFacultyNames.get(key(facultyText))!;
      ref = { newFacultyCode: plannedCode }; facultyName = newFaculties.get(plannedCode)!.name;
    } else if (facultyCode && facultyText) {
      if (facultyText.length < 2 || facultyText.length > 120) { plan.errors.push({ row: input.row, message: "Faculty name must be 2–120 characters." }); continue; }
      const nameTaken = facultyByName.get(key(facultyText));
      if (nameTaken) { plan.errors.push({ row: input.row, message: `A faculty called "${nameTaken.name}" already exists with code ${nameTaken.code}.` }); continue; }
      if (newFacultyNames.has(key(facultyText))) { plan.errors.push({ row: input.row, message: `Faculty "${facultyText}" is given two different codes in this sheet.` }); continue; }
      newFaculties.set(facultyCode, { row: input.row, name: facultyText });
      newFacultyNames.set(key(facultyText), facultyCode);
      plan.createFaculties.push({ row: input.row, name: facultyText, code: facultyCode });
      ref = { newFacultyCode: facultyCode }; facultyName = facultyText;
    } else {
      plan.errors.push({ row: input.row, message: facultyCode
        ? `No faculty with code ${facultyCode}. Add its name in the Faculty column to create it.`
        : `No faculty called "${facultyText}". Add a Faculty code on this row to create it, or use an existing faculty's exact name or code.` });
      continue;
    }

    const sameCode = byCode.get(code);
    const sameName = byName.get(key(name));
    if (sameCode && ref.facultyId && key(sameCode.name) === key(name) && sameCode.facultyId === ref.facultyId) { plan.existing.push({ row: input.row, name, code }); continue; }
    if (sameCode) { plan.errors.push({ row: input.row, message: `Department code ${code} is already used by "${sameCode.name}".` }); continue; }
    if (sameName) { plan.errors.push({ row: input.row, message: `A department called "${sameName.name}" already exists with code ${sameName.code}.` }); continue; }
    const earlierCode = seenCodes.get(code);
    if (earlierCode) { plan.errors.push({ row: input.row, message: `Department code ${code} is repeated (also on row ${earlierCode}).` }); continue; }
    const earlierName = seenNames.get(key(name));
    if (earlierName) { plan.errors.push({ row: input.row, message: `"${name}" is repeated (also on row ${earlierName}).` }); continue; }
    seenCodes.set(code, input.row); seenNames.set(key(name), input.row);
    plan.create.push({ row: input.row, facultyName, name, code, ...ref });
  }

  // A new faculty whose only rows all failed should not be created on its own.
  const used = new Set(plan.create.flatMap((item) => item.newFacultyCode ? [item.newFacultyCode] : []));
  plan.createFaculties = plan.createFaculties.filter((faculty) => used.has(faculty.code));
  return plan;
}
