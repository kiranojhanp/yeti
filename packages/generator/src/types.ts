import type { Attribute } from "@yeti-org/parse";

export interface SQLDialect {
  readonly name: string;
  readonly typeMap: Map<string, string>;
  readonly nativeTypeMap: Map<string, string>;
  readonly quoteIdentifier: (id: string) => string;
  readonly serialType: string;
  readonly supportsArrays: boolean;

  // method to let dialects handle their own constraints
  generateConstraint(attr: Attribute, fieldType: string): string | null;
}

/** A single key part of an index, ready for a dialect template. */
export interface IndexColumn {
  /** Logical or physical name, or raw expression text, used for default naming. */
  name: string;
  /** Quoted column identifier, or raw SQL for an expression. */
  sql: string;
  /** True when `sql` is a raw expression that must not be quoted. */
  expression?: boolean;
  /** Per-column sort order. Falls back to the index-level `sort` option. */
  sort?: "asc" | "desc";
}

export interface IndexOptions {
  name?: string;
  type?: string;
  sort?: "asc" | "desc";
  length?: number;
  clustered?: boolean;
  where?: string;
  fulltext?: boolean;
  language?: string;
}

export interface TemplateProvider {
  schema: (namespace: string) => string;
  enum: (namespace: string, name: string, values: string) => string;
  compositeType?: (namespace: string, name: string, fields: string) => string;
  view?: (namespace: string, name: string, sql: string) => string;
  table: (namespace: string, name: string, columns: string) => string;
  compositeForeignKey?: (params: CompositeFKParams) => string;
  index: (
    namespace: string,
    tableName: string,
    columns: IndexColumn[],
    options?: IndexOptions
  ) => string;
  uniqueIndex: (
    namespace: string,
    tableName: string,
    fieldName: string
  ) => string;
  foreignKey: (params: FKParams) => string;
}

export interface FKParams {
  namespace: string;
  tableName: string;
  fieldName: string;
  constraintName?: string;
  targetNamespace: string;
  targetTable: string;
  targetColumn: string;
  onDelete?: string;
  onUpdate?: string;
}

export interface CompositeFKParams {
  namespace: string;
  tableName: string;
  constraintName: string;
  columns: string[];
  targetNamespace: string;
  targetTable: string;
  targetColumns: string[];
  onDelete?: string;
  onUpdate?: string;
}
