export interface GenerateOptions {
  /** Include the generated-by header. Defaults to true. */
  header?: boolean;
  /** Prefix type names with their namespace. Defaults to true when there is more than one namespace. */
  namespacePrefix?: boolean;
  /**
   * Include relation fields. TypeScript defaults to true; Zod defaults to false
   * because relations can create lazy cycles.
   */
  relations?: boolean;
}
