import * as vscode from "vscode";
import {
  DIALECT_DESCRIPTIONS,
  DIALECT_LABELS,
  DIALECTS,
  isDialect,
  type Dialect,
} from "./dialects";

const STORAGE_KEY = "yeti.dialect";

/** The dialect configured in settings, used when the workspace has no choice. */
export function configuredDialect(): Dialect {
  const configured = vscode.workspace
    .getConfiguration("yeti")
    .get<unknown>("defaultDialect");
  return isDialect(configured) ? configured : "postgres";
}

/** The dialect for this workspace: the last picker choice, or the setting. */
export function currentDialect(context: vscode.ExtensionContext): Dialect {
  const stored = context.workspaceState.get<unknown>(STORAGE_KEY);
  return isDialect(stored) ? stored : configuredDialect();
}

/** Remember a dialect choice for this workspace. */
export async function setDialect(
  context: vscode.ExtensionContext,
  dialect: Dialect
): Promise<void> {
  await context.workspaceState.update(STORAGE_KEY, dialect);
}

/**
 * Show a quick pick and remember the result for this workspace. Returns
 * `undefined` when the user dismisses the picker.
 */
export async function selectDialect(
  context: vscode.ExtensionContext
): Promise<Dialect | undefined> {
  const current = currentDialect(context);

  const items: (vscode.QuickPickItem & { dialect: Dialect })[] = DIALECTS.map(
    (dialect) => ({
      label: DIALECT_LABELS[dialect],
      description: dialect === current ? "Current" : undefined,
      detail: DIALECT_DESCRIPTIONS[dialect],
      dialect,
    })
  );

  const picked = await vscode.window.showQuickPick(items, {
    title: "Yeti: SQL Dialect",
    placeHolder: "Select the dialect used by Yeti: Generate SQL",
  });

  if (!picked) return undefined;

  await context.workspaceState.update(STORAGE_KEY, picked.dialect);
  return picked.dialect;
}
