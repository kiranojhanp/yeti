"use client";

import { useState } from "react";

export function CopyCommand({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      className="install-bar"
      onClick={copy}
      data-copied={copied ? "" : undefined}
    >
      <span className="install-bar__cmd">
        <span className="install-bar__prompt" aria-hidden="true">
          $
        </span>
        <code>{command}</code>
      </span>
      <span className="install-bar__action" aria-live="polite">
        <span className="install-bar__glyph" key={copied ? "check" : "copy"}>
          {copied ? (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
            </svg>
          ) : (
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <rect x="5.5" y="2.5" width="8" height="9" rx="1.6" />
              <path d="M10.5 13.5h-6a1.5 1.5 0 0 1-1.5-1.5V5" />
            </svg>
          )}
        </span>
        <span className="install-bar__label" key={copied ? "copied" : "copy"}>
          {copied ? "Copied" : "Copy"}
        </span>
      </span>
    </button>
  );
}
