import React from "react";
import Link from "next/link";
import { ArrowLeft, ShieldCheck } from "lucide-react";

export interface LegalSection {
  heading: string;
  paragraphs: string[];
}

interface LegalPageShellProps {
  activePage: "privacy" | "terms";
  title: string;
  subtitle: string;
  lastUpdated: string;
  sections: LegalSection[];
}

export function LegalPageShell({
  activePage,
  title,
  subtitle,
  lastUpdated,
  sections,
}: LegalPageShellProps) {
  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-[#030712] text-white select-text">
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 overflow-hidden"
      >
        <div className="absolute -top-36 -left-24 h-96 w-96 rounded-full bg-rose-500/20 blur-3xl" />
        <div className="absolute top-1/3 -right-24 h-96 w-96 rounded-full bg-indigo-500/20 blur-3xl" />
        <div className="absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-sky-500/15 blur-3xl" />
      </div>

      <div className="relative z-10 mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="liquid-glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-white/90 transition-transform duration-150 hover:scale-[1.02] hover:text-white"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Lumina Music</span>
          </Link>

          <nav
            aria-label="Legal navigation"
            className="flex items-center gap-2 text-xs font-medium"
          >
            <Link
              href="/privacy"
              className={`rounded-full px-3 py-1.5 transition-colors ${
                activePage === "privacy"
                  ? "bg-white/18 text-white border border-white/25"
                  : "text-white/65 hover:text-white bg-white/[0.05] border border-white/10"
              }`}
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className={`rounded-full px-3 py-1.5 transition-colors ${
                activePage === "terms"
                  ? "bg-white/18 text-white border border-white/25"
                  : "text-white/65 hover:text-white bg-white/[0.05] border border-white/10"
              }`}
            >
              Terms of Service
            </Link>
          </nav>
        </header>

        <main className="liquid-glass-elevated rounded-3xl border border-white/15 p-6 shadow-2xl sm:p-10">
          <div className="mb-8 border-b border-white/10 pb-6">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[11px] font-medium text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Lumina Music · Google OAuth Transparency</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-white/70">
              {subtitle}
            </p>
            <p className="mt-3 text-xs text-white/45">
              Last updated: {lastUpdated}
            </p>
          </div>

          <div className="space-y-7">
            {sections.map((section) => (
              <section key={section.heading} className="space-y-2.5">
                <h2 className="text-base font-semibold text-white sm:text-lg">
                  {section.heading}
                </h2>
                <div className="space-y-2 text-sm leading-relaxed text-white/75">
                  {section.paragraphs.map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </main>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-white/45">
          <span>Lumina Music</span>
          <a
            href="mailto:sajalkumarsengupta86@gmail.com"
            className="text-white/60 hover:text-white transition-colors"
          >
            sajalkumarsengupta86@gmail.com
          </a>
        </footer>
      </div>
    </div>
  );
}
