"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { API_URL } from "@/lib/api";

const schema = z.object({
  email: z.email("Enter a valid email address").max(254),
  password: z.string().min(1, "Enter your password").max(128),
  rememberMe: z.boolean()
});
type FormValues = z.infer<typeof schema>;

type TokenResponse = { access_token?: string; error?: string; error_description?: string };
type GoogleOAuth = { accounts: { oauth2: { initTokenClient(config: { client_id: string; scope: string; callback: (response: TokenResponse) => void; error_callback?: (error: { type?: string }) => void }): { requestAccessToken(options?: { prompt?: string }): void } } } };
declare global { interface Window { google?: GoogleOAuth } }

const GOOGLE_SCRIPT = "https://accounts.google.com/gsi/client";

function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${GOOGLE_SCRIPT}"]`);
    const script = existing ?? Object.assign(document.createElement("script"), { src: GOOGLE_SCRIPT, async: true, defer: true });
    script.addEventListener("load", () => resolve(), { once: true });
    script.addEventListener("error", () => reject(new Error("Google sign-in could not load.")), { once: true });
    if (!existing) document.head.appendChild(script);
  });
}

function messageFor(status: number, fallback: string) {
  if (status === 401) return fallback;
  if (status === 429) return "Too many attempts. Wait a minute and try again.";
  return "Sign-in is temporarily unavailable. Please try again.";
}

export function LoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null | undefined>(undefined);
  const [googleBusy, setGoogleBusy] = useState(false);
  const { register, handleSubmit, getValues, formState: { errors, isSubmitting } } = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { rememberMe: false } });

  useEffect(() => {
    let alive = true;
    fetch(`${API_URL}/auth/google/config`, { credentials: "include" })
      .then((response) => response.ok ? response.json() as Promise<{ clientId: string | null }> : { clientId: null })
      .then((config) => { if (alive) setGoogleClientId(config.clientId); })
      .catch(() => { if (alive) setGoogleClientId(null); });
    return () => { alive = false; };
  }, []);

  async function finishSignIn(path: string, body: object, unauthorised: string) {
    const response = await fetch(`${API_URL}${path}`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) {
      const data = await response.json().catch(() => null) as { message?: string } | null;
      setServerError(messageFor(response.status, response.status === 401 && typeof data?.message === "string" ? data.message : unauthorised));
      return;
    }
    router.replace("/dashboard");
  }

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try { await finishSignIn("/auth/login", values, "Email or password is incorrect."); }
    catch { setServerError("Could not connect to APMIS. Check your connection and try again."); }
  });

  async function continueWithGoogle() {
    setServerError(null);
    if (!googleClientId) { setServerError("Google sign-in isn't switched on for this site yet. Use your email and password for now."); return; }
    const rememberMe = getValues("rememberMe");
    setGoogleBusy(true);
    try {
      await loadGoogleScript();
      const client = window.google!.accounts.oauth2.initTokenClient({
        client_id: googleClientId,
        scope: "openid email profile",
        callback: (response) => {
          if (!response.access_token) { setGoogleBusy(false); if (response.error !== "access_denied") setServerError("Google sign-in was not completed."); return; }
          void finishSignIn("/auth/google", { accessToken: response.access_token, rememberMe }, "No active APMIS account uses this Google email.")
            .catch(() => setServerError("Could not connect to APMIS. Check your connection and try again."))
            .finally(() => setGoogleBusy(false));
        },
        error_callback: () => setGoogleBusy(false)
      });
      client.requestAccessToken({ prompt: "select_account" });
    } catch (cause) {
      setGoogleBusy(false);
      setServerError(cause instanceof Error ? cause.message : "Google sign-in could not start.");
    }
  }

  return (
    <form className="lp-card" onSubmit={submit} noValidate aria-label="Sign in">
      {serverError && <div className="lp-error" role="alert">{serverError}</div>}

      <div className="lp-field">
        <label htmlFor="email">Email Address</label>
        <input id="email" type="email" autoComplete="username" spellCheck={false} placeholder="name@institution.edu" {...register("email")} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} />
        {errors.email && <span id="email-error" className="lp-field-error">{errors.email.message}</span>}
      </div>

      <div className="lp-field">
        <label htmlFor="password">Password</label>
        <div className="lp-password">
          <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" {...register("password")} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} />
          <button type="button" className="lp-reveal" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword} aria-label={showPassword ? "Hide password" : "Show password"}>
            {showPassword
              ? <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M3 3l18 18M10.6 10.6a2 2 0 002.8 2.8M9.9 5.2A9.8 9.8 0 0112 5c5 0 9 4.5 10 7-.4 1-1.3 2.4-2.6 3.7M6.2 6.3C4.2 7.7 2.7 9.8 2 12c1 2.5 5 7 10 7 1.7 0 3.2-.5 4.6-1.2" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"/></svg>
              : <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M2 12c1-2.5 5-7 10-7s9 4.5 10 7c-1 2.5-5 7-10 7S3 14.5 2 12z" fill="none" stroke="currentColor" strokeWidth="1.7"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.7"/></svg>}
          </button>
        </div>
        {errors.password && <span id="password-error" className="lp-field-error">{errors.password.message}</span>}
      </div>

      <div className="lp-row">
        <label className="lp-check">
          <input type="checkbox" {...register("rememberMe")} />
          <span className="lp-box" aria-hidden="true" />
          Remember me
        </label>
        <button type="button" className="lp-link" onClick={() => setForgotOpen((value) => !value)} aria-expanded={forgotOpen} aria-controls="lp-forgot">Forgot password?</button>
      </div>
      {forgotOpen && <p id="lp-forgot" className="lp-help" role="status">Passwords are managed by your institution. Ask your institution administrator to help you regain access.</p>}

      <button className="lp-primary" type="submit" disabled={isSubmitting || googleBusy}>{isSubmitting ? "Signing in…" : "Sign in"}</button>

      <div className="lp-or" role="separator"><span>or</span></div>

      <button type="button" className="lp-google" onClick={() => void continueWithGoogle()} disabled={isSubmitting || googleBusy || googleClientId === undefined} aria-describedby="lp-google-note">
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
        {googleBusy ? "Waiting for Google…" : "Continue with Google"}
      </button>
      <p id="lp-google-note" className="lp-note">Google sign-in works for accounts your institution has already created with the same email.</p>
    </form>
  );
}
