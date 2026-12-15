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
    <div className="relative min-h-screen w-full overflow-x-clip text-ink select-text">
      <div className="silver-wallpaper" aria-hidden="true" />
      <div className="tab-fade-in relative z-10 mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-10">
        <header className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/"
            className="liquid-glass-pill inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium text-ink transition-transform duration-150 hover:scale-[1.02] hover:text-ink"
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
                  ? "bg-white/18 text-ink border border-white/25"
                  : "text-secondary hover:text-ink bg-white/[0.05] border border-white/10"
              }`}
            >
              Privacy Policy
            </Link>
            <Link
              href="/terms"
              className={`rounded-full px-3 py-1.5 transition-colors ${
                activePage === "terms"
                  ? "bg-white/18 text-ink border border-white/25"
                  : "text-secondary hover:text-ink bg-white/[0.05] border border-white/10"
              }`}
            >
              Terms of Service
            </Link>
          </nav>
        </header>

        <main className="liquid-glass-elevated rounded-3xl border border-white/15 p-6 shadow-2xl sm:p-10">
          <div className="mb-8 border-b border-white/10 pb-6">
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-3 py-1 text-[11px] font-medium text-emerald-800">
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Lumina Music · Google OAuth Transparency</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-secondary">
              {subtitle}
            </p>
            <p className="mt-3 text-xs text-muted">
              Last updated: {lastUpdated}
            </p>
          </div>

          <div className="space-y-7">
            {sections.map((section) => (
              <section key={section.heading} className="space-y-2.5">
                <h2 className="text-base font-semibold text-ink sm:text-lg">
                  {section.heading}
                </h2>
                <div className="space-y-2 text-sm leading-relaxed text-secondary">
                  {section.paragraphs.map((paragraph, index) => (
                    <p key={index}>{paragraph}</p>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </main>

        <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 px-2 text-xs text-muted">
          <span>Lumina Music</span>
          <a
            href="mailto:sajalkumarsengupta86@gmail.com"
            className="text-muted hover:text-ink transition-colors"
          >
            sajalkumarsengupta86@gmail.com
          </a>
        </footer>
      </div>
    </div>
  );
}
