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
        setServerError(response.status === 401 ? "Email or password is incorrect." : "Sign-in is temporarily unavailable. Please try again.");
        return;
      }
      router.replace("/dashboard");
    } catch {
      setServerError("Could not connect to APMIS. Check your connection and try again.");
    }
  });

  return (
    <form className="login-form" onSubmit={submit} noValidate>
      <div className="eyebrow">Welcome back</div>
      <h2>Sign in to APMIS</h2>
      <p>Use your institutional account to open your workspace.</p>
      {serverError && <div className="form-error" role="alert">{serverError}</div>}
      <div className="field">
        <label htmlFor="email">Email address</label>
        <input id="email" type="email" autoComplete="username" placeholder="name@institution.edu" {...register("email")} aria-invalid={Boolean(errors.email)} />
        {errors.email && <span className="field-error">{errors.email.message}</span>}
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input id="password" type="password" autoComplete="current-password" placeholder="Enter your password" {...register("password")} aria-invalid={Boolean(errors.password)} />
        {errors.password && <span className="field-error">{errors.password.message}</span>}
      </div>
      <button className="primary-button" type="submit" disabled={isSubmitting}>{isSubmitting ? "Signing in…" : "Sign in"}</button>
      <p className="login-note">Access is managed by your institution. Contact your administrator if you need an account.</p>
    </form>
  );
}
