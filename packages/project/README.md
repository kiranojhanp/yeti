# @yeti/project

Load multi-file Yeti schema projects.

```yeti
use * from './base'

namespace app:
  entity posts:
    id: serial @pk
    user_id: integer @fk(> users.id)
```

```ts
import { loadProject } from "@yeti/project";

const { ast, errors } = loadProject("schema/main.yeti");
```

Imports are relative to the importing file and may omit the `.yeti` extension.
`use * from './file'` and `import './file'` are supported. Imported namespaces
are merged; duplicate names are reported by `@yeti/validate`. Cycles and missing
files produce `PROJECT.IMPORT_CYCLE` / `PROJECT.IMPORT_NOT_FOUND` diagnostics.
