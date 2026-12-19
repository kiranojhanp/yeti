<img src="https://raw.githubusercontent.com/kiranojhanp/yeti/main/assets/banners/parse.png" alt="@yeti-org/parse" width="100%" />

Turn `.yeti` schema text into a typed AST. The parser keeps going after a
syntax error and reports every error with a line and column.

Part of the [Yeti](../../README.md) ecosystem. The packages are pre-1.0 and
published on npm under the `@yeti-org` scope.

## Usage

```ts
import { YetiParser } from "@yeti-org/parse";

const source = `
namespace app:
  entity users:
    id: serial @pk
    email: varchar(255)! @unique
`;

const { ast, errors } = new YetiParser(source).parse();

if (errors.length > 0) {
  for (const error of errors) {
    console.error(
      `${error.loc?.startLine}:${error.loc?.startColumn} ${error.code} ${error.message}`
    );
  }
}

console.log(ast[0]?.entities[0]?.fields[0]?.name); // "id"
```

## What you get

```ts
interface ParseResult {
  ast: Namespace[];
  errors: YetiError[];
}

interface YetiError {
  message: string;
  severity: "error" | "warning";
  code?: string;
  loc?: {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
    file?: string;
  };
}
```

The AST contains `Namespace`, `Entity`, `Field`, `Enum` (with `EnumMember`s),
`Attribute`, `Partial`, `TypeDeclaration` (alias or composite), `View`, and
`Ref` nodes, with top-level relationships resolved by `resolveRelationships`.
Every node carries an optional source location. Attribute parameters carry a
`paramKinds` array so consumers can tell `'42'` from `42` and `now()` from a
string.

See [Language](../../docs/language.md) for the syntax and
[Architecture](../../docs/architecture.md#parsing) for the parser internals.

## Error recovery

The parser uses Chevrotain's recovery mode. If one field is malformed, the rest
of the file still produces an AST and diagnostics. That is why the CLI can show
several errors at once instead of stopping at the first one.

## Comments

Comments are tokenized separately and attached to the AST after parsing:

```ts
import { YetiLexer } from "@yeti-org/parse";

const { tokens, groups, errors } = YetiLexer.tokenize(source);
```

`groups.comments` contains the comment tokens. The formatter uses them to keep
comments in place. This is lower-level than most users need.

## Language tooling

`parserInstance`, `YetiCstParser`, and the exported token types are available for
editor integrations that build on the CST instead of the AST. The VS Code
extension and language server use the higher-level parser.

## Related packages

- [`@yeti-org/validate`](../validate) — semantic checks
- [`@yeti-org/format`](../format) — canonical formatting
- [`@yeti-org/generator`](../generator) — SQL generation
- [Documentation index](../../docs/README.md)
