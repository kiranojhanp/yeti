import { describe, it, expect } from "vitest";
import {
  YETI_ATTRIBUTES,
  YETI_KEYWORDS,
  YETI_TYPES,
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "../index";

interface Token {
  text: string;
  token: string;
}

function tokenize(line: string): Token[] {
  const tokens: Token[] = [];
  let remaining = line;

  while (remaining.length > 0) {
    let matched = false;

    for (const rule of yetiMonarchLanguage.tokenizer.root) {
      if (!Array.isArray(rule)) continue;
      const [regex, token] = rule;
      const anchored = new RegExp(`^(?:${regex.source})`);
      const match = anchored.exec(remaining);
      if (!match || match[0].length === 0) continue;

      tokens.push({ text: match[0], token });
      remaining = remaining.slice(match[0].length);
      matched = true;
      break;
    }

    if (!matched) {
      tokens.push({ text: remaining[0] ?? "", token: "" });
      remaining = remaining.slice(1);
    }
  }

  return tokens;
}

function tokenFor(line: string, text: string): string | undefined {
  return tokenize(line).find((token) => token.text === text)?.token;
}

describe("Monaco language definition", () => {
  it("describes the yeti language", () => {
    expect(yetiLanguage).toEqual({
      id: "yeti",
      extensions: [".yeti"],
      aliases: ["Yeti", "yeti"],
      mimetype: "text/x-yeti",
    });
  });

  it("highlights declarations, fields, and types", () => {
    const line = "entity users:";
    expect(tokenFor(line, "entity")).toBe("keyword");
    expect(tokenFor(line, "users")).toBe("type.identifier");
    expect(tokenFor(line, ":")).toBe("delimiter");

    expect(tokenFor("id: serial @pk", "id")).toBe("type.identifier");
    expect(tokenFor("id: serial @pk", "serial")).toBe("type");
    expect(tokenFor("id: serial @pk", "@pk")).toBe("annotation");
    expect(tokenFor("name: text @db.VarChar(255)", "@db.VarChar")).toBe(
      "annotation"
    );
  });

  it("highlights comments, strings, numbers, and foreign keys", () => {
    expect(tokenFor("# a comment", "# a comment")).toBe("comment");
    expect(tokenFor("name: varchar(255)", "255")).toBe("number");
    expect(tokenFor("name: text @default('a')", "'a'")).toBe("string");

    const fk = "user_id: integer @fk(> users.id, onDelete: cascade)";
    expect(tokenFor(fk, ">")).toBe("operator");
    expect(tokenFor(fk, "onDelete")).toBe("key");
  });

  it("exposes known types and attributes", () => {
    expect(YETI_TYPES).toContain("serial");
    expect(YETI_TYPES).toContain("timestamptz");
    expect(YETI_ATTRIBUTES).toContain("fk");
    expect(YETI_ATTRIBUTES).toContain("email");
    expect(YETI_ATTRIBUTES).toContain("relation");
    expect(YETI_KEYWORDS).toContain("ref");
    expect(yetiMonarchLanguage.typeKeywords).toBe(YETI_TYPES);
  });

  it("configures comments and brackets", () => {
    expect(yetiLanguageConfiguration.comments.lineComment).toBe("#");
    expect(yetiLanguageConfiguration.autoClosingPairs).toEqual(
      expect.arrayContaining([{ open: "(", close: ")" }])
    );
  });
});
