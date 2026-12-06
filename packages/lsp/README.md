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
