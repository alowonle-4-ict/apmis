import { Injectable, ServiceUnavailableException } from "@nestjs/common";
import type { ProviderTransaction } from "./payment-rules";

type PaystackEnvelope<T> = { status: boolean; message: string; data: T };

/** Minimal Paystack REST client (server-side only; the secret key never reaches the browser). */
@Injectable()
export class PaystackClient {
  private readonly baseUrl = "https://api.paystack.co";

  get secretKey(): string | null {
    const key = process.env.PAYSTACK_SECRET_KEY?.trim();
    return key && /^sk_(test|live)_[A-Za-z0-9]+$/.test(key) ? key : null;
  }

  get configured() { return this.secretKey !== null; }

  private requireKey() {
    const key = this.secretKey;
    if (!key) throw new ServiceUnavailableException("Online payments are not configured. Set PAYSTACK_SECRET_KEY.");
    if (process.env.NODE_ENV !== "production" && key.startsWith("sk_live_")) throw new ServiceUnavailableException("Refusing to use a live Paystack key outside production.");
    return key;
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const response = await fetch(`${this.baseUrl}${path}`, { ...init, headers: { Authorization: `Bearer ${this.requireKey()}`, "Content-Type": "application/json", ...init.headers }, signal: AbortSignal.timeout(15_000) });
    const body = await response.json().catch(() => null) as PaystackEnvelope<T> | null;
    if (!response.ok || !body?.status) throw new ServiceUnavailableException(`Payment provider error: ${body?.message ?? response.statusText}`);
    return body.data;
  }

  initialize(input: { email: string; amountMinor: number; currency: string; reference: string; callbackUrl: string; metadata: Record<string, string> }) {
    return this.call<{ authorization_url: string; access_code: string; reference: string }>("/transaction/initialize", {
      method: "POST",
      body: JSON.stringify({ email: input.email, amount: input.amountMinor, currency: input.currency, reference: input.reference, callback_url: input.callbackUrl, metadata: input.metadata })
    });
  }

  verify(reference: string) {
    return this.call<ProviderTransaction>(`/transaction/verify/${encodeURIComponent(reference)}`);
  }
}
