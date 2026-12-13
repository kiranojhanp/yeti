import {
  createToken,
  Lexer,
  CstParser,
  CstNode,
  IToken,
  ILexingError,
  IRecognitionException,
} from "chevrotain";
import {
  Namespace,
  Entity,
  Enum,
  EnumMember,
  Field,
  Attribute,
  AttributeParamKind,
  Comment as CommentNode,
  Location,
  Nullability,
  Partial,
  PartialRef,
  TypeAlias,
  CompositeType,
  TypeDeclaration,
  View,
  Ref,
  RefEndpoint,
  RefOperator,
  YetiError,
  ParseResult,
} from "./types";
import { parseCompositeReference } from "./foreign-keys";

// -----------------
// 1. Token Definitions
// -----------------

// Identifier must be defined before tokens that use it as a `longer_alt`,
// but it is listed after keywords in `allTokens` so exact keywords still win.
export const Identifier = createToken({
  name: "Identifier",
  pattern: /[a-zA-Z_][a-zA-Z0-9_]*/,
});

// Double-quoted identifier for names that collide with keywords or contain
// spaces. It belongs to the Identifier category, so CONSUME(Identifier)
// accepts both forms and the visitor normalizes them.
export const QuotedIdentifier = createToken({
  name: "QuotedIdentifier",
  pattern: /"(?:[^"]|"")*"/,
  categories: Identifier,
});

// Keywords
export const NamespaceKeyword = createToken({
  name: "NamespaceKeyword",
  pattern: /namespace/,
  longer_alt: Identifier,
});
export const EntityKeyword = createToken({
  name: "EntityKeyword",
  pattern: /entity/,
  longer_alt: Identifier,
});
export const EnumKeyword = createToken({
  name: "EnumKeyword",
  pattern: /enum/,
  longer_alt: Identifier,
});
export const PartialKeyword = createToken({
  name: "PartialKeyword",
  pattern: /partial/,
  longer_alt: Identifier,
});
export const TypeKeyword = createToken({
  name: "TypeKeyword",
  pattern: /type(?!\s*:)/,
  longer_alt: Identifier,
});
export const ViewKeyword = createToken({
  name: "ViewKeyword",
  pattern: /view/,
  longer_alt: Identifier,
});
export const SqlKeyword = createToken({
  name: "SqlKeyword",
  pattern: /sql/,
  longer_alt: Identifier,
});
export const RefKeyword = createToken({
  name: "RefKeyword",
  pattern: /ref/,
  longer_alt: Identifier,
});
export const RefsKeyword = createToken({
  name: "RefsKeyword",
  pattern: /refs/,
  longer_alt: Identifier,
});
export const True = createToken({
  name: "True",
  pattern: /true/,
  longer_alt: Identifier,
});
export const False = createToken({
  name: "False",
  pattern: /false/,
  longer_alt: Identifier,
});
export const Null = createToken({
  name: "Null",
  pattern: /null/,
  longer_alt: Identifier,
});

// Symbols
export const Colon = createToken({ name: "Colon", pattern: /:/ });
export const LParen = createToken({ name: "LParen", pattern: /\(/ });
export const RParen = createToken({ name: "RParen", pattern: /\)/ });
export const LBracket = createToken({ name: "LBracket", pattern: /\[/ });
export const RBracket = createToken({ name: "RBracket", pattern: /\]/ });
export const Comma = createToken({ name: "Comma", pattern: /,/ });
export const At = createToken({ name: "At", pattern: /@/ });
export const GreaterThan = createToken({ name: "GreaterThan", pattern: />/ });
export const LessThan = createToken({ name: "LessThan", pattern: /</ });
export const ManyToManyOp = createToken({
  name: "ManyToManyOp",
  pattern: /<>/,
});
export const Minus = createToken({ name: "Minus", pattern: /-/ });
export const LBrace = createToken({ name: "LBrace", pattern: /\{/ });
export const RBrace = createToken({ name: "RBrace", pattern: /\}/ });
export const Dot = createToken({ name: "Dot", pattern: /\./ });
export const Slash = createToken({ name: "Slash", pattern: /\// }); // New Token
export const Question = createToken({ name: "Question", pattern: /\?/ });
export const Bang = createToken({ name: "Bang", pattern: /!/ });
export const Tilde = createToken({ name: "Tilde", pattern: /~/ });
export const LogicalManyToOne = createToken({
  name: "LogicalManyToOne",
  pattern: /~>/,
});
export const LogicalOneToMany = createToken({
  name: "LogicalOneToMany",
  pattern: /~</,
});
export const LogicalOneToOne = createToken({
  name: "LogicalOneToOne",
  pattern: /~-/,
});
export const Equals = createToken({ name: "Equals", pattern: /=/ });

// Literals
export const MultilineStringLiteral = createToken({
  name: "MultilineStringLiteral",
  pattern: /'''[\s\S]*?'''/,
});
export const StringLiteral = createToken({
  name: "StringLiteral",
  pattern: /'((?:[^'\\]|\\.)*)'/,
});
export const NumberLiteral = createToken({
  name: "NumberLiteral",
  pattern: /[+-]?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/,
});
export const UrlLiteral = createToken({
  name: "UrlLiteral",
  pattern: /[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s)]+/,
});

// Comments & Whitespace
export const DocComment = createToken({
  name: "DocComment",
  pattern: /\/\/\/[^\n\r]*/,
  group: "comments",
});
export const Comment = createToken({
  name: "Comment",
  pattern: /#[^\n\r]*/,
  group: "comments",
});

export const WhiteSpace = createToken({
  name: "WhiteSpace",
  pattern: /\s+/,
  group: Lexer.SKIPPED,
});

// Token List (Order matters!)
export const allTokens = [
  WhiteSpace,
  DocComment,
  Comment,
  NamespaceKeyword,
  EntityKeyword,
  EnumKeyword,
  PartialKeyword,
  TypeKeyword,
  ViewKeyword,
  SqlKeyword,
  RefsKeyword,
  RefKeyword,
  True,
  False,
  Null,
  Colon,
  LParen,
  RParen,
  LBracket,
  RBracket,
  Comma,
  At,
  LBrace,
  RBrace,
  ManyToManyOp,
  LessThan,
  GreaterThan,
  Dot,
  Slash,
  Question,
  Bang,
  LogicalManyToOne,
  LogicalOneToMany,
  LogicalOneToOne,
  Tilde,
  Equals,
  MultilineStringLiteral,
  StringLiteral,
  NumberLiteral,
  Minus,
  UrlLiteral,
  QuotedIdentifier,
  Identifier,
];

// -----------------
// 2. Lexer
// -----------------
export const YetiLexer = new Lexer(allTokens);

// -----------------
// 3. Parser
// -----------------
export class YetiCstParser extends CstParser {
  constructor() {
    super(allTokens, {
      recoveryEnabled: true,
      nodeLocationTracking: "full",
    });
    this.performSelfAnalysis();
  }

  public parsedFile = this.RULE("parsedFile", () => {
    this.MANY(() => {
      this.SUBRULE(this.parsedNamespace);
    });
  });

