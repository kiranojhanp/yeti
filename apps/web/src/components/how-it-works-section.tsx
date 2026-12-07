import { howItWorksContent } from "@/content/site-content";

export function HowItWorksSection() {
  return (
    <section
      id="how"
      className="section-shell border-t border-line-soft/70 bg-surface-1"
    >
      <div className="section-inner">
        <div className="mb-10 max-w-2xl">
          <div className="section-label">
            <span className="section-label-text">
              {howItWorksContent.label}
            </span>
          </div>
          <h2 className="font-sans text-3xl leading-[1.02] tracking-tight sm:text-4xl md:text-5xl">
            {howItWorksContent.title}
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {howItWorksContent.steps.map((step, index) => (
            <div
              key={step.title}
              className="rounded-xl border border-line-soft bg-background p-5 sm:p-6"
            >
              <div className="mb-5 font-mono text-[11px] text-ink-soft">
                {String(index + 1).padStart(2, "0")}
              </div>
              <h3 className="mb-2 text-lg font-medium tracking-tight text-foreground">
                {step.title}
              </h3>
              <p className="mb-5 text-sm leading-relaxed text-ink-soft">
                {step.description}
              </p>
              <code className="block truncate rounded-md bg-surface-2 px-3 py-2 font-mono text-[11px] text-foreground">
                {step.command}
              </code>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
