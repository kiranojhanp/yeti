import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { YetiParser } from "@yeti-org/parse";
import type {
  Attribute,
  Entity,
  Enum,
  Field,
  Location,
  Namespace,
  YetiError,
} from "@yeti-org/parse";

export interface ProjectResult {
  ast: Namespace[];
  errors: YetiError[];
}

export interface LoadProjectOptions {
  /**
   * Return the text for a file, or undefined to read it from disk. The language
   * server uses this to feed unsaved editor content into the project loader.
   */
  readFile?: (file: string) => string | undefined;
}

const IMPORT_PATTERN =
  /^\s*(?:use\s+\*\s+from|import)\s+['"]([^'"]+)['"]\s*(?:#.*)?$/;

export function loadProject(
  entryFile: string,
  options: LoadProjectOptions = {}
): ProjectResult {
  const errors: YetiError[] = [];
  const namespaces = new Map<string, Namespace>();
  const visited = new Set<string>();
  const resolvedFiles = new Map<string, string | undefined>();
  const stack: string[] = [];
  const stackSet = new Set<string>();

  const load = (file: string): void => {
    const resolved = resolveFile(file, resolvedFiles);

    if (!resolved) {
      errors.push({
        message: `Import not found: ${file}`,
        severity: "error",
        code: "PROJECT.IMPORT_NOT_FOUND",
      });
      return;
    }

    if (stackSet.has(resolved)) {
      errors.push({
        message: `Import cycle: ${[...stack, resolved].join(" -> ")}`,
        severity: "error",
        code: "PROJECT.IMPORT_CYCLE",
      });
      return;
    }

    if (visited.has(resolved)) return;
    visited.add(resolved);
    stack.push(resolved);
    stackSet.add(resolved);

    let source: string;
    try {
      source = options.readFile?.(resolved) ?? readFileSync(resolved, "utf8");
    } catch (error) {
      errors.push({
        message: `Could not read "${resolved}": ${
          error instanceof Error ? error.message : String(error)
        }`,
        severity: "error",
        code: "PROJECT.READ_ERROR",
      });
      stack.pop();
      stackSet.delete(resolved);
      return;
    }

    const imports: { path: string; line: number }[] = [];
    const stripped = source
      .split(/\r?\n/)
      .map((line, index) => {
        const match = line.match(IMPORT_PATTERN);
        if (!match) return line;
        imports.push({ path: match[1], line: index + 1 });
        return "";
      })
      .join("\n");

    for (const imported of imports) {
      const target = resolve(dirname(resolved), imported.path);
      const before = errors.length;
      load(target);

      if (errors.length > before) {
        const error = errors[errors.length - 1];
        if (error && !error.loc) {
          error.loc = {
            startLine: imported.line,
            endLine: imported.line,
            startColumn: 1,
            endColumn: 1,
            file: resolved,
          };
        }
      }
    }

    const parsed = new YetiParser(stripped).parse();

    for (const error of parsed.errors) {
      // Parser errors always carry a location; this guard is defensive only.
      /* v8 ignore start */
      if (error.loc) {
        error.loc.file = resolved;
      }
      /* v8 ignore stop */
      errors.push(error);
    }

    annotateFile(parsed.ast, resolved);

    for (const namespace of parsed.ast) {
      const existing = namespaces.get(namespace.name);

      if (!existing) {
        namespaces.set(namespace.name, namespace);
        continue;
      }

      existing.entities.push(...namespace.entities);
      existing.enums.push(...namespace.enums);
    }

    stack.pop();
    stackSet.delete(resolved);
  };

  load(entryFile);

  return { ast: [...namespaces.values()], errors };
}

function resolveFile(
  file: string,
  cache?: Map<string, string | undefined>
): string | undefined {
  const cached = cache?.get(file);
  if (cached !== undefined) return cached;
  if (cache?.has(file)) return undefined;

  const candidates = [file];

  if (!extname(file)) {
    candidates.push(`${file}.yeti`);
  }

  for (const candidate of candidates) {
    const resolved = resolve(candidate);
    if (existsSync(resolved)) {
      cache?.set(file, resolved);
      return resolved;
    }
  }

  cache?.set(file, undefined);
  return undefined;
}

function annotateFile(ast: Namespace[], file: string): void {
  for (const namespace of ast) {
    annotateLocation(namespace.loc, file);
    for (const entity of namespace.entities) {
      annotateEntity(entity, file);
    }
    for (const enumDef of namespace.enums) {
      annotateEnum(enumDef, file);
    }
    // The parser always materializes these collections; fallbacks are defensive.
    /* v8 ignore start */
    for (const view of namespace.views ?? []) {
      /* v8 ignore stop */
      annotateLocation(view.loc, file);
      for (const field of view.fields) {
        annotateField(field, file);
      }
    }
    /* v8 ignore start */
    for (const partial of namespace.partials ?? []) {
      /* v8 ignore stop */
      annotateLocation(partial.loc, file);
      for (const field of partial.fields) {
        annotateField(field, file);
      }
    }
    /* v8 ignore start */
    for (const type of namespace.types ?? []) {
      /* v8 ignore stop */
      annotateLocation(type.loc, file);
      if (type.kind === "composite") {
        for (const field of type.fields) {
          annotateField(field, file);
        }
      }
    }
    /* v8 ignore start */
    for (const ref of namespace.refs ?? []) {
      /* v8 ignore stop */
      annotateLocation(ref.loc, file);
    }
  }
}

function annotateEntity(entity: Entity, file: string): void {
  annotateLocation(entity.loc, file);
  annotateAttributes(entity.attributes, file);
  for (const field of entity.fields) {
    annotateField(field, file);
  }
}

function annotateField(field: Field, file: string): void {
  annotateLocation(field.loc, file);
  annotateAttributes(field.attributes, file);
}

function annotateEnum(enumDef: Enum, file: string): void {
  annotateLocation(enumDef.loc, file);
  // Enums always expose value locations from the parser; fallback is defensive.
  /* v8 ignore start */
  for (const loc of enumDef.valueLocs ?? []) {
    /* v8 ignore stop */
    annotateLocation(loc, file);
  }
}

function annotateAttributes(
  attributes: Attribute[] | undefined,
  file: string
): void {
  // Parsed fields and entities always carry an attribute array.
  /* v8 ignore start */
  for (const attribute of attributes ?? []) {
    /* v8 ignore stop */
    annotateLocation(attribute.loc, file);
  }
}

function annotateLocation(location: Location | undefined, file: string): void {
  // Parser-produced nodes always have a location; the guard protects callers.
  /* v8 ignore start */
  if (location) {
    /* v8 ignore stop */
    location.file = file;
  }
}