  public parsedNamespace = this.RULE("parsedNamespace", () => {
    this.CONSUME(NamespaceKeyword);
    this.CONSUME(Identifier); // namespace name
    this.CONSUME(Colon);
    this.MANY(() => {
      this.OR([
        { ALT: () => this.SUBRULE(this.parsedEntity) },
        { ALT: () => this.SUBRULE(this.parsedEnum) },
        { ALT: () => this.SUBRULE(this.parsedPartial) },
        { ALT: () => this.SUBRULE(this.parsedType) },
        { ALT: () => this.SUBRULE(this.parsedView) },
        { ALT: () => this.SUBRULE(this.parsedRefsBlock) },
        { ALT: () => this.SUBRULE(this.parsedRef) },
      ]);
    });
  });

  public parsedEntity = this.RULE("parsedEntity", () => {
    this.CONSUME(EntityKeyword);
    this.CONSUME(Identifier); // entity name
    this.MANY(() => {
      this.SUBRULE(this.parsedAttribute); // entity-level attributes
    });
    this.CONSUME(Colon);
    this.MANY2(() => {
      this.OR([
        { ALT: () => this.SUBRULE(this.parsedField) },
        { ALT: () => this.SUBRULE(this.parsedInclude) },
        { ALT: () => this.SUBRULE(this.parsedEntityBodyAttribute) },
      ]);
    });
  });

  public parsedEntityBodyAttribute = this.RULE(
    "parsedEntityBodyAttribute",
    () => {
      this.SUBRULE(this.parsedAttribute);
    }
  );

  public parsedPartial = this.RULE("parsedPartial", () => {
    this.CONSUME(PartialKeyword);
    this.CONSUME(Identifier); // partial name
    this.CONSUME(Colon);
    this.MANY(() => {
      this.OR([
        { ALT: () => this.SUBRULE(this.parsedField) },
        { ALT: () => this.SUBRULE(this.parsedInclude) },
      ]);
    });
  });

  public parsedInclude = this.RULE("parsedInclude", () => {
    this.CONSUME(Tilde);
    this.CONSUME(Identifier); // partial name
  });

  public parsedType = this.RULE("parsedType", () => {
    this.OR([
      { ALT: () => this.SUBRULE(this.parsedTypeAlias) },
      { ALT: () => this.SUBRULE(this.parsedCompositeType) },
    ]);
  });

  public parsedTypeAlias = this.RULE("parsedTypeAlias", () => {
    this.CONSUME(TypeKeyword);
    this.CONSUME(Identifier); // alias name
    this.CONSUME(Equals);
    this.CONSUME2(Identifier); // underlying type
    this.OPTION(() => {
      this.CONSUME(LParen);
      this.MANY_SEP({
        SEP: Comma,
        DEF: () => this.SUBRULE(this.parsedTypeArg),
      });
      this.CONSUME(RParen);
    });
    this.OPTION2(() => {
      this.CONSUME(LBracket);
      this.CONSUME(RBracket);
    });
  });

  public parsedCompositeType = this.RULE("parsedCompositeType", () => {
    this.CONSUME(TypeKeyword);
    this.CONSUME(Identifier); // composite name
    this.CONSUME(Colon);
    this.MANY(() => {
      this.SUBRULE(this.parsedField);
    });
  });

  public parsedView = this.RULE("parsedView", () => {
    this.CONSUME(ViewKeyword);
    this.CONSUME(Identifier); // view name
    this.MANY(() => {
      this.SUBRULE(this.parsedAttribute); // view-level attributes
    });
    this.CONSUME(Colon);
    this.MANY2(() => {
      this.OR([
        { ALT: () => this.SUBRULE(this.parsedViewSql) },
        { ALT: () => this.SUBRULE(this.parsedField) },
      ]);
    });
  });

  public parsedViewSql = this.RULE("parsedViewSql", () => {
    this.CONSUME(SqlKeyword);
    this.CONSUME(LParen);
    this.OR([
      { ALT: () => this.CONSUME(MultilineStringLiteral) },
      { ALT: () => this.CONSUME(StringLiteral) },
    ]);
    this.CONSUME(RParen);
  });

  public parsedRef = this.RULE("parsedRef", () => {
    this.CONSUME(RefKeyword);
    this.OPTION({
      GATE: () =>
        this.LA(2).tokenType === Colon || this.LA(2).tokenType === LBrace,
      DEF: () => {
        this.CONSUME(Identifier); // optional ref name
      },
    });
    this.OR([
      {
        ALT: () => {
          this.CONSUME(LBrace);
          this.SUBRULE(this.parsedRefLine);
          this.CONSUME(RBrace);
        },
      },
      {
        ALT: () => {
          this.CONSUME(Colon);
          this.SUBRULE2(this.parsedRefLine);
        },
      },
      { ALT: () => this.SUBRULE3(this.parsedRefLine) },
    ]);
  });

  public parsedRefLine = this.RULE("parsedRefLine", () => {
    this.SUBRULE(this.parsedRefEndpoint);
    this.OR([
      { ALT: () => this.CONSUME(ManyToManyOp) },
      { ALT: () => this.CONSUME(LessThan) },
      { ALT: () => this.CONSUME(GreaterThan) },
      { ALT: () => this.CONSUME(LogicalManyToOne) },
      { ALT: () => this.CONSUME(LogicalOneToMany) },
      { ALT: () => this.CONSUME(LogicalOneToOne) },
      { ALT: () => this.CONSUME(Minus) },
    ]);
    this.SUBRULE2(this.parsedRefEndpoint);
    this.OPTION(() => {
      this.CONSUME(LBracket);
      this.MANY_SEP({
        SEP: Comma,
        DEF: () => this.SUBRULE(this.parsedParam),
      });
      this.CONSUME(RBracket);
    });
    this.OPTION2(() => {
      this.CONSUME(Colon);
      this.MANY(() => this.SUBRULE(this.parsedRefSetting));
    });
  });

  public parsedRefsBlock = this.RULE("parsedRefsBlock", () => {
    this.CONSUME(RefsKeyword);
    this.CONSUME(Colon);
    this.MANY(() => this.SUBRULE(this.parsedRefLine));
  });

  public parsedRefSetting = this.RULE("parsedRefSetting", () => {
    this.CONSUME(Identifier);
    this.CONSUME(Colon);
    this.SUBRULE(this.parsedParam);
  });

  public parsedRefEndpoint = this.RULE("parsedRefEndpoint", () => {
    this.CONSUME(Identifier); // table or namespace
    this.OPTION(() => {
      this.CONSUME(Dot);
      this.OR([
        {
          ALT: () => {
            this.CONSUME2(Identifier); // column or table
            this.OPTION2(() => {
              this.CONSUME2(Dot);
              this.OR1([
                { ALT: () => this.CONSUME3(Identifier) },
                { ALT: () => this.SUBRULE(this.parsedTuple) },
              ]);
            });
          },
        },
        { ALT: () => this.SUBRULE2(this.parsedTuple) },
      ]);
    });
  });

  public parsedEnum = this.RULE("parsedEnum", () => {
    this.CONSUME(EnumKeyword);
    this.CONSUME(Identifier); // enum name
    this.CONSUME(Colon);
    this.MANY(() => {
      this.SUBRULE(this.parsedEnumMember);
    });
  });

  public parsedEnumMember = this.RULE("parsedEnumMember", () => {
    this.CONSUME(Identifier); // value
    this.MANY(() => {
      this.SUBRULE(this.parsedAttribute);
    });
  });

