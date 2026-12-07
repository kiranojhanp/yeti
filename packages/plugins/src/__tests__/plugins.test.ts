import { describe, it, expect } from "vitest";
import { YetiParser } from "@yeti-org/parse";
import {
  applyAstPlugins,
  applyGeneratePlugins,
  definePlugin,
} from "../index";

const schema = `namespace app:
  entity users:
    id: serial @pk
`;
function ast(source = schema) {
  const { ast: result, errors } = new YetiParser(source).parse();
  expect(errors).toEqual([]);
  return result;
}

describe("plugin hooks", () => {
  it("transforms the AST in order", () => {
    const addField = definePlugin({
      name: "add-field",
      transformAst(ast) {
        ast[0]?.entities[0]?.fields.push({
          name: "created_at",
          type: "timestamp",
          attributes: [],
        });
      },
    });

    const addDefault = definePlugin({
      name: "add-default",
      transformAst(ast) {
        const field = ast[0]?.entities[0]?.fields.find(
          (candidate) => candidate.name === "created_at"
        );
        field?.attributes.push({
          name: "default",
          params: ["now()"],
          paramKinds: ["expression"],
        });
      },
    });

    const result = applyAstPlugins(ast(), [addField, addDefault]);

    expect(
      result.ast[0]?.entities[0]?.fields.map((field) => field.name)
    ).toContain("created_at");
    expect(
      result.ast[0]?.entities[0]?.fields.find(
        (field) => field.name === "created_at"
      )?.attributes[0]?.name
    ).toBe("default");
  });

  it("collects plugin diagnostics", () => {
    const plugin = definePlugin({
      name: "checks",
      validate() {
        return [
          {
            message: "Custom check failed",
            severity: "error",
            code: "PLUGIN.CHECK",
          },
        ];
      },
    });

    const result = applyAstPlugins(ast(), [plugin]);

    expect(result.diagnostics).toEqual([
      {
        message: "Custom check failed",
        severity: "error",
        code: "PLUGIN.CHECK",
      },
    ]);
  });

  it("replaces or appends generated SQL", () => {
    const append = definePlugin({
      name: "append",
      generate() {
        return ["-- appended"];
      },
    });
    const replace = definePlugin({
      name: "replace",
      generate({ sql }) {
        return `${sql}\n-- replaced`;
      },
    });

    expect(
      applyGeneratePlugins("SELECT 1;", ast(), [append], {
        dialect: "postgres",
      })
    ).toBe("SELECT 1;\n\n-- appended");

    expect(
      applyGeneratePlugins("SELECT 1;", ast(), [replace], {
        dialect: "postgres",
      })
    ).toBe("SELECT 1;\n-- replaced");
  });
});
