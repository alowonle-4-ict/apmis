export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export type UserRole = {
  role: string;
  institutionId: string | null;
  institution: { id: string; name: string; slug: string } | null;
};

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string;
  roles: UserRole[];
};

export async function getCurrentUser(): Promise<CurrentUser | null> {
  let response = await fetch(`${API_URL}/auth/me`, { credentials: "include", cache: "no-store" });
  if (response.status === 401) {
    const refreshed = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include", cache: "no-store" });
    if (!refreshed.ok) return null;
    response = await fetch(`${API_URL}/auth/me`, { credentials: "include", cache: "no-store" });
  }
  if (!response.ok) return null;
  const data: unknown = await response.json();
  if (typeof data !== "object" || data === null || !("id" in data) || !("roles" in data)) return null;
  return data as CurrentUser;
}
