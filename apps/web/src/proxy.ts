import { NextResponse, type NextRequest } from "next/server";

/**
 * Same-origin API proxy. The browser calls /api/v1/* on the web app's own domain, so session
 * cookies are first-party even on *.vercel.app. Requests are forwarded to API_PROXY_TARGET with
 * the caller's IP in a header the API trusts only when API_PROXY_SECRET matches.
 */
const HOP_BY_HOP = ["connection", "keep-alive", "proxy-authorization", "te", "trailer", "transfer-encoding", "upgrade", "host"];

export function proxy(request: NextRequest) {
  const target = process.env.API_PROXY_TARGET?.trim();
  if (!target) return NextResponse.next();
  const secret = process.env.API_PROXY_SECRET?.trim();

  const destination = new URL(`${request.nextUrl.pathname}${request.nextUrl.search}`, target);
  const headers = new Headers(request.headers);
  for (const name of HOP_BY_HOP) headers.delete(name);
  headers.delete("x-apmis-client-ip");
  headers.delete("x-apmis-proxy-secret");
  // On Vercel the first x-forwarded-for entry is set by the platform edge, not the client.
  const clientIp = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (secret && clientIp) {
    headers.set("x-apmis-client-ip", clientIp);
    headers.set("x-apmis-proxy-secret", secret);
  }
  return NextResponse.rewrite(destination, { request: { headers } });
}

export const config = { matcher: "/api/v1/:path*" };
