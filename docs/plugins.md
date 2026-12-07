# Plugins

Plugins let you change the AST before validation, add your own diagnostics, or
replace and extend the generated SQL. They run in the CLI and can be called from
code.

## Contents

- [When to use a plugin](#when-to-use-a-plugin)
- [Write a plugin](#write-a-plugin)
- [Hooks](#hooks)
- [Transform the AST](#transform-the-ast)
- [Add validation](#add-validation)
- [Add or replace SQL](#add-or-replace-sql)
- [Run plugins from the CLI](#run-plugins-from-the-cli)
- [Composition](#composition)
- [Use plugins from code](#use-plugins-from-code)

## When to use a plugin

Use a plugin when the change is specific to your project:

- Add `created_at` and `updated_at` fields to every entity.
- Require an `org_id` column on every table.
- Add `GRANT` statements after the DDL.
- Attach notes or comments from a naming convention.
- Emit extra SQL for extensions, triggers, or views.

Do not use a plugin for something the language already supports. A plugin adds
a step to the build and a file to maintain.

## Write a plugin

A plugin is a module with a `name` and one or more hooks. Use `definePlugin` for
type checking:

```js
// timestamps.mjs
import { definePlugin } from "@yeti-org/plugins";

export default definePlugin({
  name: "timestamps",
  transformAst(ast) {
    for (const namespace of ast) {
      for (const entity of namespace.entities) {
        if (!entity.fields.some((field) => field.name === "created_at")) {
          entity.fields.push({
            name: "created_at",
            type: "timestamp",
            nullability: "not_null",
            attributes: [
              {
                name: "default",
                params: ["now()"],
                paramKinds: ["expression"],
              },
            ],
          });
        }
      }
    }
  },
});
```

Plain objects work too. The CLI loads the default export, or a named `plugin`
export.

## Hooks

| Hook           | Signature                                 | Use it for                                 |
| -------------- | ----------------------------------------- | ------------------------------------------ |
| `transformAst` | `(ast, context) => Namespace[] \| void`   | Add, remove, or change entities and fields |
| `validate`     | `(ast, context) => YetiError[] \| void`   | Add your own diagnostics                   |
| `generate`     | `(context) => string \| string[] \| void` | Replace the SQL or append statements       |

The context contains:

```ts
interface PluginContext {
  dialect?: string;
  sourceFile?: string;
  options?: Record<string, unknown>;
}

interface GeneratePluginContext extends PluginContext {
  ast: Namespace[];
  dialect: string;
  sql: string;
}
```

`transformAst` and `validate` receive the AST after earlier plugins have run.
`generate` receives the SQL after the generator has run.

## Transform the AST

Return a new AST or mutate the one you receive. Both work:

```js
export default {
  name: "org-column",
  transformAst(ast) {
    for (const namespace of ast) {
      for (const entity of namespace.entities) {
        if (!entity.fields.some((field) => field.name === "org_id")) {
          entity.fields.unshift({
            name: "org_id",
            type: "integer",
            nullability: "not_null",
            attributes: [],
          });
        }
      }
    }
  },
};
```

Adding a `NOT NULL` field without a default will fail on existing tables when
you apply the migration. Add a default, or make the field nullable, or write a
backfill step.

## Add validation

Return diagnostics from `validate`. Use the same shape as the parser and
validator:

```js
export default {
  name: "require-org",
  validate(ast) {
    const errors = [];

    for (const namespace of ast) {
      for (const entity of namespace.entities) {
        if (!entity.fields.some((field) => field.name === "org_id")) {
          errors.push({
            message: `Entity "${entity.name}" must define an org_id field`,
            severity: "error",
            code: "PLUGIN.REQUIRE_ORG",
            loc: entity.loc,
          });
        }
      }
    }

    return errors;
  },
};
```

Plugin diagnostics run alongside the built-in parser and validator diagnostics.
`yeti validate` exits `3` when any of them are errors.

## Add or replace SQL

Return a string to replace the SQL, or an array of strings to append statements:

```js
export default {
  name: "grants",
  generate({ sql, dialect }) {
    if (dialect !== "postgres") return;

    return [sql, "GRANT SELECT ON ALL TABLES IN SCHEMA app TO reporting;"].join(
      "\n"
    );
  },
};
```

Returning an array appends the entries after the generated SQL. Returning a
string replaces it. Returning nothing leaves the SQL unchanged.

## Run plugins from the CLI

`generate`, `validate`, and `types` accept `--plugin`, repeatable:

```bash
yeti generate schema.yeti --plugin ./timestamps.mjs
yeti generate schema.yeti --plugin ./timestamps.mjs --plugin ./grants.mjs
yeti validate schema.yeti --plugin ./require-org.mjs
yeti types schema.yeti --plugin ./timestamps.mjs -o types.ts
```

Relative paths resolve from the current working directory. Package specifiers
work too:

```bash
yeti generate schema.yeti --plugin @acme/yeti-plugin
```

If a plugin throws, the CLI prints `Plugin error: ...` and exits `1`.

## Composition

Plugins run in the order you pass them. Each plugin sees the AST produced by the
previous one:

```bash
yeti generate schema.yeti --plugin ./timestamps.mjs --plugin ./grants.mjs
```

The timestamps plugin adds fields; the grants plugin sees the final SQL. This is
the same composition model as DBML output plugins and Prisma extensions.

## Use plugins from code

```ts
import { YetiParser } from "@yeti-org/parse";
import {
  applyAstPlugins,
  applyGeneratePlugins,
  definePlugin,
} from "@yeti-org/plugins";
import { PostgresGenerator } from "@yeti-org/pg-generator";

const plugin = definePlugin({
  name: "timestamps",
  transformAst(ast) {
    // ...
  },
});

const { ast, errors } = new YetiParser(source).parse();
const applied = applyAstPlugins(ast, [plugin], { dialect: "postgres" });
const diagnostics = [...errors, ...applied.diagnostics];

const sql = new PostgresGenerator().generateSQL(applied.ast);
const finalSql = applyGeneratePlugins(sql, applied.ast, [plugin], {
  dialect: "postgres",
});
```

The plugin package exports the types for `YetiPlugin`, `PluginContext`, and
`GeneratePluginContext`.

See the [plugin package README](../packages/plugins/README.md) for the API and
[CLI](cli.md#plugins) for the flags.
