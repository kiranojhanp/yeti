<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/validate.png" alt="@yeti-org/validate" width="100%" />

Semantic validation for Yeti schemas.

```ts
import { YetiParser } from "@yeti-org/parse";
import { validate } from "@yeti-org/validate";

const { ast } = new YetiParser(source).parse();
const diagnostics = validate(ast);
```

Diagnostics carry `code`, `severity`, `message`, and `loc`.

Rules include duplicate names, unknown attributes/types, missing or invalid
foreign keys, invalid referential actions, empty enums, and primary-key checks.
Unknown types are warnings so native/custom types still pass.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
