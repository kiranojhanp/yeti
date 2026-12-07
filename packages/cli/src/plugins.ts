import { isAbsolute, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { YetiPlugin } from "@yeti-org/plugins";

export async function loadPlugins(
  specs: string[] | undefined,
  cwd = process.cwd()
): Promise<YetiPlugin[]> {
  const plugins: YetiPlugin[] = [];

  for (const spec of specs ?? []) {
    const target =
      spec.startsWith(".") || isAbsolute(spec)
        ? pathToFileURL(resolve(cwd, spec)).href
        : spec;

    const module = await import(target);
    const candidate = module.default ?? module.plugin;
    const entries = Array.isArray(candidate) ? candidate : [candidate];

    for (const entry of entries) {
      if (!entry || typeof entry.name !== "string") {
        throw new Error(
          `Plugin "${spec}" must export a plugin object with a "name" property`
        );
      }
      plugins.push(entry as YetiPlugin);
    }
  }

  return plugins;
}
