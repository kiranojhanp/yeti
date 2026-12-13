import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";

import Page from "../../app/page";
import PlaygroundPage from "../../app/playground/page";

// The app is a Next.js playground: these smoke tests mount the two routes with
// server rendering. They only check that the page composition renders and that
// the key sections/content make it into the markup; they do not chase coverage
// on the presentational UI primitives.

describe("landing page", () => {
  it("renders the hero, highlighted schema, features and FAQ", async () => {
    const html = renderToString(await Page());

    expect(html).toContain("One schema.");
    expect(html).toMatch(/Four\u00a0SQL databases\./);
    expect(html).toContain("One .yeti schema, four SQL databases.");
    expect(html).toContain("Try it in the browser");
    expect(html).toContain("Every key, constraint and cascade, intact.");
    expect(html).toContain("Questions");
    expect(html).toContain("Start with one command.");
    expect(html).toContain("SoftwareApplication");
    expect(html).toContain("FAQPage");
  });

  it("embeds highlighted code with the relation lines marked", async () => {
    const html = renderToString(await Page());

    // Both the schema pane and the generated SQL are highlighted by shiki.
    expect(html).toContain('class="line is-rel"');
    expect(html).toMatch(/<span style="color:#[0-9A-F]+">CREATE<\/span>/);
    expect(html).toContain("schema.yeti");
    expect(html).toContain("schema.sql");
  });
});

describe("playground page", () => {
  it("renders the nav, playground shell and toast host", async () => {
    const html = renderToString(createElement(PlaygroundPage));

    expect(html).toContain("Yeti.");
    expect(html).toContain("View on GitHub");
    // The Monaco editor is client-only, so the server output is its fallback.
    expect(html).toContain("Loading editor");
    expect(html).toContain("PostgreSQL");
    expect(html).toContain("MySQL");
    expect(html).toContain("SQLite");
    expect(html).toContain("SQL Server");
  });
});
