<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/lsp.png" alt="@yeti-org/lsp" width="100%" />

Language server for Yeti schemas.

```bash
yeti-lsp
```

The server speaks LSP over stdio and provides:

- Diagnostics from the parser and semantic validator
- Document formatting via `@yeti-org/format`
- Completion for keywords, types, attributes, enums, entities, and FK targets
- Hover information for symbols
- Go-to-definition
- Rename symbol
- Document symbols
- Multi-file projects: `use * from` and `import` resolve across files
- Incomplete documents: half-typed refs, attributes, and imports produce
  diagnostics instead of crashing the server

It can also be started with `yeti lsp`.

---

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and published on npm under the `@yeti-org` scope. See the [documentation index](../../docs/README.md) and [contributing guide](../../CONTRIBUTING.md).
