/** Pure planning for a bulk institution upload (super admin): every row is checked before anything is written. */
export type InstitutionImportRow = { row: number; name: string; slug?: string; country?: string; currency?: string; plan?: string; adminEmail?: string; status?: string };
export type ImportPlan = { id: string; code: string; name: string; active: boolean };
export type ExistingInstitution = { name: string; slug: string };
export type PlannedInstitution = { row: number; name: string; slug: string; country: string; currency: string; planId: string; planName: string; status: "ACTIVE" | "PENDING"; adminEmail: string | null };
export type InstitutionImportPlan = {
  create: PlannedInstitution[];
  existing: Array<{ row: number; name: string; slug: string }>;
  errors: Array<{ row: number; message: string }>;
};

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const key = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();

export function slugFromName(name: string) {
  return name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 70).replace(/-+$/, "");
}

/**
 * @param accounts status of existing accounts by lower-case email (only emails in the sheet are needed)
 */
export function planInstitutionImport(rows: InstitutionImportRow[], plans: ImportPlan[], institutions: ExistingInstitution[], accounts: Map<string, string>): InstitutionImportPlan {
  const plan: InstitutionImportPlan = { create: [], existing: [], errors: [] };
  const activePlans = plans.filter((item) => item.active);
  const planByKey = new Map<string, ImportPlan>();
  for (const item of activePlans) { planByKey.set(key(item.code), item); planByKey.set(key(item.name), item); }
  const defaultPlan = activePlans.find((item) => item.code === "pilot") ?? null;
  const bySlug = new Map(institutions.map((institution) => [institution.slug, institution]));
  const byName = new Map(institutions.map((institution) => [key(institution.name), institution]));
  const seenSlugs = new Map<string, number>();
  const seenNames = new Map<string, number>();

  for (const input of rows) {
    const name = input.name.trim().replace(/\s+/g, " ");
    const givenSlug = (input.slug ?? "").trim().toLowerCase();
    const slug = givenSlug || slugFromName(name);
    const country = (input.country ?? "").trim().toUpperCase() || "NG";
    const currency = (input.currency ?? "").trim().toUpperCase() || "NGN";
    const planText = (input.plan ?? "").trim();
    const adminEmail = (input.adminEmail ?? "").trim().toLowerCase() || null;
    const statusText = key(input.status ?? "");
    const problems: string[] = [];

    if (name.length < 2 || name.length > 160) problems.push("Institution name must be 2–160 characters.");
    if (!slug || !SLUG.test(slug) || slug.length > 70) problems.push(givenSlug ? "Short name must be lower-case letters, numbers and single hyphens (e.g. nsuk or uni-abuja), at most 70 characters." : "Add a short name: one could not be made from the institution name.");
    if (!/^[A-Z]{2}$/.test(country)) problems.push("Country must be a 2-letter code such as NG or GH.");
    if (!/^[A-Z]{3}$/.test(currency)) problems.push("Currency must be a 3-letter code such as NGN or USD.");
    const chosenPlan = planText ? planByKey.get(key(planText)) : defaultPlan;
    if (!chosenPlan) problems.push(planText ? `No active plan called "${planText}". Use a plan's name or code.` : "No plan given and there is no active \"pilot\" plan to default to.");
    if (adminEmail && (adminEmail.length > 254 || !EMAIL.test(adminEmail))) problems.push(`"${input.adminEmail}" is not a valid email address.`);
    let status: "ACTIVE" | "PENDING" = adminEmail ? "ACTIVE" : "PENDING";
    if (statusText === "active") status = "ACTIVE";
    else if (statusText === "pending") status = "PENDING";
    else if (statusText) problems.push("Status must be Active or Pending (or left empty).");
    if (adminEmail && status === "PENDING") problems.push("An administrator can only be invited to an Active institution. Set Status to Active or leave the email empty.");
    const accountStatus = adminEmail ? accounts.get(adminEmail) : undefined;
    if (accountStatus && accountStatus !== "ACTIVE") problems.push(`The account ${adminEmail} is not active, so it cannot be made an administrator.`);
    if (problems.length) { plan.errors.push({ row: input.row, message: problems.join(" ") }); continue; }

    const sameSlug = bySlug.get(slug);
    if (sameSlug && key(sameSlug.name) === key(name)) { plan.existing.push({ row: input.row, name, slug }); continue; }
    if (sameSlug) { plan.errors.push({ row: input.row, message: `Short name "${slug}" is already used by "${sameSlug.name}".${givenSlug ? "" : " Add a different short name on this row."}` }); continue; }
    const sameName = byName.get(key(name));
    if (sameName) { plan.errors.push({ row: input.row, message: `"${sameName.name}" is already registered with short name "${sameName.slug}".` }); continue; }
    const earlierSlug = seenSlugs.get(slug);
    if (earlierSlug) { plan.errors.push({ row: input.row, message: `Short name "${slug}" is repeated (also on row ${earlierSlug}).` }); continue; }
    const earlierName = seenNames.get(key(name));
    if (earlierName) { plan.errors.push({ row: input.row, message: `"${name}" is repeated (also on row ${earlierName}).` }); continue; }
    seenSlugs.set(slug, input.row); seenNames.set(key(name), input.row);
    plan.create.push({ row: input.row, name, slug, country, currency, planId: chosenPlan!.id, planName: chosenPlan!.name, status, adminEmail });
  }
  return plan;
}
