import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  makeDocument,
  resetVscodeMock,
  state,
  Uri,
} from "./helpers/vscode";
import {
  hasGeneratedSql,
  regenerateGeneratedSql,
  registerGeneratedSqlDocuments,
  saveGeneratedSql,
  showGeneratedSql,
  uriForSchema,
} from "../generated";

vi.mock("vscode", async () => {
  const { vscodeMock } = await import("./helpers/vscode");
  return vscodeMock;
});

beforeEach(() => {
  resetVscodeMock();
});

let counter = 0;
function schemaUri() {
  counter += 1;
  return Uri.file(`/workspace/schema-${counter}.yeti`);
}

const compiled = (uri: any, sql = "CREATE TABLE users (id serial);"): any =>
  ({
    kind: "compiled" as const,
    dialect: "postgres" as const,
    documentUri: uri,
    fileName: "schema.yeti",
    filePath: uri.fsPath,
    dirty: false,
    sql,
    errors: [],
    generationError: null,
  });

describe("generated SQL documents", () => {
  it("registers a content provider and serves updated contents", () => {
    const disposable = registerGeneratedSqlDocuments();
    const provider = state.providers.get("yeti-sql");
    expect(provider).toBeTruthy();

    const uri = schemaUri();
    const generated = uriForSchema(uri);
    expect(uriForSchema(Uri.from({ scheme: "untitled", path: "" }))).toMatchObject({
      path: "/schema.generated.sql",
    });
    expect(hasGeneratedSql(uri)).toBe(false);
    expect(provider.provideTextDocumentContent(generated)).toBe("");

    disposable.dispose();
  });

  it("creates stable virtual URIs", () => {
    expect(uriForSchema(Uri.file("/workspace/app.yeti")).path).toBe(
      "/app.generated.sql"
    );
    expect(
      uriForSchema(Uri.from({ scheme: "untitled", path: "//nested/app.yeti" })).path
    ).toBe("/nested/app.generated.sql");
    expect(uriForSchema(Uri.from({ scheme: "untitled", path: "" })).path).toBe(
      "/schema.generated.sql"
    );
  });

  it("opens generated SQL in a SQL editor", async () => {
    registerGeneratedSqlDocuments();
    const uri = schemaUri();
    const generated = uriForSchema(uri);
    const document = makeDocument("", { uri: generated, languageId: "plaintext" });
    state.textDocuments.push(document);

    await showGeneratedSql(compiled(uri), "SELECT 1;");

    expect(hasGeneratedSql(uri)).toBe(true);
    expect(state.providers.get("yeti-sql").provideTextDocumentContent(generated)).toBe(
      "SELECT 1;"
    );
    const vscode = await import("vscode");
    expect(vscode.languages.setTextDocumentLanguage).toHaveBeenCalledWith(
      document,
      "sql"
    );
    expect(vscode.window.showTextDocument).toHaveBeenCalled();
  });

  it("does not relabel documents already marked as SQL", async () => {
    registerGeneratedSqlDocuments();
    const uri = schemaUri();
    const generated = uriForSchema(uri);
    state.textDocuments.push(
      makeDocument("", { uri: generated, languageId: "sql" })
    );

    await showGeneratedSql(compiled(uri), "SELECT 1;");
    const vscode = await import("vscode");
    expect(vscode.languages.setTextDocumentLanguage).not.toHaveBeenCalled();
  });

  it("regenerates from the source schema", async () => {
    registerGeneratedSqlDocuments();
    const uri = schemaUri();
    state.textDocuments.push(
      makeDocument(`namespace app:\n  entity users:\n    id: serial @pk\n`, {
        uri,
        fileName: uri.fsPath,
      })
    );
    await showGeneratedSql(compiled(uri, "old"), "old");

    const outcome = await regenerateGeneratedSql(uriForSchema(uri), "sqlite");
    expect(outcome?.kind).toBe("compiled");
    expect(
      state.providers.get("yeti-sql").provideTextDocumentContent(uriForSchema(uri))
    ).toContain('CREATE TABLE "users"');
  });

  it("returns undefined for unknown generated documents and missing sources", async () => {
    expect(
      await regenerateGeneratedSql(Uri.from({ scheme: "yeti-sql", path: "/none.sql" }), "postgres")
    ).toBeUndefined();

    const uri = schemaUri();
    await showGeneratedSql(compiled(uri), "SELECT 1;");
    state.textDocuments = [];
    expect(await regenerateGeneratedSql(uriForSchema(uri), "postgres")).toBeUndefined();
  });

  it("returns compiled outcomes with errors without replacing content", async () => {
    registerGeneratedSqlDocuments();
    const uri = schemaUri();
    state.textDocuments.push(
      makeDocument(`namespace app:\n  entity`, {
        uri,
        fileName: uri.fsPath,
      })
    );
    await showGeneratedSql(compiled(uri, "old"), "old");

    const outcome = await regenerateGeneratedSql(uriForSchema(uri), "postgres");
    expect(outcome?.kind).toBe("compiled");
    expect(
      state.providers.get("yeti-sql").provideTextDocumentContent(uriForSchema(uri))
    ).toBe("old");
  });

  it("saves generated SQL beside a schema file", async () => {
    registerGeneratedSqlDocuments();
    const uri = schemaUri();
    await showGeneratedSql(compiled(uri, "SELECT 1;"), "SELECT 1;");
    const target = Uri.file(uri.fsPath.replace(/\.yeti$/, ".postgres.sql"));
    state.saveDialogResult = target;

    await saveGeneratedSql(uriForSchema(uri));

    expect(state.writtenFiles).toHaveLength(1);
    expect(state.writtenFiles[0]!.uri).toBe(target);
    expect(Buffer.from(state.writtenFiles[0]!.content).toString("utf8")).toBe(
      "SELECT 1;"
    );
  });

  it("uses the workspace folder for unsaved schemas", async () => {
    const uri = Uri.from({ scheme: "untitled", path: "/main.yeti" });
    state.workspaceFolders = [{ uri: Uri.file("/workspace"), name: "workspace" }];
    await showGeneratedSql(compiled(uri, "SELECT 2;"), "SELECT 2;");
    const target = Uri.file("/workspace/schema.mysql.sql");
    state.saveDialogResult = target;

    await saveGeneratedSql(uriForSchema(uri));
    expect(state.writtenFiles.at(-1)!.uri).toBe(target);
  });

  it("omits the default URI without a workspace folder", async () => {
    const uri = Uri.from({ scheme: "untitled", path: "/main.yeti" });
    state.workspaceFolders = undefined;
    await showGeneratedSql(compiled(uri, "SELECT 3;"), "SELECT 3;");
    state.saveDialogResult = undefined;

    await saveGeneratedSql(uriForSchema(uri));
    const vscode = await import("vscode");
    expect(vscode.window.showSaveDialog).toHaveBeenCalledWith(
      expect.objectContaining({ defaultUri: undefined })
    );
  });

  it("ignores unknown generated documents and cancelled saves", async () => {
    await saveGeneratedSql(Uri.from({ scheme: "yeti-sql", path: "/none.sql" }));
    expect(state.writtenFiles).toHaveLength(0);
  });
});
