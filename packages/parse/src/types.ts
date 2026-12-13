export type Location = {
  startLine: number;
  endLine: number;
  startColumn: number;
  endColumn: number;
  file?: string;
};

export type YetiError = {
  message: string;
  loc?: Location;
  severity: "error" | "warning";
  code?: string;
};

export type ParseResult = {
  ast: Namespace[];
  errors: YetiError[];
};

export type Comment = {
  text: string;
  loc?: Location;
};

export type Namespace = {
  name: string;
  entities: Entity[];
  enums: Enum[];
  partials?: Partial[];
  types?: TypeDeclaration[];
  views?: View[];
  refs?: Ref[];
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type Entity = {
  name: string;
  fields: Field[];
  attributes?: Attribute[];
  /** Attributes written after the fields, such as entity-level @fk. */
  bodyAttributes?: Attribute[];
  /** Reusable field bundles included with `~name`. */
  includes?: PartialRef[];
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type Nullability = "nullable" | "not_null";

export type Field = {
  name: string;
  type: string;
  typeArgs?: string[];
  isArray?: boolean;
  nullability?: Nullability;
  attributes: Attribute[];
  docComment?: string;
  comments?: Comment[];
  trailingComment?: Comment;
  loc?: Location;
};

export type AttributeParamKind =
  | "string"
  | "number"
  | "boolean"
  | "null"
  | "identifier"
  | "reference"
  | "expression"
  | "tuple"
  | "operator"
  | "keyValue";

export type Attribute = {
  name: string;
  params: string[];
  /**
   * Parallel to `params`. Older ASTs and hand-built ASTs may omit this;
   * consumers should fall back to string heuristics when it is missing.
   */
  paramKinds?: AttributeParamKind[];
  loc?: Location;
};

export type PartialRef = {
  name: string;
  loc?: Location;
};

export type Partial = {
  name: string;
  fields: Field[];
  /** Other partials included with `~name`. */
  includes?: PartialRef[];
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type TypeAlias = {
  kind: "alias";
  name: string;
  type: string;
  typeArgs?: string[];
  isArray?: boolean;
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type CompositeType = {
  kind: "composite";
  name: string;
  fields: Field[];
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type TypeDeclaration = TypeAlias | CompositeType;

export type View = {
  name: string;
  /** Raw SELECT body. Views without SQL represent existing views. */
  sql?: string;
  fields: Field[];
  attributes?: Attribute[];
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type RefOperator = ">" | "<" | "-" | "<>" | "~>" | "~<" | "~-";

export type RefEndpoint = {
  namespace?: string;
  table: string;
  columns: string[];
  loc?: Location;
};

export type Ref = {
  name?: string;
  operator: RefOperator;
  left: RefEndpoint;
  right: RefEndpoint;
  /** Bracket settings such as onDelete, onUpdate, map, and name. */
  attributes?: Attribute[];
  /** Written inside a `refs:` block. */
  grouped?: boolean;
  /** Settings written as an indented block instead of brackets. */
  multiline?: boolean;
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type EnumMember = {
  name: string;
  /** Physical value stored in the database. Defaults to `name`. */
  map?: string;
  /** Documentation note attached to the member. */
  note?: string;
  attributes: Attribute[];
  docComment?: string;
  loc?: Location;
};

export type Enum = {
  name: string;
  values: string[];
  /** Member details. Older ASTs may omit this; use `getEnumMembers`. */
  members?: EnumMember[];
  valueLocs?: (Location | undefined)[];
  docComment?: string;
  comments?: Comment[];
  headerComment?: Comment;
  valueComments?: Comment[][];
  valueTrailingComments?: (Comment | undefined)[];
  trailingComments?: Comment[];
  loc?: Location;
};
