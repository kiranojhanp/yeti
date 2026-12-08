import { ArrowUpRight } from "lucide-react";
import {
  featuresSectionContent,
  type FeatureIconKey,
} from "@/content/site-content";

const featureIcons: Record<FeatureIconKey, React.ReactNode> = {
  parser: (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
    >
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </svg>
  ),
  postgres: (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
    >
      <ellipse cx="12" cy="5" rx="9" ry="3" />
      <path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3" />
      <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
    </svg>
  ),
  vscode: (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
    >
      <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
      <path d="M3 9h18" />
      <path d="M9 21V9" />
    </svg>
  ),
  extensible: (
    <svg
      width="28"
      height="28"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
      <path d="M4.93 4.93a10 10 0 0 0 0 14.14" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M8.46 8.46a5 5 0 0 0 0 7.07" />
    </svg>
  ),
};

export function FeaturesSection() {
  return (
    <section
      id="features"
      className="section-shell bg-surface-2 text-foreground"
    >
      <div className="section-inner grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <div className="max-w-md">
          <div className="section-label">
            <span className="section-label-text">
              {featuresSectionContent.label}
            </span>
          </div>
          <h2 className="font-sans text-3xl leading-[1.02] tracking-tight text-foreground sm:text-4xl md:text-5xl">
            {featuresSectionContent.titlePrefix}{" "}
            <em className="italic text-[#c2410c]">
              {featuresSectionContent.titleEmphasis}
            </em>
          </h2>
          <p className="mt-5 text-sm leading-relaxed text-ink-soft sm:text-base">
            Parse, validate, generate, introspect, diff, and format. Use the
            whole toolchain or only the packages you need.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {featuresSectionContent.items.map((feature) => (
            <div key={feature.title} className="feature-card group">
              <div className="feature-icon-badge">
                {featureIcons[feature.iconKey]}
              </div>
              <h3 className="mb-2 font-sans text-xl text-foreground sm:text-2xl">
                {feature.title}
              </h3>
              <p className="text-sm leading-relaxed text-ink-soft transition-colors duration-300 group-hover:text-muted-foreground">
                {feature.description}
              </p>
              {feature.href ? (
                <a
                  href={feature.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-foreground transition-colors hover:text-[#c2410c]"
                >
                  {feature.linkLabel ?? "Learn more"}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              ) : null}
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