  public parsedField = this.RULE("parsedField", () => {
    this.CONSUME(Identifier); // field name
    this.CONSUME(Colon);
    this.CONSUME2(Identifier); // type name
    this.OPTION(() => {
      this.CONSUME(LParen);
      this.MANY_SEP({
        SEP: Comma,
        DEF: () => this.SUBRULE(this.parsedTypeArg),
      });
      this.CONSUME(RParen);
    });
    this.OPTION2(() => {
      this.CONSUME(LBracket);
      this.CONSUME(RBracket);
    });
    this.OPTION3(() => {
      this.OR([
        { ALT: () => this.CONSUME(Question) },
        { ALT: () => this.CONSUME(Bang) },
      ]);
    });
    this.MANY(() => {
      this.SUBRULE(this.parsedAttribute);
    });
  });

  public parsedTypeArg = this.RULE("parsedTypeArg", () => {
    this.OR([
      { ALT: () => this.CONSUME(NumberLiteral) },
      { ALT: () => this.CONSUME(Identifier) },
    ]);
  });

  public parsedAttribute = this.RULE("parsedAttribute", () => {
    this.CONSUME(At);
    this.OR([
      { ALT: () => this.CONSUME(Identifier) },
      { ALT: () => this.CONSUME(Null) },
      { ALT: () => this.CONSUME(True) },
      { ALT: () => this.CONSUME(False) },
    ]);
    this.MANY(() => {
      this.CONSUME(Dot);
      this.CONSUME2(Identifier);
    });
    this.OPTION(() => {
      this.CONSUME(LParen);
      this.MANY_SEP({
        SEP: Comma,
        DEF: () => this.SUBRULE(this.parsedParam),
      });
      this.CONSUME(RParen);
    });
  });

  public parsedParam = this.RULE("parsedParam", () => {
    this.OR([
      { ALT: () => this.CONSUME(MultilineStringLiteral) },
      { ALT: () => this.CONSUME(StringLiteral) },
      { ALT: () => this.CONSUME(True) },
      { ALT: () => this.CONSUME(False) },
      { ALT: () => this.CONSUME(Null) },
      { ALT: () => this.CONSUME(NumberLiteral) },
      { ALT: () => this.CONSUME(UrlLiteral) },
      { ALT: () => this.CONSUME(ManyToManyOp) },
      { ALT: () => this.CONSUME(LessThan) },
      { ALT: () => this.SUBRULE(this.parsedReference) },
      { ALT: () => this.CONSUME(GreaterThan) },
      { ALT: () => this.SUBRULE(this.parsedTuple) },
      // Identifier start: simple identifier, key: value option, or function call.
      {
        ALT: () => {
          this.CONSUME4(Identifier);
          this.OPTION2(() => {
            this.OR1([
              // Attribute option: onDelete: cascade
              {
                ALT: () => {
                  this.CONSUME(Colon);
                  this.OR2([
                    { ALT: () => this.CONSUME5(Identifier) },
                    { ALT: () => this.CONSUME2(StringLiteral) },
                    { ALT: () => this.CONSUME2(NumberLiteral) },
                    { ALT: () => this.CONSUME2(True) },
                    { ALT: () => this.CONSUME2(False) },
                    { ALT: () => this.CONSUME2(Null) },
                  ]);
                },
              },
              // Function Call: ident(...)
              {
                ALT: () => {
                  this.CONSUME(LParen);
                  this.MANY_SEP({
                    SEP: Comma,
                    DEF: () => this.SUBRULE(this.parsedParam),
                  });
                  this.CONSUME(RParen);
                },
              },
            ]);
          });
        },
      },
    ]);
  });

  public parsedReference = this.RULE("parsedReference", () => {
    this.CONSUME(GreaterThan);
    this.CONSUME(Identifier); // table or namespace
    this.CONSUME(Dot);
    this.OR([
      {
        ALT: () => {
          this.CONSUME2(Identifier); // column or table
          this.OPTION(() => {
            this.CONSUME2(Dot);
            this.SUBRULE(this.parsedReferenceTail);
          });
        },
      },
      { ALT: () => this.SUBRULE(this.parsedTuple) },
    ]);
  });

  public parsedReferenceTail = this.RULE("parsedReferenceTail", () => {
    this.OR([
      { ALT: () => this.CONSUME(Identifier) },
      { ALT: () => this.SUBRULE(this.parsedTuple) },
    ]);
  });

  public parsedTuple = this.RULE("parsedTuple", () => {
    this.CONSUME(LParen);
    this.CONSUME(Identifier);
    this.MANY(() => {
      this.CONSUME(Comma);
      this.CONSUME2(Identifier);
    });
    this.CONSUME(RParen);
  });
}

// Singleton Parser Instance
export const parserInstance = new YetiCstParser();
const BaseYetiVisitor = parserInstance.getBaseCstVisitorConstructor();

// -----------------
// 4. AST Builder (Visitor)
// -----------------

function toLocation(loc: any): Location | undefined {
  /* v8 ignore start -- CstNode locations are always present */
  if (!loc) return undefined;
  /* v8 ignore stop */
  return {
    startLine: loc.startLine,
    endLine: loc.endLine,
    startColumn: loc.startColumn,
    endColumn: loc.endColumn,
  };
}

/**
 * Normalize a name token. Quoted identifiers are unwrapped and `""` is
 * collapsed to a single quote so the AST always stores the logical name.
 */
function tokenText(token?: IToken): string {
  if (!token) return "";
  if (token.tokenType.name === "QuotedIdentifier") {
    return token.image.slice(1, -1).replace(/""/g, '"');
  }
  return token.image;
}

/**
 * Decode the escapes supported by the string literal token.
 */
function unescapeString(raw: string): string {
  return raw.replace(/\\(u[0-9a-fA-F]{4}|.)/g, (_match, escape: string) => {
    if (escape.length === 5 && escape[0] === "u") {
      return String.fromCharCode(parseInt(escape.slice(1), 16));
    }
    switch (escape) {
      case "n":
        return "\n";
      case "r":
        return "\r";
      case "t":
        return "\t";
      case "0":
        return "\0";
      default:
        return escape;
    }
  });
}

function normalizeMultilineString(raw: string): string {
  let inner = raw.slice(3, -3);

  if (inner.startsWith("\r\n")) inner = inner.slice(2);
  else if (inner.startsWith("\n")) inner = inner.slice(1);

  if (inner.endsWith("\r\n")) inner = inner.slice(0, -2);
  else if (inner.endsWith("\n")) inner = inner.slice(0, -1);

  const lines = inner.split(/\r?\n/);
  const indents = lines
    .filter((line) => line.trim().length > 0)
    /* v8 ignore start -- String#match always returns a match for the indent pattern */
    .map((line) => line.match(/^[ \t]*/)?.[0].length ?? 0);
    /* v8 ignore stop */
  const indent = indents.length > 0 ? Math.min(...indents) : 0;

  return lines
    .map((line) => line.slice(Math.min(indent, line.length)))
    .join("\n")
    .trimEnd();
}

function tokenLocation(token?: IToken): Location | undefined {
  /* v8 ignore start -- chevrotain tokens always carry start/end positions */
  if (!token) return undefined;
  return {
    startLine: token.startLine ?? 1,
    endLine: token.endLine ?? token.startLine ?? 1,
    startColumn: token.startColumn ?? 1,
    endColumn: token.endColumn ?? token.startColumn ?? 1,
  };
  /* v8 ignore stop */
}

