import {
  createHighlighter,
  type LanguageRegistration,
  type ShikiTransformer,
} from "shiki";

const yetiLanguage: LanguageRegistration = {
  name: "yeti",
  scopeName: "source.yeti",
  patterns: [
    { include: "#comment" },
    { include: "#keyword" },
    { include: "#attribute" },
    { include: "#type" },
    { include: "#string" },
    { include: "#number" },
  ],
  repository: {
    comment: {
      match: "///.*$|#.*$",
      name: "comment.line.yeti",
    },
    keyword: {
      match:
        "\\b(namespace|entity|enum|type|view|partial|ref|use|from|sql)\\b",
      name: "keyword.control.yeti",
    },
    attribute: {
      match: "@[A-Za-z_][\\w-]*",
      name: "entity.other.attribute-name.yeti",
    },
    type: {
      match:
        "\\b(serial|bigserial|smallserial|integer|int|bigint|smallint|varchar|char|text|boolean|timestamp|timestamptz|date|time|numeric|decimal|uuid|json|jsonb|bytea|real|double|float)\\b",
      name: "support.type.yeti",
    },
    string: {
      match: "'[^']*'",
      name: "string.quoted.single.yeti",
    },
    number: {
      match: "\\b\\d+\\b",
      name: "constant.numeric.yeti",
    },
  },
};

const highlighterPromise = createHighlighter({
  themes: ["github-dark"],
  langs: [yetiLanguage, "sql"],
});

const relationTransformer = (lines: number[]): ShikiTransformer => ({
  name: "yeti-relation",
  line(node, line) {
    if (!lines.includes(line)) return;
    const current = node.properties.class;
    // Shiki always gives a line element the `line` class. The empty fallback is
    // defensive so the marker never renders as `undefined is-rel`.
    /* v8 ignore next -- @preserve */
    node.properties.class = `${
      typeof current === "string" ? `${current} ` : ""
    }is-rel`;
  },
});

export async function highlightCode(
  code: string,
  lang: "yeti" | "sql",
  relationLines: number[] = []
) {
  const highlighter = await highlighterPromise;
  const html = highlighter.codeToHtml(code, {
    lang: lang as never,
    theme: "github-dark",
    transformers: [relationTransformer(relationLines)],
  });

  // The terminal and app frame already provide their own <pre><code> shell.
  return html
    .replace(/^<pre[^>]*><code[^>]*>/, "")
    .replace(/<\/code><\/pre>$/, "");
}
