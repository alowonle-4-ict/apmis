"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { API_URL } from "@/lib/api";

const schema = z.object({
  email: z.email("Enter a valid email address").max(254),
  password: z.string().min(1, "Enter your password").max(128)
});
type FormValues = z.infer<typeof schema>;

export function LoginForm() {
  const router = useRouter();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<FormValues>({ resolver: zodResolver(schema) });

  const submit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const response = await fetch(`${API_URL}/auth/login`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values)
      });
      if (!response.ok) {
        setServerError(response.status === 401 ? "Email or password is incorrect." : response.status === 429 ? "Too many attempts. Wait a minute and try again." : "Sign-in is temporarily unavailable. Please try again.");
        return;
      }
      router.replace("/dashboard");
    } catch {
      setServerError("Could not connect to APMIS. Check your connection and try again.");
    }
  });

  return (
    <form className="lp-card" onSubmit={submit} noValidate aria-labelledby="lp-card-title">
      <div className="lp-card-head">
        <span>Reader&apos;s card</span>
        <span className="lp-card-no">No. 0001</span>
      </div>
      <h2 id="lp-card-title" className="lp-card-title">Sign in</h2>
      <p className="lp-card-sub">to your institution&apos;s workspace</p>

      {serverError && <div className="lp-error" role="alert">{serverError}</div>}

      <div className="lp-field">
        <label htmlFor="email">Email address</label>
        <input id="email" type="email" autoComplete="username" spellCheck={false} placeholder="name@institution.edu" {...register("email")} aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} />
        {errors.email && <span id="email-error" className="lp-field-error">{errors.email.message}</span>}
      </div>

      <div className="lp-field">
        <label htmlFor="password">Password</label>
        <div className="lp-password">
          <input id="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="••••••••••••" {...register("password")} aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} />
          <button type="button" className="lp-reveal" onClick={() => setShowPassword((value) => !value)} aria-pressed={showPassword} aria-controls="password">{showPassword ? "Hide" : "Show"}</button>
        </div>
        {errors.password && <span id="password-error" className="lp-field-error">{errors.password.message}</span>}
      </div>

      <button className="lp-submit" type="submit" disabled={isSubmitting}>
        <span>{isSubmitting ? "Opening your workspace…" : "Sign in"}</span>
        <span className="lp-submit-arrow" aria-hidden="true">→</span>
      </button>

      <p className="lp-card-foot">Accounts are issued by your institution. Received an invitation? Open the link in it to set your password. Otherwise, ask your administrator.</p>
    </form>
  );
}