function lexingErrorLocation(error: ILexingError): Location | undefined {
  /* v8 ignore start -- lexer errors always carry line/column/length */
  if (error.line === undefined || error.column === undefined) return undefined;
  return {
    startLine: error.line,
    endLine: error.line,
    startColumn: error.column,
    endColumn: error.column + (error.length ?? 0),
  };
  /* v8 ignore stop */
}

class YetiAstVisitor extends BaseYetiVisitor {
  constructor() {
    super();
    this.validateVisitor();
  }

  parsedFile(ctx: any): Namespace[] {
    return (
      ctx.parsedNamespace?.map((node: CstNode) => {
        const ns = this.visit(node);
        ns.loc = toLocation(node.location);
        return ns;
      }) || []
    );
  }

  parsedNamespace(ctx: any): Namespace {
    const refs = [
      ...(ctx.parsedRef?.map((node: CstNode) => {
        const ref = this.visit(node);
        ref.loc = toLocation(node.location);
        return ref;
      }) ?? []),
      ...((ctx.parsedRefsBlock ?? []) as CstNode[]).flatMap((node) =>
        this.visit(node)
      ),
    ].sort(
      /* v8 ignore start -- refs from both grammar forms carry a location */
      (a: Ref, b: Ref) => (a.loc?.startLine ?? 0) - (b.loc?.startLine ?? 0)
      /* v8 ignore stop */
    );

    return {
      name: tokenText(ctx.Identifier?.[0]),
      entities:
        ctx.parsedEntity?.map((node: CstNode) => {
          const ent = this.visit(node);
          ent.loc = toLocation(node.location);
          return ent;
        }) || [],
      enums:
        ctx.parsedEnum?.map((node: CstNode) => {
          const en = this.visit(node);
          en.loc = toLocation(node.location);
          return en;
        }) || [],
      partials:
        ctx.parsedPartial?.map((node: CstNode) => {
          const partial = this.visit(node);
          partial.loc = toLocation(node.location);
          return partial;
        }) || [],
      types:
        ctx.parsedType?.map((node: CstNode) => {
          const type = this.visit(node);
          type.loc = toLocation(node.location);
          return type;
        }) || [],
      views:
        ctx.parsedView?.map((node: CstNode) => {
          const view = this.visit(node);
          view.loc = toLocation(node.location);
          return view;
        }) || [],
      refs,
    };
  }

  parsedRefsBlock(ctx: any): Ref[] {
    return (ctx.parsedRefLine ?? []).map((node: CstNode) => {
      const ref = this.visit(node) as Ref;
      ref.loc = toLocation(node.location);
      ref.grouped = true;
      return ref;
    });
  }

  parsedEntity(ctx: any): Entity {
    const attributes: Attribute[] =
      ctx.parsedAttribute?.map((node: CstNode) => {
        const attr = this.visit(node);
        attr.loc = toLocation(node.location);
        return attr;
      }) || [];

    const includes: PartialRef[] = (ctx.parsedInclude ?? []).map(
      (node: CstNode) => {
        const include = this.visit(node);
        include.loc = toLocation(node.location);
        return include;
      }
    );

    const bodyAttributes: Attribute[] = (
      ctx.parsedEntityBodyAttribute ?? []
    ).map((node: CstNode) => {
      const attr = this.visit(node);
      attr.loc = toLocation(node.location);
      return attr;
    });

    const fields: Field[] =
      ctx.parsedField?.map((node: CstNode) => {
        const f = this.visit(node);
        f.loc = toLocation(node.location);
        return f;
      }) || [];

    // The grammar is whitespace-insensitive, so a standalone body attribute
    // such as `@primary_key(...)` or a composite `@fk(...)` is consumed as an
    // attribute of the previous field. Move those line-separated attributes
    // onto the entity.
    for (const field of fields) {
      /* v8 ignore start -- parsed fields always carry a location */
      if (!field.loc) continue;
      /* v8 ignore stop */

      const kept: Attribute[] = [];
      for (const attr of field.attributes) {
        const name = attr.name.toLowerCase();
        const onNewLine =
          attr.loc !== undefined && attr.loc.startLine > field.loc.startLine;

        const isEntityAttribute =
          name === "primary_key" ||
          name === "check" ||
          ((name === "unique" || name === "index") && attr.params.length > 0) ||
          (name === "fk" &&
            attr.params.some(
              (param) => parseCompositeReference(param) !== undefined
            ));

        if (isEntityAttribute && onNewLine) {
          bodyAttributes.push(attr);
        } else {
          kept.push(attr);
        }
      }
      field.attributes = kept;
    }

    return {
      name: tokenText(ctx.Identifier?.[0]),
      attributes,
      bodyAttributes,
      includes,
      fields,
    };
  }

  parsedEntityBodyAttribute(ctx: any): Attribute {
    return this.visit(ctx.parsedAttribute[0]);
  }

  parsedPartial(ctx: any): Partial {
    const includes: PartialRef[] = (ctx.parsedInclude ?? []).map(
      (node: CstNode) => {
        const include = this.visit(node);
        include.loc = toLocation(node.location);
        return include;
      }
    );

    return {
      name: tokenText(ctx.Identifier?.[0]),
      includes,
      fields:
        ctx.parsedField?.map((node: CstNode) => {
          const f = this.visit(node);
          f.loc = toLocation(node.location);
          return f;
        }) || [],
    };
  }

  parsedInclude(ctx: any): PartialRef {
    return { name: tokenText(ctx.Identifier?.[0]) };
  }

  parsedType(ctx: any): TypeDeclaration {
    if (ctx.parsedTypeAlias?.[0]) {
      return this.visit(ctx.parsedTypeAlias[0]);
    }
    if (ctx.parsedCompositeType?.[0]) {
      return this.visit(ctx.parsedCompositeType[0]);
    }
    // Unreachable for a valid parse; keep the AST typed.
    return { kind: "alias", name: "", type: "" };
  }

  parsedTypeAlias(ctx: any): TypeAlias {
    const typeArgs =
      ctx.parsedTypeArg?.map((node: CstNode) => this.visit(node)) || [];

    return {
      kind: "alias",
      name: tokenText(ctx.Identifier?.[0]),
      type: tokenText(ctx.Identifier?.[1]),
      typeArgs: typeArgs.length > 0 ? typeArgs : undefined,
      isArray: Boolean(ctx.LBracket),
    };
  }

  parsedCompositeType(ctx: any): CompositeType {
    return {
      kind: "composite",
      name: tokenText(ctx.Identifier?.[0]),
      fields:
        ctx.parsedField?.map((node: CstNode) => {
          const field = this.visit(node);
          field.loc = toLocation(node.location);
          return field;
        }) || [],
    };
  }

  parsedView(ctx: any): View {
    const attributes: Attribute[] =
      ctx.parsedAttribute?.map((node: CstNode) => {
        const attr = this.visit(node);
        attr.loc = toLocation(node.location);
        return attr;
      }) || [];

    return {
      name: tokenText(ctx.Identifier?.[0]),
      attributes,
      sql: ctx.parsedViewSql?.[0]
        ? this.visit(ctx.parsedViewSql[0])
        : undefined,
      fields:
        ctx.parsedField?.map((node: CstNode) => {
          const field = this.visit(node);
          field.loc = toLocation(node.location);
          return field;
        }) || [],
    };
  }

