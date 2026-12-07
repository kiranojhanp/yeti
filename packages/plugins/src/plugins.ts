import type { Namespace, YetiError } from "@yeti-org/parse";

export interface PluginContext {
  dialect?: string;
  sourceFile?: string;
  options?: Record<string, unknown>;
}

export interface GeneratePluginContext extends PluginContext {
  ast: Namespace[];
  dialect: string;
  sql: string;
}

export interface YetiPlugin {
  name: string;
  transformAst?: (
    ast: Namespace[],
    context: PluginContext
  ) => Namespace[] | void;
  validate?: (
    ast: Namespace[],
    context: PluginContext
  ) => YetiError[] | void;
  generate?: (
    context: GeneratePluginContext
  ) => string | string[] | void;
}

export interface AppliedPlugins {
  ast: Namespace[];
  diagnostics: YetiError[];
}

export function definePlugin<T extends YetiPlugin>(plugin: T): T {
  return plugin;
}

export function applyAstPlugins(
  ast: Namespace[],
  plugins: YetiPlugin[],
  context: PluginContext = {}
): AppliedPlugins {
  let current = ast;
  const diagnostics: YetiError[] = [];

  for (const plugin of plugins) {
    if (plugin.transformAst) {
      const transformed = plugin.transformAst(current, context);
      if (transformed !== undefined) {
        current = transformed;
      }
    }

    if (plugin.validate) {
      const pluginDiagnostics = plugin.validate(current, context);
      if (pluginDiagnostics) {
        diagnostics.push(...pluginDiagnostics);
      }
    }
  }

  return { ast: current, diagnostics };
}

export function applyGeneratePlugins(
  sql: string,
  ast: Namespace[],
  plugins: YetiPlugin[],
  context: Omit<GeneratePluginContext, "ast" | "sql"> = { dialect: "postgres" }
): string {
  let output = sql;

  for (const plugin of plugins) {
    if (!plugin.generate) continue;

    const result = plugin.generate({
      ...context,
      dialect: context.dialect ?? "postgres",
      ast,
      sql: output,
    });

    if (result === undefined) continue;

    if (Array.isArray(result)) {
      output = `${output}\n\n${result.join("\n\n")}`;
    } else {
      output = result;
    }
  }

  return output;
}
