<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/plugins.png" alt="@yeti-org/plugins" width="100%" />

Plugin API for Yeti schema tooling.

```ts
import { definePlugin } from "@yeti-org/plugins";

export default definePlugin({
  name: "timestamps",
  transformAst(ast) {
    for (const namespace of ast) {
      for (const entity of namespace.entities) {
        if (entity.fields.some((field) => field.name === "created_at")) {
          continue;
        }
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
  },
});
```

Hooks:

- `transformAst(ast, context)` — mutate or return a new AST
- `validate(ast, context)` — return additional diagnostics
- `generate({ ast, dialect, sql })` — return replacement SQL or extra statements

Run a plugin from the CLI:

```bash
yeti generate schema.yeti --plugin ./timestamps.mjs
yeti validate schema.yeti --plugin ./checks.mjs
yeti types schema.yeti --plugin ./timestamps.mjs
```

Plugins compose in order: each plugin sees the AST produced by the previous one.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
