<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/format.png" alt="@yeti-org/format" width="100%" />

Canonical formatter for Yeti schemas.

```ts
import { formatSource } from "@yeti-org/format";

const { code, errors } = formatSource(source);
```

The formatter preserves full-line comments, inline comments on namespaces,
entities, enums, enum values, and fields, plus import lines. It canonicalizes
indentation, spacing, type arguments, nullability markers, and attribute order.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
