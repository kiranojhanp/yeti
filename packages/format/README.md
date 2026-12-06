<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/format.png" alt="@yeti/format" width="100%" />

# @yeti/format

Canonical formatter for Yeti schemas.

```ts
import { formatSource } from "@yeti/format";

const { code, errors } = formatSource(source);
```

The formatter preserves full-line comments, inline comments on namespaces,
entities, enums, enum values, and fields, plus import lines. It canonicalizes
indentation, spacing, type arguments, nullability markers, and attribute order.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and not published to npm yet. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
