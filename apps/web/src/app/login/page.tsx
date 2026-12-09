import type { Metadata } from "next";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="login-shell">
      <section className="login-brand">
        <div className="brand"><span className="brand-mark">A</span><span>APMIS</span></div>
        <div className="login-copy">
          <h1>Academic work, in one clear place.</h1>
          <p>Support project supervision and institutional workflows with a secure workspace built for higher education.</p>
        </div>
        <div className="login-foot">Academic Project Management and Intelligence System</div>
      </section>
      <section className="login-form-wrap"><LoginForm /></section>
    </main>
  );
}
