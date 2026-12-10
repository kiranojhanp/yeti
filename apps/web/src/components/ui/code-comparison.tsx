import { FileIcon } from "lucide-react";

import { cn } from "@/lib/utils";

interface CodeComparisonProps {
  beforeHtml: string;
  afterHtml: string;
  beforeFilename: string;
  afterFilename: string;
  className?: string;
}

function Code({ html }: { html: string }) {
  return (
    <div
      className="code-compare__code"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export function CodeComparison({
  beforeHtml,
  afterHtml,
  beforeFilename,
  afterFilename,
  className,
}: CodeComparisonProps) {
  return (
    <div
      className={cn("code-compare", className)}
      role="img"
      aria-label="A Yeti schema and the SQL it generates"
    >
      <div className="code-compare__card">
        <div className="code-compare__grid">
          <section className="code-compare__side">
            <header className="code-compare__head">
              <FileIcon className="code-compare__icon" aria-hidden="true" />
              <span className="code-compare__file">{beforeFilename}</span>
              <span className="code-compare__when">before</span>
            </header>
            <Code html={beforeHtml} />
          </section>
          <section className="code-compare__side">
            <header className="code-compare__head">
              <FileIcon className="code-compare__icon" aria-hidden="true" />
              <span className="code-compare__file">{afterFilename}</span>
              <span className="code-compare__when">after</span>
            </header>
            <Code html={afterHtml} />
          </section>
        </div>
        <span className="code-compare__vs" aria-hidden="true">
          VS
        </span>
      </div>
    </div>
  );
}
