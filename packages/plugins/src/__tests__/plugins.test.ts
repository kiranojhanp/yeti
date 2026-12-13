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

  it("uses a replacement AST returned by a transform hook", () => {
    const replace = definePlugin({
      name: "rename",
      transformAst(ast) {
        return ast.map((namespace) => ({
          ...namespace,
          entities: namespace.entities.map((entity) => ({
            ...entity,
            name: `${entity.name}_v2`,
          })),
        }));
      },
    });

    const result = applyAstPlugins(ast(), [replace]);

    expect(result.ast[0]?.entities[0]?.name).toBe("users_v2");
  });

  it("ignores hooks that return nothing and plugins without hooks", () => {
    const silent = definePlugin({
      name: "silent",
      transformAst() {
        return undefined;
      },
      validate() {
        return undefined;
      },
    });
    const unrelated = definePlugin({ name: "unrelated" });

    const result = applyAstPlugins(ast(), [silent, unrelated]);

    expect(result.ast[0]?.entities[0]?.name).toBe("users");
    expect(result.diagnostics).toEqual([]);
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

  it("skips plugins without a generate hook and generate results that are void", () => {
    const unrelated = definePlugin({ name: "unrelated" });
    const silent = definePlugin({
      name: "silent",
      generate() {
        return undefined;
      },
    });

    expect(
      applyGeneratePlugins("SELECT 1;", ast(), [unrelated, silent], {
        dialect: undefined as unknown as string,
      })
    ).toBe("SELECT 1;");
  });
});
