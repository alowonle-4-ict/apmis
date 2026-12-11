/** Same-origin by default (proxied by src/proxy.ts). Set NEXT_PUBLIC_API_URL only when web and API share a parent domain. */
export const API_URL = process.env.NEXT_PUBLIC_API_URL?.trim() || "/api/v1";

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

export class ApiError extends Error {
  constructor(message: string, readonly status: number, readonly body: unknown) { super(message); this.name = "ApiError"; }
  /** Machine-readable error code sent by the API, if any. */
  get code(): string | undefined { return typeof this.body === "object" && this.body !== null && "code" in this.body ? String(this.body.code) : undefined; }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isForm = typeof FormData !== "undefined" && init.body instanceof FormData;
  const request = () => fetch(`${API_URL}${path}`, { ...init, credentials: "include", cache: "no-store", headers: isForm ? init.headers : { "Content-Type": "application/json", ...init.headers } });
  let response = await request();
  if (response.status === 401 && !path.startsWith("/auth/")) {
    const refreshed = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include", cache: "no-store" });
    if (refreshed.ok) response = await request();
  }
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const message = typeof body === "object" && body !== null && "message" in body
      ? Array.isArray(body.message) ? body.message.join(" ") : String(body.message)
      : "The request could not be completed.";
    throw new ApiError(message, response.status, body);
  }
  return response.json() as Promise<T>;
}

/** Multipart upload; the browser sets the multipart boundary header itself. */
export function apiUpload<T>(path: string, body: FormData): Promise<T> {
  return apiRequest<T>(path, { method: "POST", body });
}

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