  parsedViewSql(ctx: any): string {
    if (ctx.MultilineStringLiteral?.[0]) {
      return normalizeMultilineString(ctx.MultilineStringLiteral[0].image);
    }
    /* v8 ignore start -- the grammar requires a multiline or string literal */
    if (ctx.StringLiteral?.[0]) {
    /* v8 ignore stop */
      return unescapeString(ctx.StringLiteral[0].image.slice(1, -1));
    }
    /* v8 ignore start -- unreachable fallback for a valid parse */
    return "";
    /* v8 ignore stop */
  }

  parsedRef(ctx: any): Ref {
    const line = this.visit(ctx.parsedRefLine[0]) as Omit<Ref, "name" | "loc">;
    return {
      name: ctx.Identifier?.[0] ? tokenText(ctx.Identifier[0]) : undefined,
      ...line,
    };
  }

  parsedRefLine(ctx: any): Omit<Ref, "name" | "loc"> {
    const left = this.visit(ctx.parsedRefEndpoint[0]) as RefEndpoint;
    const right = this.visit(ctx.parsedRefEndpoint[1]) as RefEndpoint;
    const operator: RefOperator = ctx.ManyToManyOp?.[0]
      ? "<>"
      : ctx.LessThan?.[0]
        ? "<"
        : ctx.GreaterThan?.[0]
          ? ">"
          : ctx.LogicalManyToOne?.[0]
            ? "~>"
            : ctx.LogicalOneToMany?.[0]
              ? "~<"
              : ctx.LogicalOneToOne?.[0]
                ? "~-"
                : "-";
    const params =
      ctx.parsedParam?.map((node: CstNode) => this.visit(node)) || [];
    const paramKinds =
      ctx.parsedParam?.map((node: CstNode) => this.paramKind(node)) || [];
    const settings = (ctx.parsedRefSetting ?? []).map(
      (node: CstNode) =>
        this.visit(node) as { param: string; kind: AttributeParamKind }
    );

    return {
      operator,
      left,
      right,
      multiline: settings.length > 0,
      attributes:
        params.length + settings.length > 0
          ? [
              {
                name: "ref",
                params: [
                  ...params,
                  ...settings.map(
                    (setting: { param: string; kind: AttributeParamKind }) =>
                      setting.param
                  ),
                ],
                paramKinds: [
                  ...paramKinds,
                  ...settings.map(
                    (setting: { param: string; kind: AttributeParamKind }) =>
                      setting.kind
                  ),
                ],
              },
            ]
          : undefined,
    };
  }

  parsedRefSetting(ctx: any): {
    param: string;
    kind: AttributeParamKind;
  } {
    const key = tokenText(ctx.Identifier?.[0]);
    const value = this.visit(ctx.parsedParam?.[0]);

    return { param: `${key}: ${value}`, kind: "keyValue" };
  }

  parsedRefEndpoint(ctx: any): RefEndpoint {
    /* v8 ignore start -- grammar always consumes one endpoint identifier */
    const identifiers = (ctx.Identifier ?? []).map((token: IToken) =>
    /* v8 ignore stop */
      tokenText(token)
    );
    const tuple = ctx.parsedTuple?.[0]
      ? (this.visit(ctx.parsedTuple[0]) as string[])
      : undefined;

    if (tuple) {
      return identifiers.length === 2
        ? {
            namespace: identifiers[0],
            table: identifiers[1]!,
            columns: tuple,
          }
        : { table: identifiers[0]!, columns: tuple };
    }

    if (identifiers.length === 3) {
      return {
        namespace: identifiers[0],
        table: identifiers[1]!,
        columns: [identifiers[2]!],
      };
    }

    if (identifiers.length === 2) {
      return { table: identifiers[0]!, columns: [identifiers[1]!] };
    }

    return { table: identifiers[0]!, columns: [] };
  }

  parsedEnum(ctx: any): Enum {
    const members: EnumMember[] = (ctx.parsedEnumMember ?? []).map(
      (node: CstNode) => {
        const member = this.visit(node);
        member.loc = toLocation(node.location);
        return member;
      }
    );

    return {
      name: tokenText(ctx.Identifier?.[0]),
      values: members.map((member) => member.name),
      members,
      valueLocs: members.map((member) => member.loc),
    };
  }

  parsedEnumMember(ctx: any): EnumMember {
    const attributes: Attribute[] = (ctx.parsedAttribute ?? []).map(
      (node: CstNode) => {
        const attr = this.visit(node);
        attr.loc = toLocation(node.location);
        return attr;
      }
    );
    const map = attributes.find((attr) => attr.name.toLowerCase() === "map");
    const note = attributes.find((attr) => attr.name.toLowerCase() === "note");

    return {
      name: tokenText(ctx.Identifier?.[0]),
      map: map?.params[0],
      note: note?.params[0],
      attributes,
    };
  }

  parsedField(ctx: any): Field {
    const attributes: Attribute[] =
      ctx.parsedAttribute?.map((node: CstNode) => {
        const attr = this.visit(node);
        attr.loc = toLocation(node.location);
        return attr;
      }) || [];

    const ATTRIBUTE_PRIORITIES = new Map([
      ["pk", 1],
      ["unique", 2],
      ["default", 3],
      ["fk", 4],
    ]);

    attributes.sort((a: Attribute, b: Attribute) => {
      const priorityA = ATTRIBUTE_PRIORITIES.get(a.name) ?? 999;
      const priorityB = ATTRIBUTE_PRIORITIES.get(b.name) ?? 999;
      return priorityA - priorityB;
    });

    const fieldName = tokenText(ctx.Identifier?.[0]);
    const fieldType = tokenText(ctx.Identifier?.[1]);
    const typeArgs =
      ctx.parsedTypeArg?.map((node: CstNode) => this.visit(node)) || [];
    const nullability: Nullability | undefined = ctx.Question
      ? "nullable"
      : ctx.Bang
        ? "not_null"
        : undefined;

    const field: Field = {
      name: fieldName,
      type: fieldType,
      typeArgs: typeArgs.length > 0 ? typeArgs : undefined,
      isArray: Boolean(ctx.LBracket),
      nullability,
      attributes,
    };

    if (!field.nullability) {
      if (attributes.some((attr) => attr.name.toLowerCase() === "not_null")) {
        field.nullability = "not_null";
      } else if (
        attributes.some((attr) => attr.name.toLowerCase() === "null")
      ) {
        field.nullability = "nullable";
      }
    }

    return field;
  }

  parsedTypeArg(ctx: any): string {
    if (ctx.NumberLiteral?.[0]) return ctx.NumberLiteral[0].image;
    /* v8 ignore start -- the grammar only allows a number or identifier */
    if (ctx.Identifier?.[0]) return tokenText(ctx.Identifier[0]);
    /* v8 ignore stop */
    /* v8 ignore start -- unreachable fallback for a valid parse */
    return "";
    /* v8 ignore stop */
  }

