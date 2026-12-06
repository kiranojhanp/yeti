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
  Field,
  Attribute,
  Location,
  Nullability,
  YetiError,
  ParseResult,
} from "./types";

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
export const Dot = createToken({ name: "Dot", pattern: /\./ });
export const Slash = createToken({ name: "Slash", pattern: /\// }); // New Token
export const Question = createToken({ name: "Question", pattern: /\?/ });
export const Bang = createToken({ name: "Bang", pattern: /!/ });

// Literals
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
  Comment,
  NamespaceKeyword,
  EntityKeyword,
  EnumKeyword,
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
  GreaterThan,
  Dot,
  Slash,
  Question,
  Bang,
  StringLiteral,
  NumberLiteral,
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
      this.SUBRULE(this.parsedField);
    });
  });

  public parsedEnum = this.RULE("parsedEnum", () => {
    this.CONSUME(EnumKeyword);
    this.CONSUME(Identifier); // enum name
    this.CONSUME(Colon);
    this.MANY(() => {
      this.CONSUME2(Identifier); // value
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
      { ALT: () => this.CONSUME(StringLiteral) },
      { ALT: () => this.CONSUME(True) },
      { ALT: () => this.CONSUME(False) },
      { ALT: () => this.CONSUME(Null) },
      { ALT: () => this.CONSUME(NumberLiteral) },
      { ALT: () => this.CONSUME(UrlLiteral) },
      {
        ALT: () => {
          this.CONSUME(GreaterThan);
          this.CONSUME(Identifier); // table or namespace
          this.CONSUME(Dot);
          this.CONSUME2(Identifier); // column or table
          this.OPTION(() => {
            this.CONSUME2(Dot);
            this.CONSUME3(Identifier); // column
          });
        },
      },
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
}

// Singleton Parser Instance
export const parserInstance = new YetiCstParser();
const BaseYetiVisitor = parserInstance.getBaseCstVisitorConstructor();

// -----------------
// 4. AST Builder (Visitor)
// -----------------

function toLocation(loc: any): Location | undefined {
  if (!loc) return undefined;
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

function tokenLocation(token?: IToken): Location | undefined {
  if (!token) return undefined;
  return {
    startLine: token.startLine ?? 1,
    endLine: token.endLine ?? token.startLine ?? 1,
    startColumn: token.startColumn ?? 1,
    endColumn: token.endColumn ?? token.startColumn ?? 1,
  };
}

function lexingErrorLocation(error: ILexingError): Location | undefined {
  if (error.line === undefined || error.column === undefined) return undefined;
  return {
    startLine: error.line,
    endLine: error.line,
    startColumn: error.column,
    endColumn: error.column + (error.length ?? 0),
  };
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
    };
  }

  parsedEntity(ctx: any): Entity {
    const attributes: Attribute[] =
      ctx.parsedAttribute?.map((node: CstNode) => {
        const attr = this.visit(node);
        attr.loc = toLocation(node.location);
        return attr;
      }) || [];

    return {
      name: tokenText(ctx.Identifier?.[0]),
      attributes,
      fields:
        ctx.parsedField?.map((node: CstNode) => {
          const f = this.visit(node);
          f.loc = toLocation(node.location);
          return f;
        }) || [],
    };
  }

  parsedEnum(ctx: any): Enum {
    return {
      name: tokenText(ctx.Identifier?.[0]),
      values: (ctx.Identifier?.slice(1) ?? []).map((t: IToken) => tokenText(t)),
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
      } else if (attributes.some((attr) => attr.name.toLowerCase() === "null")) {
        field.nullability = "nullable";
      }
    }

    return field;
  }

  parsedTypeArg(ctx: any): string {
    if (ctx.NumberLiteral?.[0]) return ctx.NumberLiteral[0].image;
    if (ctx.Identifier?.[0]) return tokenText(ctx.Identifier[0]);
    return "";
  }

  parsedAttribute(ctx: any): Attribute {
    const name = ctx.Identifier?.[0]
      ? tokenText(ctx.Identifier[0])
      : ctx.Null
        ? "null"
        : ctx.True
          ? "true"
          : ctx.False
            ? "false"
            : "";
    const params =
      ctx.parsedParam?.map((node: CstNode) => this.visit(node)) || [];
    return { name, params };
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
      } else if (ctx.Null) {
        value = "null";
      }

      return `${key}: ${value}`;
    }

    if (ctx.StringLiteral?.[0]) {
      return unescapeString(ctx.StringLiteral[0].image.slice(1, -1));
    }
    if (ctx.True) return "true";
    if (ctx.False) return "false";
    if (ctx.Null) return "null";
    if (ctx.NumberLiteral?.[0]) return ctx.NumberLiteral[0].image;
    if (ctx.UrlLiteral?.[0]) return ctx.UrlLiteral[0].image;

    // Check for explicit reference (> table.column or > schema.table.column)
    if (ctx.GreaterThan) {
      const parts = (ctx.Identifier ?? []).map((token: IToken) =>
        tokenText(token)
      );
      return `> ${parts.join(".")}`;
    }

    // Check for identifier-based patterns.
    // In this rule, Identifier tokens are accumulated in ctx.Identifier in order of appearance.
    // For the simple identifier case we use the first one (index 0); additional identifiers
    // are used in more complex patterns handled below (for example, function calls).

    if (ctx.Identifier?.[0]) {
      const result = tokenText(ctx.Identifier[0]);

      // Function call: ident(params...)
      if (ctx.LParen) {
        const innerParams =
          ctx.parsedParam?.map((node: CstNode) => this.visit(node)) || [];
        return `${result}(${innerParams.join(", ")})`;
      }

      return result;
    }

    return "";
  }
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
    } catch (error) {
      errors.push({
        message: error instanceof Error ? error.message : String(error),
        severity: "error",
        code: "PARSE.INTERNAL_ERROR",
      });
      return { ast: [], errors };
    }

    errors.push(
      ...parserInstance.errors.map((error) => {
        const token =
          error.token ??
          (error as { previousToken?: IToken }).previousToken;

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
      const ast = visitor.visit(cst) || [];
      return { ast, errors };
    } catch (error) {
      errors.push({
        message: error instanceof Error ? error.message : String(error),
        severity: "error",
        code: "PARSE.INTERNAL_ERROR",
      });
      return { ast: [], errors };
    }
  }
}
