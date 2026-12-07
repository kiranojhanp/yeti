"use client";

import { useEffect } from "react";
import Link from "next/link";

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function Error({ error, reset }: ErrorProps) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-6 bg-surface-1 px-6 text-center text-foreground">
      <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-ink-soft">
        Something went wrong
      </p>
      <h2 className="max-w-lg font-serif text-4xl leading-[0.98] tracking-tight sm:text-5xl">
        The page hit an unexpected error.
      </h2>
      <p className="max-w-sm text-sm leading-relaxed text-ink-soft">
        Try again, or go back to the homepage and continue from there.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={reset} className="btn-hero-primary">
          Try again
        </button>
        <Link href="/" className="btn-hero-secondary">
          Back to home
        </Link>
      </div>
    </div>
  );
}
