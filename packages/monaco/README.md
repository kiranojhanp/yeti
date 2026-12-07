<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/monaco.png" alt="@yeti-org/monaco" width="100%" />

Dependency-free Monaco language definitions for Yeti schemas.

```ts
import * as monaco from "monaco-editor";
import {
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "@yeti-org/monaco";

monaco.languages.register(yetiLanguage);
monaco.languages.setMonarchTokensProvider(yetiLanguage.id, yetiMonarchLanguage);
monaco.languages.setLanguageConfiguration(
  yetiLanguage.id,
  yetiLanguageConfiguration
);
```

The package exports plain objects so it works with `monaco-editor`,
`@monaco-editor/react`, or any wrapper without pulling Monaco into your bundle.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
