import { getEnumMembers, YetiParser } from "@yeti-org/parse";
import type {
  Attribute,
  AttributeParamKind,
  CommentNode,
  Entity,
  Enum,
  Field,
  Namespace,
  Partial,
  Ref,
  TypeDeclaration,
  View,
  YetiError,
} from "@yeti-org/parse";

export interface FormatResult {
  code: string;
  errors: YetiError[];
}

const IMPORT_PATTERN =
  /^\s*(?:use\s+\*\s+from|import)\s+['"]([^'"]+)['"]\s*(?:#.*)?$/;

const KEYWORDS = new Set([
  "namespace",
  "entity",
  "enum",
  "partial",
  "type",
  "view",
  "ref",
  "true",
  "false",
  "null",
]);

const FIELD_ATTRIBUTE_ORDER = [
  "pk",
  "unique",
  "index",
  "fk",
  "check",
  "default",
  "note",
  "map",
  "not_null",
  "null",
];

const ENTITY_ATTRIBUTE_ORDER = [
  "primary_key",
  "unique",
  "index",
  "check",
  "fk",
  "note",
  "map",
];

const VIEW_ATTRIBUTE_ORDER = ["map", "note"];

const ENUM_MEMBER_ATTRIBUTE_ORDER = ["map", "note"];

const indentationCache: string[] = [];

function indentation(width: number): string {
  let cached = indentationCache[width];
  if (cached === undefined) {
    cached = " ".repeat(width);
    indentationCache[width] = cached;
  }
  return cached;
}

export interface ImportLine {
  /** Original trimmed line. */
  line: string;
  /** Imported path. */
  path: string;
}

/**
 * Split import lines from a schema source. The returned body has the import
 * lines blanked so the parser can read the rest.
 */
export function splitImports(source: string): {
  imports: ImportLine[];
  body: string;
} {
  const imports: ImportLine[] = [];
  const body = source
    .split(/\r?\n/)
    .map((line) => {
      const match = line.match(IMPORT_PATTERN);
      if (!match) return line;
      imports.push({ line: line.trim(), path: match[1]! });
      return "";
    })
    .join("\n");

  return { imports, body };
}

export function formatSource(source: string): FormatResult {
  const { imports, body: stripped } = splitImports(source);

  const parsed = new YetiParser(stripped).parse();

  if (parsed.errors.length > 0) {
    return { code: source, errors: parsed.errors };
  }

  const body = formatAst(parsed.ast);

  if (imports.length === 0 && body === "") {
    return { code: "", errors: [] };
  }

  const prefix =
    imports.length > 0
      ? `${imports.map((entry) => `use * from '${entry.path}'`).join("\n")}\n\n`
      : "";
  const code = `${prefix}${body}`.replace(/\s+$/, "") + "\n";

  return { code, errors: [] };
}

export function formatAst(ast: Namespace[]): string {
  const blocks = ast.map(renderNamespace).filter(Boolean);
  return blocks.length > 0 ? `${blocks.join("\n\n")}\n` : "";
}

function renderNamespace(namespace: Namespace): string {
  const lines: string[] = [];
  lines.push(...renderDocComment(namespace.docComment, 0));
  lines.push(...renderComments(namespace.comments, 0));
  lines.push(
    `namespace ${renderIdentifier(namespace.name)}:${inline(
      namespace.headerComment
    )}`
  );

  const children: string[] = [];

  for (const type of namespace.types ?? []) {
    children.push(renderType(type));
  }
  for (const partial of namespace.partials ?? []) {
    children.push(renderPartial(partial));
  }
  for (const enumDef of namespace.enums) {
    children.push(renderEnum(enumDef));
  }
  for (const entity of namespace.entities) {
    children.push(renderEntity(entity));
  }
  for (const view of namespace.views ?? []) {
    children.push(renderView(view));
  }

  const refs = namespace.refs ?? [];
  let refIndex = 0;
  while (refIndex < refs.length) {
    const ref = refs[refIndex]!;

    if (!ref.grouped) {
      const block = renderRefBlock(ref);
      if (block) children.push(block);
      refIndex += 1;
      continue;
    }

    const group: string[] = ["  refs:"];
    while (refIndex < refs.length && refs[refIndex]!.grouped) {
      group.push(renderGroupedRef(refs[refIndex]!));
      refIndex += 1;
    }
    children.push(group.join("\n"));
  }

  if (children.length > 0) {
    lines.push("", children.join("\n\n"));
  }

  if (namespace.trailingComments?.length) {
    lines.push("", ...renderComments(namespace.trailingComments, 2));
  }

  return lines.join("\n");
}

function renderEnum(enumDef: Enum): string {
  const lines: string[] = [];
  lines.push(...renderDocComment(enumDef.docComment, 2));
  lines.push(...renderComments(enumDef.comments, 2));
  lines.push(
    `  enum ${renderIdentifier(enumDef.name)}:${inline(enumDef.headerComment)}`
  );

  getEnumMembers(enumDef).forEach((member, index) => {
    const attributes = sortAttributes(
      /* v8 ignore next -- EnumMember.attributes is required by the AST type @preserve */
      member.attributes ?? [],
      ENUM_MEMBER_ATTRIBUTE_ORDER
    )
      .map((attribute) => renderAttribute(attribute, 4))
      .join(" ");

    lines.push(...renderDocComment(member.docComment, 4));
    lines.push(...renderComments(enumDef.valueComments?.[index], 4));
    lines.push(
      `    ${renderIdentifier(member.name)}${
        attributes ? ` ${attributes}` : ""
      }${inline(enumDef.valueTrailingComments?.[index])}`
    );
  });

  if (enumDef.trailingComments?.length) {
    lines.push(...renderComments(enumDef.trailingComments, 4));
  }

  return lines.join("\n");
}

function renderEntity(entity: Entity): string {
  const lines: string[] = [];
  lines.push(...renderDocComment(entity.docComment, 2));
  lines.push(...renderComments(entity.comments, 2));

  const attributes = sortAttributes(
    entity.attributes ?? [],
    ENTITY_ATTRIBUTE_ORDER
  )
    .map((attribute) => renderAttribute(attribute, 2))
    .join(" ");

  lines.push(
    `  entity ${renderIdentifier(entity.name)}${
      attributes ? ` ${attributes}` : ""
    }:${inline(entity.headerComment)}`
  );

  for (const field of entity.fields) {
    lines.push(...renderDocComment(field.docComment, 4));
    lines.push(...renderComments(field.comments, 4));
    lines.push(
      `    ${renderField(entity, field)}${inline(field.trailingComment)}`
    );
  }

  for (const include of entity.includes ?? []) {
    lines.push(`    ~${renderIdentifier(include.name)}`);
  }

  for (const attribute of sortAttributes(
    entity.bodyAttributes ?? [],
    ENTITY_ATTRIBUTE_ORDER
  )) {
    lines.push(`    ${renderAttribute(attribute, 4)}`);
  }

  if (entity.trailingComments?.length) {
    lines.push(...renderComments(entity.trailingComments, 4));
  }

  return lines.join("\n");
}

function renderView(view: View): string {
  const lines: string[] = [];
  lines.push(...renderDocComment(view.docComment, 2));
  lines.push(...renderComments(view.comments, 2));

  const attributes = sortAttributes(view.attributes ?? [], VIEW_ATTRIBUTE_ORDER)
    .map((attribute) => renderAttribute(attribute, 2))
    .join(" ");

  lines.push(
    `  view ${renderIdentifier(view.name)}${
      attributes ? ` ${attributes}` : ""
    }:${inline(view.headerComment)}`
  );

  if (view.sql !== undefined) {
    lines.push(...renderSqlBody(view.sql, 4));
  }

  for (const field of view.fields) {
    lines.push(...renderDocComment(field.docComment, 4));
    lines.push(...renderComments(field.comments, 4));
    lines.push(
      `    ${renderField(null, field)}${inline(field.trailingComment)}`
    );
  }

  if (view.trailingComments?.length) {
    lines.push(...renderComments(view.trailingComments, 4));
  }

  return lines.join("\n");
}

function renderSqlBody(sql: string, indent: number): string[] {
  const pad = indentation(indent);

  if (!sql.includes("\n")) {
    return [`${pad}sql('${sql.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}')`];
  }

  const lines = sql.replace(/\s+$/, "").split(/\r?\n/);
  return [
    `${pad}sql('''`,
    ...lines.map((line) => `${pad}  ${line}`),
    `${pad}''')`,
  ];
}

function renderRefBlock(ref: Ref): string | undefined {
  if (!ref.left?.table || !ref.right?.table) return undefined;

  return [
    ...renderDocComment(ref.docComment, 2),
    ...renderComments(ref.comments, 2),
    `  ${renderRefBody(ref, true)}${inline(ref.headerComment)}`,
    ...renderRefSettings(ref, 4),
    ...renderComments(ref.trailingComments, 2),
  ].join("\n");
}

function renderGroupedRef(ref: Ref): string {
  return [
    ...renderDocComment(ref.docComment, 4),
    ...renderComments(ref.comments, 4),
    `    ${renderRefBody(ref, false)}${inline(ref.headerComment)}`,
    ...renderRefSettings(ref, 6),
    ...renderComments(ref.trailingComments, 4),
  ].join("\n");
}

function renderRefBody(ref: Ref, prefix: boolean): string {
  const head = prefix
    ? ref.name
      ? `ref ${renderIdentifier(ref.name)}:`
      : "ref"
    : "";
  const parts = [
    head,
    renderRefEndpoint(ref.left),
    ref.operator,
    renderRefEndpoint(ref.right),
  ]
    .filter(Boolean)
    .join(" ");
  const attribute = ref.attributes?.[0];
  const settings = attribute?.params ?? [];

  if (settings.length === 0) return parts;

  if (ref.multiline) return `${parts}:`;

  const rendered = settings.map((param, index) =>
    renderAttributeParam("ref", param, attribute?.paramKinds?.[index], 2)
  );
  return `${parts} [${rendered.join(", ")}]`;
}

function renderRefSettings(ref: Ref, indent: number): string[] {
  if (!ref.multiline) return [];

  const attribute = ref.attributes?.[0];
  /* v8 ignore next -- Attribute.params is required by the AST type @preserve */
  return (attribute?.params ?? []).map(
    (param, index) =>
      `${indentation(indent)}${renderAttributeParam(
        "ref",
        param,
        attribute?.paramKinds?.[index],
        indent
      )}`
  );
}

function renderRefEndpoint(endpoint: Ref["left"]): string {
  const namespace = endpoint.namespace
    ? `${renderIdentifier(endpoint.namespace)}.`
    : "";

  if (endpoint.columns.length === 0) {
    return `${namespace}${renderIdentifier(endpoint.table)}`;
  }

  const columns =
    endpoint.columns.length === 1
      ? renderIdentifier(endpoint.columns[0]!)
      : `(${endpoint.columns.map(renderIdentifier).join(", ")})`;

  return `${namespace}${renderIdentifier(endpoint.table)}.${columns}`;
}

function renderType(type: TypeDeclaration): string {
  const lines: string[] = [];
  lines.push(...renderDocComment(type.docComment, 2));
  lines.push(...renderComments(type.comments, 2));

  if (type.kind === "alias") {
    const typeArguments =
      type.typeArgs && type.typeArgs.length > 0
        ? `(${type.typeArgs.join(", ")})`
        : "";
    const array = type.isArray ? "[]" : "";
    lines.push(
      `  type ${renderIdentifier(type.name)} = ${renderIdentifier(
        type.type
      )}${typeArguments}${array}${inline(type.headerComment)}`
    );
    return lines.join("\n");
  }

  lines.push(
    `  type ${renderIdentifier(type.name)}:${inline(type.headerComment)}`
  );

  for (const field of type.fields) {
    lines.push(...renderDocComment(field.docComment, 4));
    lines.push(...renderComments(field.comments, 4));
    lines.push(
      `    ${renderField(null, field)}${inline(field.trailingComment)}`
    );
  }

  if (type.trailingComments?.length) {
    lines.push(...renderComments(type.trailingComments, 4));
  }

  return lines.join("\n");
}

function renderPartial(partial: Partial): string {
  const lines: string[] = [];
  lines.push(...renderDocComment(partial.docComment, 2));
  lines.push(...renderComments(partial.comments, 2));
  lines.push(
    `  partial ${renderIdentifier(partial.name)}:${inline(
      partial.headerComment
    )}`
  );

  for (const field of partial.fields) {
    lines.push(...renderDocComment(field.docComment, 4));
    lines.push(...renderComments(field.comments, 4));
    lines.push(
      `    ${renderField(null, field)}${inline(field.trailingComment)}`
    );
  }

  for (const include of partial.includes ?? []) {
    lines.push(`    ~${renderIdentifier(include.name)}`);
  }

  if (partial.trailingComments?.length) {
    lines.push(...renderComments(partial.trailingComments, 4));
  }

  return lines.join("\n");
}

function renderField(entity: Entity | null, field: Field): string {
  const typeArguments =
    field.typeArgs && field.typeArgs.length > 0
      ? `(${field.typeArgs.join(", ")})`
      : "";
  const array = field.isArray ? "[]" : "";
  const notNull =
    field.nullability === "not_null" &&
    !(entity ? isPrimaryKeyField(entity, field) : false)
      ? "!"
      : "";
  const attributes = sortAttributes(field.attributes, FIELD_ATTRIBUTE_ORDER)
    .map((attribute) => renderAttribute(attribute, 4))
    .join(" ");

  return `${renderIdentifier(field.name)}: ${renderIdentifier(
    field.type
  )}${typeArguments}${array}${notNull}${attributes ? ` ${attributes}` : ""}`;
}

function renderAttribute(attribute: Attribute, indent = 0): string {
  if (!attribute.params || attribute.params.length === 0) {
    return `@${attribute.name}`;
  }

  const name = attribute.name.toLowerCase();
  const params = attribute.params.map((param, index) =>
    renderAttributeParam(name, param, attribute.paramKinds?.[index], indent)
  );

  return `@${attribute.name}(${params.join(", ")})`;
}

function renderDocComment(text: string | undefined, indent: number): string[] {
  if (!text) return [];

  return text
    .split("\n")
    .map((line) => `${indentation(indent)}///${line ? ` ${line}` : ""}`);
}

function renderAttributeParam(
  attributeName: string,
  param: string,
  kind?: AttributeParamKind,
  indent = 0
): string {
  if (kind === "string" && param.includes("\n")) {
    const innerIndent = indentation(indent + 2);
    const inner = param
      .split("\n")
      .map((line) => `${innerIndent}${line}`)
      .join("\n");
    return `'''\n${inner}\n${indentation(indent)}'''`;
  }

  if (kind === "operator") return param;

  const option = param.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([\s\S]*)$/);
  const optionAttributes = new Set([
    "fk",
    "index",
    "unique",
    "primary_key",
    "check",
  ]);

  if (
    option &&
    (kind === "keyValue" ||
      (kind === undefined && optionAttributes.has(attributeName)))
  ) {
    return `${option[1]}: ${renderOptionValue(
      option[1].toLowerCase(),
      option[2]
    )}`;
  }

  if (attributeName.startsWith("db.")) {
    return kind === "string" ? quoteString(param) : param;
  }

  switch (attributeName) {
    case "note":
    case "check":
    case "map":
    case "renamed_from":
      return quoteString(param);
    case "primary_key":
    case "unique":
    case "index":
      if (kind === "expression") return param;
      if (kind === "string") return quoteString(param);
      if (
        kind === undefined &&
        /^[A-Za-z_][A-Za-z0-9_]*\s*\([\s\S]*\)$/.test(param)
      ) {
        return param;
      }
      return renderIdentifier(param);
    case "fk":
      return param;
    case "default":
      return renderDefault(param, kind);
    default:
      return renderDefault(param, kind);
  }
}

