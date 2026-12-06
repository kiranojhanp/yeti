<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/monaco.png" alt="@yeti/monaco" width="100%" />

# @yeti/monaco

Dependency-free Monaco language definitions for Yeti schemas.

```ts
import * as monaco from "monaco-editor";
import {
  yetiLanguage,
  yetiLanguageConfiguration,
  yetiMonarchLanguage,
} from "@yeti/monaco";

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

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and not published to npm yet. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
