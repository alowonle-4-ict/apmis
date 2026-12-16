import type { Metadata } from "next";
import Link from "next/link";
import { Inter, Inter_Tight } from "next/font/google";
import { SignupForm } from "@/components/signup-form";
import "../login/login.css";

export const metadata: Metadata = { title: "Create an account" };

const display = Inter_Tight({ subsets: ["latin"], weight: ["600", "700", "800"], variable: "--lp-display", display: "swap" });
const body = Inter({ subsets: ["latin"], variable: "--lp-body", display: "swap" });

export default function SignupPage() {
  return (
    <main className={`lp ${display.variable} ${body.variable}`}>
      <div className="lp-rays" aria-hidden="true" />
      <div className="lp-grid" aria-hidden="true" />
      <div className="lp-wrap">
        <div className="lp-brand"><span className="lp-mark">A</span>APMIS</div>
        <h1 className="lp-title">Create your account</h1>
        <p className="lp-sub">For students and lecturers. Your institution approves new accounts.</p>
        <SignupForm />
        <p className="lp-switch">Already have an account? <Link href="/login">Sign in</Link></p>
        <p className="lp-foot">Academic Project Management &amp; Intelligence System</p>
      </div>
    </main>
  );
}
