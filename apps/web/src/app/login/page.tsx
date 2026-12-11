import type { Metadata } from "next";
import { Fraunces, IBM_Plex_Mono } from "next/font/google";
import { LoginForm } from "@/components/login-form";
import "./login.css";

export const metadata: Metadata = { title: "Sign in" };

const serif = Fraunces({ subsets: ["latin"], style: ["normal", "italic"], axes: ["opsz", "SOFT"], variable: "--lp-serif", display: "swap" });
const mono = IBM_Plex_Mono({ subsets: ["latin"], weight: ["400", "500", "600"], variable: "--lp-mono", display: "swap" });

const STAGES = [
  { numeral: "I", name: "Draft", note: "proposal & similarity check" },
  { numeral: "II", name: "Registered", note: "supervisors · reviews" },
  { numeral: "III", name: "Internal assessment", note: "scored reports" },
  { numeral: "IV", name: "External examination", note: "independent verdict" },
  { numeral: "V", name: "Completed", note: "result on record" }
];

export default function LoginPage() {
  return (
    <main className={`lp ${serif.variable} ${mono.variable}`}>
      <section className="lp-sheet" aria-labelledby="lp-title">
        <header className="lp-runner">
          <span>APMIS</span>
          <span className="lp-runner-mid">Academic Project Management &amp; Intelligence System</span>
          <span>Vol. I</span>
        </header>

        <div className="lp-body">
          <p className="lp-kicker">Chapter one</p>
          <h1 id="lp-title" className="lp-title" aria-label="Every thesis is a well-kept journey.">
            Every thesis is a <span className="lp-strike"><span className="lp-struck">long</span><span className="lp-caret" aria-hidden="true">well-kept</span></span> <em>journey.</em>
          </h1>
          <p className="lp-lede">
            Proposals, supervision, examination and fees: kept in one careful record, from the first draft to the final verdict.
          </p>

          <ol className="lp-contents" aria-label="How a project moves through APMIS">
            {STAGES.map((stage, index) => (
              <li key={stage.name} style={{ animationDelay: `${300 + index * 140}ms` }}>
                <span className="lp-num">{stage.numeral}.</span>
                <span className="lp-name">{stage.name}</span>
                <span className="lp-leader" aria-hidden="true" />
                <span className="lp-note">{stage.note}</span>
              </li>
            ))}
          </ol>
        </div>

        <footer className="lp-colophon">
          <span className="lp-stamp" aria-hidden="true">Passed</span>
          <span>Kept for schools of postgraduate studies · private to each institution</span>
        </footer>
      </section>

      <section className="lp-desk">
        <LoginForm />
      </section>
    </main>
  );
}
