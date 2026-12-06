<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/lsp.png" alt="@yeti/lsp" width="100%" />

# @yeti/lsp

Language server for Yeti schemas.

```bash
yeti-lsp
```

The server speaks LSP over stdio and provides:

- Diagnostics from the parser and semantic validator
- Document formatting via `@yeti/format`
- Completion for keywords, types, attributes, enums, entities, and FK targets
- Hover information for symbols
- Go-to-definition
- Rename symbol
- Document symbols

It can also be started with `yeti lsp`.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and not published to npm yet. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