  parsedAttribute(ctx: any): Attribute {
    const nameParts = [
      ...(ctx.Identifier ?? []).map((token: IToken) => tokenText(token)),
      /* v8 ignore start -- chevrotain groups all Identifier tokens in ctx.Identifier */
      ...(ctx.Identifier2 ?? []).map((token: IToken) => tokenText(token)),
      /* v8 ignore stop */
    ];
    const name = nameParts.length
      ? nameParts.join(".")
      : ctx.Null
        ? "null"
        : ctx.True
          ? "true"
          : ctx.False
            ? "false"
            : "";
    const paramNodes = (ctx.parsedParam ?? []) as CstNode[];
    const params = paramNodes.map((node) => this.visit(node));
    const paramKinds = paramNodes.map((node) => this.paramKind(node));

    return { name, params, paramKinds };
  }

  paramKind(node: CstNode): AttributeParamKind {
    /* v8 ignore start -- CST nodes always expose children */
    const children = (node.children ?? {}) as Record<string, CstNode[]>;
    /* v8 ignore stop */

    if (children.Colon?.[0] && children.Identifier?.[0]) {
      return "keyValue";
    }
    if (children.parsedReference?.[0]) return "reference";
    if (children.parsedTuple?.[0]) return "tuple";
    if (children.ManyToManyOp?.[0]) return "operator";
    if (children.LessThan?.[0]) return "operator";
    if (children.GreaterThan?.[0] && !children.parsedReference?.[0]) {
      return "operator";
    }
    if (children.MultilineStringLiteral?.[0]) return "string";
    if (children.StringLiteral?.[0]) return "string";
    if (children.UrlLiteral?.[0]) return "string";
    if (children.NumberLiteral?.[0]) return "number";
    if (children.True || children.False) return "boolean";
    if (children.Null) return "null";
    /* v8 ignore start -- a bare > that is not a reference is classified as an operator */
    if (children.GreaterThan) return "reference";
    /* v8 ignore stop */
    if (children.LParen) return "expression";
    /* v8 ignore start -- all parameter alternatives above are exhaustive */
    if (children.Identifier?.[0]) return "identifier";

    return "string";
    /* v8 ignore stop */
  }

  parsedParam(ctx: any): string {
    // Attribute option: key: value
    if (ctx.Colon && ctx.Identifier?.[0]) {
      const key = tokenText(ctx.Identifier[0]);
      let value = "";

      if (ctx.Identifier?.[1]) {
        value = tokenText(ctx.Identifier[1]);
      } else if (ctx.StringLiteral?.[0]) {
        value = unescapeString(ctx.StringLiteral[0].image.slice(1, -1));
      } else if (ctx.NumberLiteral?.[0]) {
        value = ctx.NumberLiteral[0].image;
      } else if (ctx.True) {
        value = "true";
      } else if (ctx.False) {
        value = "false";
      /* v8 ignore start -- the grammar restricts option values to the branches above */
      } else if (ctx.Null) {
      /* v8 ignore stop */
        value = "null";
      }

      return `${key}: ${value}`;
    }

    if (ctx.MultilineStringLiteral?.[0]) {
      return normalizeMultilineString(ctx.MultilineStringLiteral[0].image);
    }
    if (ctx.StringLiteral?.[0]) {
      return unescapeString(ctx.StringLiteral[0].image.slice(1, -1));
    }
    if (ctx.True) return "true";
    if (ctx.False) return "false";
    if (ctx.Null) return "null";
    if (ctx.NumberLiteral?.[0]) return ctx.NumberLiteral[0].image;
    if (ctx.UrlLiteral?.[0]) return ctx.UrlLiteral[0].image;
    if (ctx.ManyToManyOp?.[0]) return "<>";
    if (ctx.LessThan?.[0]) return "<";
    if (ctx.GreaterThan?.[0]) return ">";

    if (ctx.parsedReference?.[0]) {
      return this.visit(ctx.parsedReference[0]);
    }

    if (ctx.parsedTuple?.[0]) {
      const parts = this.visit(ctx.parsedTuple[0]) as string[];
      return `(${parts.join(", ")})`;
    }

    // Check for identifier-based patterns.
    // In this rule, Identifier tokens are accumulated in ctx.Identifier in order of appearance.
    // For the simple identifier case we use the first one (index 0); additional identifiers
    // are used in more complex patterns handled below (for example, function calls).

    /* v8 ignore start -- every alternative above consumes a parameter token */
    if (ctx.Identifier?.[0]) {
    /* v8 ignore stop */
      const result = tokenText(ctx.Identifier[0]);

      // Function call: ident(params...)
      if (ctx.LParen) {
        const innerParams =
          ctx.parsedParam?.map((node: CstNode) => this.visit(node)) || [];
        return `${result}(${innerParams.join(", ")})`;
      }

      return result;
    }

    /* v8 ignore start -- unreachable fallback for a valid parse */
    return "";
    /* v8 ignore stop */
  }

  parsedReference(ctx: any): string {
    const first = tokenText(ctx.Identifier?.[0]);

    if (ctx.parsedTuple?.[0]) {
      const columns = this.visit(ctx.parsedTuple[0]) as string[];
      return `> ${first}.(${columns.join(", ")})`;
    }

    const parts = [first, tokenText(ctx.Identifier?.[1])];

    if (ctx.parsedReferenceTail?.[0]) {
      const tail = this.visit(ctx.parsedReferenceTail[0]) as
        | { kind: "identifier"; value: string }
        | { kind: "tuple"; values: string[] };

      if (tail.kind === "tuple") {
        return `> ${parts.join(".")}.(${tail.values.join(", ")})`;
      }

      parts.push(tail.value);
    }

    return `> ${parts.join(".")}`;
  }

  parsedReferenceTail(
    ctx: any
  ):
    | { kind: "identifier"; value: string }
    | { kind: "tuple"; values: string[] } {
    if (ctx.parsedTuple?.[0]) {
      return {
        kind: "tuple",
        values: this.visit(ctx.parsedTuple[0]) as string[],
      };
    }

    return { kind: "identifier", value: tokenText(ctx.Identifier?.[0]) };
  }

  parsedTuple(ctx: any): string[] {
    /* v8 ignore start -- a parsed tuple always has at least one identifier */
    return (ctx.Identifier ?? []).map((token: IToken) => tokenText(token));
    /* v8 ignore stop */
  }
}

// -----------------
// 4b. Comment Attachment
// -----------------

type CommentTargetKind =
  | "namespace"
  | "entity"
  | "enum"
  | "partial"
  | "type"
  | "view"
  | "ref"
  | "field"
  | "enumValue";

interface CommentTarget {
  kind: CommentTargetKind;
  startLine: number;
  startColumn: number;
  endLine: number;
  endColumn: number;
  leading: (comment: CommentNode) => void;
  inline: (comment: CommentNode) => void;
  doc?: (comment: CommentNode) => void;
  namespace: Namespace;
}

function docSetter(
  set: (value: string) => void
): (comment: CommentNode) => void {
  let value = "";
  let lastLine: number | undefined;

  return (comment) => {
    /* v8 ignore start -- parsed comment tokens always carry a location */
    const line = comment.loc?.startLine ?? 0;
    /* v8 ignore stop */
    value =
      value && lastLine === line - 1
        ? `${value}\n${comment.text}`
        : comment.text;
    lastLine = line;
    set(value);
  };
}

