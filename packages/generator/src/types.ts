import type { Attribute } from "@yeti/parse";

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

export interface IndexOptions {
  name?: string;
  type?: string;
  sort?: "asc" | "desc";
  length?: number;
  clustered?: boolean;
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
    columns: string[],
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
