/** Google sign-in for existing APMIS accounts (no self-registration). */
export type GoogleIdentity = { email: string; subject: string };

export function googleClientId(): string | null {
  const value = process.env.GOOGLE_CLIENT_ID?.trim();
  return value && /^[0-9]+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(value) ? value : null;
}

type TokenInfo = { aud?: string; azp?: string; email?: string; email_verified?: string | boolean; expires_in?: string | number; sub?: string; scope?: string };

/** Pure check of Google's tokeninfo response; exported for tests. */
export function checkTokenInfo(info: TokenInfo, clientId: string): GoogleIdentity | string {
  if (info.aud !== clientId && info.azp !== clientId) return "This Google sign-in was not issued for APMIS.";
  if (!(Number(info.expires_in) > 0)) return "The Google sign-in has expired. Try again.";
  if (!info.email || !(info.email_verified === true || info.email_verified === "true")) return "Your Google account email is not verified.";
  if (!info.scope?.split(" ").some((scope) => scope === "email" || scope.endsWith("/userinfo.email"))) return "APMIS needs permission to read your Google email address.";
  return { email: info.email.trim().toLowerCase(), subject: info.sub ?? "" };
}

/** Ask Google to validate an OAuth access token obtained by the browser's Google popup. */
export async function verifyGoogleAccessToken(accessToken: string, clientId: string, fetcher: typeof fetch = fetch): Promise<GoogleIdentity | string> {
  const response = await fetcher("https://oauth2.googleapis.com/tokeninfo", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ access_token: accessToken }),
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) return "Google could not confirm this sign-in. Try again.";
  return checkTokenInfo(await response.json() as TokenInfo, clientId);
}
