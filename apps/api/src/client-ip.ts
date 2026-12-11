import { timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { Injectable } from "@nestjs/common";
import { ThrottlerGuard } from "@nestjs/throttler";

type RequestLike = { ip?: string; headers?: Record<string, string | string[] | undefined>; socket?: { remoteAddress?: string } };

function header(request: RequestLike, name: string) {
  const value = request.headers?.[name];
  return Array.isArray(value) ? value[0] : value;
}

/**
 * The caller's IP. When requests arrive through the web app's same-origin proxy, the proxy forwards the
 * browser's IP in `x-apmis-client-ip` together with the shared `API_PROXY_SECRET`; that header is only
 * honoured when the secret matches, so clients cannot spoof it.
 */
export function clientIp(request: RequestLike, secret = process.env.API_PROXY_SECRET?.trim()): string {
  const fallback = request.ip ?? request.socket?.remoteAddress ?? "unknown";
  const sent = header(request, "x-apmis-proxy-secret");
  const forwarded = header(request, "x-apmis-client-ip")?.trim();
  if (!secret || secret.length < 32 || !sent || !forwarded || !isIP(forwarded)) return fallback;
  const expected = Buffer.from(secret);
  const received = Buffer.from(sent);
  return expected.length === received.length && timingSafeEqual(expected, received) ? forwarded : fallback;
}

@Injectable()
export class ClientIpThrottlerGuard extends ThrottlerGuard {
  protected override async getTracker(request: Record<string, unknown>): Promise<string> {
    return clientIp(request as RequestLike);
  }
}