function renderOptionValue(key: string, value: string): string {
  if (
    key === "name" ||
    key === "map" ||
    key === "where" ||
    key === "language" ||
    key === "expression"
  ) {
    return quoteString(value);
  }
  return value;
}

function renderDefault(value: string, kind?: AttributeParamKind): string {
  if (kind === "string") return quoteString(value);
  if (
    kind === "number" ||
    kind === "boolean" ||
    kind === "null" ||
    kind === "expression"
  ) {
    return value;
  }
  if (kind === "identifier") {
    if (/^(CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME)$/.test(value)) {
      return value;
    }
    return quoteString(value);
  }

  if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(value)) return value;
  if (value === "true" || value === "false" || value === "null") {
    return value;
  }
  if (/^(now|current_timestamp|current_date|current_time)\(\)$/i.test(value)) {
    return value;
  }
  if (/^(CURRENT_TIMESTAMP|CURRENT_DATE|CURRENT_TIME)$/.test(value)) {
    return value;
  }
  if (/^[A-Za-z_][A-Za-z0-9_]*\s*\(.*\)$/.test(value)) return value;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) return value;
  return quoteString(value);
}

const priorityCache = new WeakMap<string[], Map<string, number>>();
const primaryKeyCache = new WeakMap<Entity, Set<string>>();

