import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { SchemaSnippet } from "./schema-snippet";
import { heroContent } from "@/content/site-content";

export function HeroSection() {
  return (
    <section className="relative border-b border-line-soft/70">
      <div className="section-inner grid min-h-[calc(100dvh-57px)] items-center gap-10 px-5 py-16 sm:px-6 md:px-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-16 lg:px-12 lg:py-20">
        <div className="max-w-2xl">
          <p className="mb-5 text-[11px] font-medium uppercase tracking-[0.2em] text-ink-faint">
            {heroContent.status}
          </p>
          <h1 className="font-sans text-4xl leading-[0.98] tracking-tight text-foreground sm:text-5xl xl:text-6xl">
            <span className="block">{heroContent.title.prefix}</span>
            <span className="block italic text-[#c2410c]">
              {heroContent.title.emphasis}
            </span>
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
          <p className="mt-6 text-sm text-ink-faint">
            {heroContent.fact.prefix}
            <a
              href={heroContent.fact.href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-line-soft underline-offset-4 transition-colors hover:text-[#c2410c]"
            >
              {heroContent.fact.linkLabel}
            </a>
          </p>
        </div>

        <div className="min-w-0">
          <SchemaSnippet />
        </div>
      </div>
    </section>
  );
}
