import { testimonialsSectionContent } from "@/content/site-content";

function highlightBoldParts(quote: string, boldParts: readonly string[]) {
  let result: (string | React.ReactElement)[] = [quote];
  let strongKey = 0;

  boldParts.forEach((part) => {
    const newResult: (string | React.ReactElement)[] = [];
    result.forEach((segment) => {
      if (typeof segment !== "string") {
        newResult.push(segment);
        return;
      }
      const parts = segment.split(part);
      parts.forEach((value, index) => {
        newResult.push(value);
        if (index < parts.length - 1) {
          newResult.push(
            <strong
              key={`strong-${strongKey++}`}
              className="font-medium text-foreground"
            >
              {part}
            </strong>
          );
        }
      });
    });
    result = newResult;
  });

  return result;
}

const items = testimonialsSectionContent.items.map((item) => ({
  ...item,
  highlightedQuote: highlightBoldParts(item.quote, item.boldParts),
}));

export function TestimonialsSection() {
  return (
    <section
      id="why"
      className="section-shell flex min-h-[calc(100dvh-57px)] flex-col justify-center border-t border-line-soft/70 bg-surface-1 text-foreground"
    >
      <div className="section-inner">
        <div className="mb-10 max-w-2xl">
          <div className="section-label">
            <span className="section-label-text">
              {testimonialsSectionContent.label}
            </span>
          </div>
          <h2 className="font-sans text-3xl leading-[1.02] tracking-tight sm:text-4xl md:text-5xl">
            {testimonialsSectionContent.titlePrefix}{" "}
            <em className="italic text-[#c2410c]">
              {testimonialsSectionContent.titleEmphasis}
            </em>
            {testimonialsSectionContent.titleSuffix}
          </h2>
        </div>

        <div className="grid gap-4 md:grid-cols-3">
          {items.map((item) => (
            <article key={item.name} className="testimonial-card">
              <p className="font-sans text-xl leading-snug tracking-tight text-foreground sm:text-2xl">
                {item.highlightedQuote}
              </p>
              <div className="mt-8 border-t border-line-soft pt-4">
                <div className="text-xs font-medium text-foreground">
                  {item.name}
                </div>
                <div className="mt-1 text-xs text-ink-soft">{item.title}</div>
              </div>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
