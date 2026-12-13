import { describe, expect, it } from "vitest";

import { highlightCode } from "../highlight";

const YETI = `namespace app:
  /// Reusable audit columns.
  entity users:
    id: serial @pk
    email: varchar(255)!
    posts: posts[]`;

const SQL = `CREATE TABLE "app"."users" (
  "id" SERIAL PRIMARY KEY
);`;

describe("highlightCode", () => {
  it("highlights Yeti keywords, types, attributes and comments", async () => {
    const html = await highlightCode(YETI, "yeti");

    expect(html).toContain("namespace");
    expect(html).toContain("entity");
    expect(html).toContain("serial");
    expect(html).toContain("@pk");
    expect(html).toContain("varchar");
    expect(html).toContain("/// Reusable audit columns.");
    expect(html).toContain('class="line"');
    // Tokens are wrapped in theme-colored spans rather than left as plain text.
    expect(html).toMatch(/<span style="color:#[0-9A-F]+">namespace<\/span>/);
  });

  it("highlights SQL", async () => {
    const html = await highlightCode(SQL, "sql");
    const text = html.replace(/<[^>]+>/g, "");

    expect(text).toContain("CREATE TABLE");
    expect(text).toContain("SERIAL PRIMARY KEY");
    expect(html).toMatch(/<span style="color:#[0-9A-F]+">CREATE<\/span>/);
  });

  it("strips the outer <pre><code> shell that the app supplies itself", async () => {
    const html = await highlightCode(YETI, "yeti");

    expect(html.startsWith("<pre")).toBe(false);
    expect(html.endsWith("</code></pre>")).toBe(false);
    expect(html).not.toContain("<pre");
    expect(html).not.toContain("<code");
    expect(html.startsWith('<span class="line"')).toBe(true);
  });

  it("marks only the requested 1-based relation lines", async () => {
    const html = await highlightCode(YETI, "yeti", [3, 4]);
    const lines = html.split("\n");

    expect(lines).toHaveLength(6);
    expect(lines[0]).toContain('class="line"');
    expect(lines[0]).not.toContain("is-rel");
    expect(lines[2]).toContain('class="line is-rel"');
    expect(lines[3]).toContain('class="line is-rel"');
    expect(lines[4]).not.toContain("is-rel");
    expect(html.match(/is-rel/g)).toHaveLength(2);
  });

  it("leaves every line unmarked when no relation lines are given", async () => {
    const html = await highlightCode(YETI, "yeti");

    expect(html).not.toContain("is-rel");
  });

  it("ignores relation line numbers outside the document", async () => {
    const html = await highlightCode(YETI, "yeti", [0, 99, -1]);

    expect(html).not.toContain("is-rel");
  });

  it("escapes markup in the source instead of emitting it", async () => {
    const html = await highlightCode(
      "namespace app:\n  entity t:\n    sql('a < b')",
      "yeti"
    );

    expect(html).toContain("&#x3C;");
    expect(html).not.toContain("a < b");
  });
});
