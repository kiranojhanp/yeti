# @yeti/format

Canonical formatter for Yeti schemas.

```ts
import { formatSource } from "@yeti/format";

const { code, errors } = formatSource(source);
```

The formatter preserves full-line comments, inline comments on namespaces,
entities, enums, enum values, and fields, plus import lines. It canonicalizes
indentation, spacing, type arguments, nullability markers, and attribute order.
