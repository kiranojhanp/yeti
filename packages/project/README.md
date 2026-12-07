<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/project.png" alt="@yeti-org/project" width="100%" />

Load multi-file Yeti schema projects.

```yeti
use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
```

```ts
import { loadProject } from "@yeti-org/project";

const { ast, errors } = loadProject("schema/main.yeti");
```

Imports are relative to the importing file and may omit the `.yeti` extension.
`use * from './file'` and `import './file'` are supported. Imported namespaces
are merged; duplicate names are reported by `@yeti-org/validate`. Cycles and missing
files produce `PROJECT.IMPORT_CYCLE` / `PROJECT.IMPORT_NOT_FOUND` diagnostics.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
