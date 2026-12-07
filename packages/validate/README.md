<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/validate.png" alt="@yeti/validate" width="100%" />

Semantic validation for Yeti schemas.

```ts
import { YetiParser } from "@yeti/parse";
import { validate } from "@yeti/validate";

const { ast } = new YetiParser(source).parse();
const diagnostics = validate(ast);
```

Diagnostics carry `code`, `severity`, `message`, and `loc`.

Rules include duplicate names, unknown attributes/types, missing or invalid
foreign keys, invalid referential actions, empty enums, and primary-key checks.
Unknown types are warnings so native/custom types still pass.

## Precomputed relation index

By default the validator re-runs relation analysis for every entity. On large
or relation-heavy schemas you can compute the relation fields once and pass them
in. The callback receives the fully expanded AST, so field identities match the
ones the validator sees.

```ts
import { analyzeRelations } from "@yeti/parse";
import { validate } from "@yeti/validate";

const diagnostics = validate(ast, {
  relationFields: (expanded) =>
    new Map(
      expanded.map((namespace) => [
        namespace.name,
        new Set(analyzeRelations(namespace).keys()),
      ])
    ),
});
```

The result is identical; only the repeated analysis is skipped. A WebAssembly
kernel can implement the same callback — see `bench/relations` for a measured
example.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and not published to npm yet. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
