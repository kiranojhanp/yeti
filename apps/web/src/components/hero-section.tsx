import { ArrowRight, ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { SchemaSnippet } from "./schema-snippet";
import { heroContent } from "@/content/site-content";

export function HeroSection() {
  return (
    <section className="relative border-b border-line-soft/70">
      <div className="section-inner grid min-h-[calc(100dvh-57px)] items-center gap-10 px-5 py-16 sm:px-6 md:px-10 lg:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)] lg:gap-16 lg:px-12 lg:py-20">
        <div className="max-w-xl">
          <p className="mb-5 text-[11px] font-medium uppercase tracking-[0.2em] text-ink-soft">
            {heroContent.status}
          </p>
          <h1 className="text-balance font-sans text-5xl leading-[0.95] tracking-tight text-foreground sm:text-6xl lg:text-7xl">
            {heroContent.title.prefix}{" "}
            <em className="italic text-[#c2410c]">
              {heroContent.title.emphasis}
            </em>
          </h1>
          <p className="mt-6 max-w-lg text-base leading-relaxed text-ink-soft sm:text-lg">
            {heroContent.description}
          </p>
          <div className="mt-8 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
            <Link
              href={heroContent.ctas.primary.href}
              className="btn-hero-primary group"
            >
              {heroContent.ctas.primary.label}
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
            <a
              href={heroContent.ctas.secondary.href}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-hero-secondary"
            >
              {heroContent.ctas.secondary.label}
            </a>
          </div>
          <a
            href={heroContent.ctas.vscode.href}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-foreground transition-colors hover:text-[#c2410c]"
          >
            {heroContent.ctas.vscode.label}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
          <p className="mt-6 text-xs text-ink-soft">{heroContent.fact}</p>
        </div>

        <div className="min-w-0">
          <SchemaSnippet />
        </div>
      </div>
    </section>
  );
}
