const assert = require("node:assert");
const vscode = require("vscode");

const EXTENSION_ID = "kiranojhanp.yeti";

async function waitFor(predicate, timeout = 15000, interval = 100) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, interval));
  }
  throw new Error("Timed out waiting for condition");
}

suite("Yeti extension", () => {
  test("activates and registers its commands", async () => {
    const extension = vscode.extensions.getExtension(EXTENSION_ID);
    assert.ok(extension, "extension should be installed in the test host");

    await extension.activate();
    assert.ok(extension.isActive, "extension should activate");

    const commands = await vscode.commands.getCommands(true);
    for (const command of [
      "yeti.openDiagram",
      "yeti.generateSql",
      "yeti.regenerateSql",
      "yeti.saveGeneratedSql",
      "yeti.selectDialect",
      "yeti.exportDiagram",
    ]) {
      assert.ok(commands.includes(command), `${command} should be registered`);
    }
  });

  test("reports diagnostics for an incomplete foreign key and recovers", async () => {
    const folder = vscode.workspace.workspaceFolders?.[0];
    assert.ok(folder, "test workspace should be open");
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.joinPath(folder.uri, "schema.yeti")
    );

    await vscode.window.showTextDocument(document);

    const edit = new vscode.WorkspaceEdit();
    edit.insert(
      document.uri,
      new vscode.Position(document.lineCount, 0),
      "\n  entity teams:\n    id: serial @pk\n    lead_id: integer! @fk(> people.id)\n"
    );
    await vscode.workspace.applyEdit(edit);

    await waitFor(
      () =>
        vscode.languages
          .getDiagnostics(document.uri)
          .some(
            (diagnostic) =>
              String(diagnostic.code) === "VALIDATE.UNKNOWN_FK_TARGET"
          ),
      20000
    );

    const fix = new vscode.WorkspaceEdit();
    fix.insert(
      document.uri,
      new vscode.Position(document.lineCount, 0),
      "\n  entity people:\n    id: serial @pk\n"
    );
    await vscode.workspace.applyEdit(fix);

    await waitFor(
      () => vscode.languages.getDiagnostics(document.uri).length === 0,
      20000
    );
  });

  test("opens the diagram preview without errors", async () => {
    const document = await vscode.workspace.openTextDocument({
      language: "yeti",
      content: [
        "namespace app:",
        "  entity users:",
        "    id: serial @pk",
        "",
      ].join("\n"),
    });

    await vscode.window.showTextDocument(document);
    await vscode.commands.executeCommand("yeti.openDiagram");
  });
});
