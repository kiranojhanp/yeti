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
  comments?: Comment[];
  headerComment?: Comment;
  trailingComments?: Comment[];
  loc?: Location;
};

export type Entity = {
  name: string;
  fields: Field[];
  attributes?: Attribute[];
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
  comments?: Comment[];
  trailingComment?: Comment;
  loc?: Location;
};

export type Attribute = {
  name: string;
  params: string[];
  loc?: Location;
};

export type Enum = {
  name: string;
  values: string[];
  valueLocs?: (Location | undefined)[];
  comments?: Comment[];
  headerComment?: Comment;
  valueComments?: Comment[][];
  valueTrailingComments?: (Comment | undefined)[];
  trailingComments?: Comment[];
  loc?: Location;
};
