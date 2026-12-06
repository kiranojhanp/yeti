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
monaco.languages.setMonarchTokensProvider(
  yetiLanguage.id,
  yetiMonarchLanguage
);
monaco.languages.setLanguageConfiguration(
  yetiLanguage.id,
  yetiLanguageConfiguration
);
```

The package exports plain objects so it works with `monaco-editor`,
`@monaco-editor/react`, or any wrapper without pulling Monaco into your bundle.