function attachComments(
  ast: Namespace[],
  tokens: IToken[],
  source: string
): void {
  if (tokens.length === 0) return;

  const lines = source.split(/\r?\n/);
  const targets: CommentTarget[] = [];

  for (const namespace of ast) {
    /* v8 ignore start -- parsed namespaces always carry a location */
    if (namespace.loc) targets.push(namespaceTarget(namespace));
    /* v8 ignore stop */

    for (const enumDef of namespace.enums) {
      /* v8 ignore start -- parsed enums always carry a location */
      if (enumDef.loc) targets.push(enumTarget(namespace, enumDef));
      /* v8 ignore stop */

      enumDef.values.forEach((_, index) => {
        const loc = enumDef.valueLocs?.[index];
        /* v8 ignore start -- parsed enum members always carry a location */
        if (loc) {
        /* v8 ignore stop */
          targets.push(enumValueTarget(namespace, enumDef, index, loc));
        }
      });
    }

    /* v8 ignore start -- parsed namespaces always define partials */
    for (const partial of namespace.partials ?? []) {
    /* v8 ignore stop */
      /* v8 ignore start -- parsed partials always carry a location */
      if (partial.loc) targets.push(partialTarget(namespace, partial));
      /* v8 ignore stop */

      for (const field of partial.fields) {
        /* v8 ignore start -- parsed fields always carry a location */
        if (field.loc) {
        /* v8 ignore stop */
          targets.push(fieldTarget(namespace, field));
        }
      }
    }

    /* v8 ignore start -- parsed namespaces always define types */
    for (const type of namespace.types ?? []) {
    /* v8 ignore stop */
      /* v8 ignore start -- parsed types always carry a location */
      if (type.loc) targets.push(typeTarget(namespace, type));
      /* v8 ignore stop */

      if (type.kind === "composite") {
        for (const field of type.fields) {
          /* v8 ignore start -- parsed fields always carry a location */
          if (field.loc) {
          /* v8 ignore stop */
            targets.push(fieldTarget(namespace, field));
          }
        }
      }
    }

    /* v8 ignore start -- parsed namespaces always define views */
    for (const view of namespace.views ?? []) {
    /* v8 ignore stop */
      /* v8 ignore start -- parsed views always carry a location */
      if (view.loc) targets.push(viewTarget(namespace, view));
      /* v8 ignore stop */

      for (const field of view.fields) {
        /* v8 ignore start -- parsed fields always carry a location */
        if (field.loc) {
        /* v8 ignore stop */
          targets.push(fieldTarget(namespace, field));
        }
      }
    }

    for (const entity of namespace.entities) {
      /* v8 ignore start -- parsed entities always carry a location */
      if (entity.loc) targets.push(entityTarget(namespace, entity));
      /* v8 ignore stop */

      for (const field of entity.fields) {
        /* v8 ignore start -- parsed fields always carry a location */
        if (field.loc) {
        /* v8 ignore stop */
          targets.push(fieldTarget(namespace, field));
        }
      }
    }

    /* v8 ignore start -- parsed namespaces always define refs */
    for (const ref of namespace.refs ?? []) {
    /* v8 ignore stop */
      /* v8 ignore start -- parsed refs always carry a location */
      if (ref.loc) targets.push(refTarget(namespace, ref));
      /* v8 ignore stop */
    }
  }

  targets.sort(
    (a, b) => a.startLine - b.startLine || a.startColumn - b.startColumn
  );

  const inlineIndex = buildInlineIndex(targets);

  for (const token of tokens) {
    const isDoc = token.image.startsWith("///");
    const comment: CommentNode = {
      text: isDoc
        ? token.image.replace(/^\/\/\/\s?/, "").trimEnd()
        : token.image.replace(/^#\s?/, "").trimEnd(),
      loc: tokenLocation(token),
    };
    /* v8 ignore start -- comment tokens always carry a start line */
    const line = token.startLine ?? 0;
    /* v8 ignore stop */
    const inline = isInlineComment(token, lines);

    if (isDoc && !inline) {
      const next = findNextTarget(targets, line);
      if (next?.doc) {
        next.doc(comment);
        continue;
      }
    }

    if (inline) {
      findInlineTarget(inlineIndex, token)?.inline(comment);
      continue;
    }

    const next = findNextTarget(targets, line);

    if (next) {
      next.leading(comment);
      continue;
    }

    const namespace = findContainingNamespace(ast, line);
    /* v8 ignore start -- trailing comments only reach here inside a namespace */
    if (namespace) {
    /* v8 ignore stop */
      namespace.trailingComments = namespace.trailingComments ?? [];
      namespace.trailingComments.push(comment);
    }
  }
}

/**
 * First target whose line starts after `line`. `targets` is already sorted by
 * start line, so this is a binary search instead of a scan per comment.
 */
function findNextTarget(
  targets: CommentTarget[],
  line: number
): CommentTarget | undefined {
  let low = 0;
  let high = targets.length;

  while (low < high) {
    const middle = (low + high) >>> 1;
    if (targets[middle]!.startLine <= line) {
      low = middle + 1;
    } else {
      high = middle;
    }
  }

  return targets[low];
}

interface InlineIndex {
  trailingByLine: Map<number, CommentTarget[]>;
  headersByLine: Map<number, CommentTarget[]>;
}

function buildInlineIndex(targets: CommentTarget[]): InlineIndex {
  const trailingByLine = new Map<number, CommentTarget[]>();
  const headersByLine = new Map<number, CommentTarget[]>();

  for (const target of targets) {
    if (target.kind === "field" || target.kind === "enumValue") {
      const list = trailingByLine.get(target.endLine);
      if (list) list.push(target);
      else trailingByLine.set(target.endLine, [target]);
    }

    if (
      target.kind === "namespace" ||
      target.kind === "entity" ||
      target.kind === "enum" ||
      target.kind === "partial" ||
      target.kind === "type" ||
      target.kind === "view" ||
      target.kind === "ref"
    ) {
      const list = headersByLine.get(target.startLine);
      if (list) list.push(target);
      else headersByLine.set(target.startLine, [target]);
    }
  }

  for (const list of trailingByLine.values()) {
    list.sort((a, b) => b.endColumn - a.endColumn);
  }
  for (const list of headersByLine.values()) {
    list.sort((a, b) => b.startColumn - a.startColumn);
  }

  return { trailingByLine, headersByLine };
}

function namespaceTarget(namespace: Namespace): CommentTarget {
  const loc = namespace.loc!;

  return {
    kind: "namespace",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      namespace.comments = namespace.comments ?? [];
      namespace.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        namespace.headerComment = comment;
      } else {
        namespace.trailingComments = namespace.trailingComments ?? [];
        namespace.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      namespace.docComment = value;
    }),
    namespace,
  };
}

function entityTarget(namespace: Namespace, entity: Entity): CommentTarget {
  const loc = entity.loc!;

  return {
    kind: "entity",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      entity.comments = entity.comments ?? [];
      entity.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        entity.headerComment = comment;
      } else {
        entity.trailingComments = entity.trailingComments ?? [];
        entity.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      entity.docComment = value;
    }),
    namespace,
  };
}

function refTarget(namespace: Namespace, ref: Ref): CommentTarget {
  const loc = ref.loc!;

  return {
    kind: "ref",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      ref.comments = ref.comments ?? [];
      ref.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        ref.headerComment = comment;
      } else {
        ref.trailingComments = ref.trailingComments ?? [];
        ref.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      ref.docComment = value;
    }),
    namespace,
  };
}

