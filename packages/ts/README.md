<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/ts.png" alt="@yeti-org/ts" width="100%" />

Generate TypeScript types and Zod schemas from Yeti schemas.

```ts
import { YetiParser } from "@yeti-org/parse";
import { generateTypes, generateZod } from "@yeti-org/ts";

const { ast } = new YetiParser(source).parse();

const types = generateTypes(ast);
const zod = generateZod(ast);
```

Nullability follows the schema: fields are `T | null` unless they are marked
`!` / `@not_null` or are part of the primary key. Enums become string unions
(TypeScript) or `z.enum(...)` (Zod). When a schema has multiple namespaces,
type names are prefixed with the namespace to avoid collisions.

Validation attributes such as `@email`, `@length`, and `@gte` become Zod
validators. Zod output also derives `XInsertSchema` and `XUpdateSchema` from a
shared base object: generated and lifecycle fields are omitted, nullable and
defaulted fields are optional on insert, and update fields are all optional.
`///` doc comments and lifecycle attributes become JSDoc. Type
aliases (`type email = varchar(255)`) become named types, composite types
(`type address:`) become interfaces and Zod objects, and views become read-only
types. Top-level refs (`ref posts.author_id > users.id`) and entity-typed
relation fields become optional relationship properties in TypeScript; Zod
includes them when you pass `{ relations: true }` to `generateZod`.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
