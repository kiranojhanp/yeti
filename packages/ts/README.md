# @yeti/ts

Generate TypeScript types and Zod schemas from Yeti schemas.

```ts
import { YetiParser } from "@yeti/parse";
import { generateTypes, generateZod } from "@yeti/ts";

const { ast } = new YetiParser(source).parse();

const types = generateTypes(ast);
const zod = generateZod(ast);
```

Nullability follows the schema: fields are `T | null` unless they are marked
`!` / `@not_null` or are part of the primary key. Enums become string unions
(TypeScript) or `z.enum(...)` (Zod). When a schema has multiple namespaces,
type names are prefixed with the namespace to avoid collisions.