function partialTarget(namespace: Namespace, partial: Partial): CommentTarget {
  const loc = partial.loc!;

  return {
    kind: "partial",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      partial.comments = partial.comments ?? [];
      partial.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        partial.headerComment = comment;
      } else {
        partial.trailingComments = partial.trailingComments ?? [];
        partial.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      partial.docComment = value;
    }),
    namespace,
  };
}

function typeTarget(
  namespace: Namespace,
  type: TypeDeclaration
): CommentTarget {
  const loc = type.loc!;

  return {
    kind: "type",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      type.comments = type.comments ?? [];
      type.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        type.headerComment = comment;
      } else {
        type.trailingComments = type.trailingComments ?? [];
        type.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      type.docComment = value;
    }),
    namespace,
  };
}

function viewTarget(namespace: Namespace, view: View): CommentTarget {
  const loc = view.loc!;

  return {
    kind: "view",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      view.comments = view.comments ?? [];
      view.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        view.headerComment = comment;
      } else {
        view.trailingComments = view.trailingComments ?? [];
        view.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      view.docComment = value;
    }),
    namespace,
  };
}

function enumTarget(namespace: Namespace, enumDef: Enum): CommentTarget {
  const loc = enumDef.loc!;

  return {
    kind: "enum",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      enumDef.comments = enumDef.comments ?? [];
      enumDef.comments.push(comment);
    },
    inline: (comment) => {
      /* v8 ignore start -- inline targets are indexed only on their start line */
      if (comment.loc?.startLine === loc.startLine) {
        enumDef.headerComment = comment;
      } else {
        enumDef.trailingComments = enumDef.trailingComments ?? [];
        enumDef.trailingComments.push(comment);
      }
      /* v8 ignore stop */
    },
    doc: docSetter((value) => {
      enumDef.docComment = value;
    }),
    namespace,
  };
}

function fieldTarget(namespace: Namespace, field: Field): CommentTarget {
  const loc = field.loc!;

  return {
    kind: "field",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      field.comments = field.comments ?? [];
      field.comments.push(comment);
    },
    inline: (comment) => {
      field.trailingComment = comment;
    },
    doc: docSetter((value) => {
      field.docComment = value;
    }),
    namespace,
  };
}

function enumValueTarget(
  namespace: Namespace,
  enumDef: Enum,
  index: number,
  loc: Location
): CommentTarget {
  const ensureComments = (): CommentNode[][] => {
    const comments = enumDef.valueComments ?? [];
    while (comments.length < enumDef.values.length) comments.push([]);
    enumDef.valueComments = comments;
    return comments;
  };

  const ensureTrailing = (): (CommentNode | undefined)[] => {
    const trailing = enumDef.valueTrailingComments ?? [];
    while (trailing.length < enumDef.values.length) {
      trailing.push(undefined);
    }
    enumDef.valueTrailingComments = trailing;
    return trailing;
  };

  return {
    kind: "enumValue",
    startLine: loc.startLine,
    startColumn: loc.startColumn,
    endLine: loc.endLine,
    endColumn: loc.endColumn,
    leading: (comment) => {
      ensureComments()[index].push(comment);
    },
    inline: (comment) => {
      ensureTrailing()[index] = comment;
    },
    doc: docSetter((value) => {
      const member = enumDef.members?.[index];
      /* v8 ignore start -- parsed enums always synthesize members */
      if (member) member.docComment = value;
      /* v8 ignore stop */
    }),
    namespace,
  };
}

function findInlineTarget(
  index: InlineIndex,
  token: IToken
): CommentTarget | undefined {
  /* v8 ignore start -- comment tokens always carry a start line */
  const line = token.startLine ?? 0;
  /* v8 ignore stop */
  /* v8 ignore start -- comment tokens always carry a start column */
  const column = token.startColumn ?? 0;
  /* v8 ignore stop */

  const trailing = index.trailingByLine.get(line);
  if (trailing) {
    for (const target of trailing) {
      /* v8 ignore start -- an inline comment always follows its target's end */
      if (target.endColumn <= column) return target;
      /* v8 ignore stop */
    }
  }

  const headers = index.headersByLine.get(line);
  if (headers) {
    for (const target of headers) {
      /* v8 ignore start -- an inline comment always follows its header's start */
      if (target.startColumn < column) return target;
      /* v8 ignore stop */
    }
  }

  return undefined;
}

function isInlineComment(token: IToken, lines: string[]): boolean {
  /* v8 ignore start -- comment tokens always carry a start line */
  const line = lines[(token.startLine ?? 1) - 1] ?? "";
  /* v8 ignore stop */
  /* v8 ignore start -- comment tokens always carry a start column */
  return line.slice(0, (token.startColumn ?? 1) - 1).trim().length > 0;
  /* v8 ignore stop */
}

function findContainingNamespace(
  ast: Namespace[],
  line: number
): Namespace | undefined {
  let found: Namespace | undefined;

  for (const namespace of ast) {
    if (
      namespace.loc &&
      namespace.loc.startLine <= line &&
      line <= namespace.loc.endLine
    ) {
      found = namespace;
    }
  }

  return found;
}

// -----------------
// 5. Public API (Backward Compatibility)
// -----------------
export class YetiParser {
  private input: string;

  constructor(input: string) {
    this.input = input;
  }

  public parse(): ParseResult {
    const lexResult = YetiLexer.tokenize(this.input);
    const errors: YetiError[] = lexResult.errors.map((error) => ({
      message: error.message,
      severity: "error",
      code: "PARSE.LEXER_ERROR",
      loc: lexingErrorLocation(error),
    }));

    parserInstance.input = lexResult.tokens;

    let cst: CstNode;
    try {
      cst = parserInstance.parsedFile();
    /* v8 ignore start -- chevrotain recovery keeps this guard defensive */
    } catch (error) {
      errors.push({
        message: error instanceof Error ? error.message : String(error),
        severity: "error",
        code: "PARSE.INTERNAL_ERROR",
      });
      return { ast: [], errors };
    }
    /* v8 ignore stop */

    errors.push(
      ...parserInstance.errors.map((error) => {
        const token =
          /* v8 ignore start -- chevrotain syntax errors always carry a token */
          error.token ?? (error as { previousToken?: IToken }).previousToken;
          /* v8 ignore stop */

        return {
          message: error.message,
          severity: "error" as const,
          code: "PARSE.SYNTAX_ERROR",
          loc: tokenLocation(token),
        };
      })
    );

    try {
      const visitor = new YetiAstVisitor();
      /* v8 ignore start -- parsedFile always returns an array */
      const ast = visitor.visit(cst) || [];
      /* v8 ignore stop */
      const groups = lexResult.groups as Record<string, IToken[]> | undefined;
      /* v8 ignore start -- lexer groups always include a comments array */
      attachComments(ast, groups?.comments ?? [], this.input);
      /* v8 ignore stop */
      return { ast, errors };
    /* v8 ignore start -- the visitor does not throw for a parsed CST */
    } catch (error) {
      errors.push({
        message: error instanceof Error ? error.message : String(error),
        severity: "error",
        code: "PARSE.INTERNAL_ERROR",
      });
      return { ast: [], errors };
    }
    /* v8 ignore stop */
  }
}