function sortAttributes(attributes: Attribute[], order: string[]): Attribute[] {
  let priorities = priorityCache.get(order);
  if (!priorities) {
    priorities = new Map(order.map((name, index) => [name, index]));
    priorityCache.set(order, priorities);
  }

  return [...attributes].sort((a, b) => {
    const left = priorities.get(a.name.toLowerCase()) ?? 999;
    const right = priorities.get(b.name.toLowerCase()) ?? 999;
    return left - right;
  });
}

function isPrimaryKeyField(entity: Entity, field: Field): boolean {
  if (
    field.attributes.some((attribute) => attribute.name.toLowerCase() === "pk")
  ) {
    return true;
  }

  let composite = primaryKeyCache.get(entity);
  if (!composite) {
    composite = new Set();
    /* v8 ignore next -- parsers always provide an attributes array @preserve */
    for (const attribute of entity.attributes ?? []) {
      if (attribute.name.toLowerCase() !== "primary_key") continue;
      for (const name of attribute.params) composite.add(name);
    }
    primaryKeyCache.set(entity, composite);
  }

  return composite.has(field.name);
}

function renderComments(
  comments: CommentNode[] | undefined,
  indent: number
): string[] {
  return (comments ?? []).map(
    (comment) =>
      `${indentation(indent)}#${comment.text ? ` ${comment.text}` : ""}`
  );
}

function inline(comment: CommentNode | undefined): string {
  return comment ? ` #${comment.text ? ` ${comment.text}` : ""}` : "";
}

function renderIdentifier(name: string): string {
  if (
    /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) &&
    !KEYWORDS.has(name.toLowerCase())
  ) {
    return name;
  }

  return `"${name.replace(/"/g, '""')}"`;
}

function quoteString(value: string): string {
  return `'${value
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/\r?\n/g, "\\n")
    .replace(/\r/g, "\\r")
    .replace(/\t/g, "\\t")}'`;
}
