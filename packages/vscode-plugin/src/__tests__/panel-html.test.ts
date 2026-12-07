import { describe, expect, it } from "vitest";
import { getPanelHtml } from "../panel-html";

const html = getPanelHtml({
  cspSource: "vscode-webview:",
  nonce: "test-nonce",
});

describe("getPanelHtml", () => {
  it("uses the webview CSP source and script nonce", () => {
    expect(html).toContain("style-src vscode-webview: 'unsafe-inline'");
    expect(html).toContain("script-src 'nonce-test-nonce'");
    expect(html).toContain('<script nonce="test-nonce">');
  });

  it("keeps every dialect selectable", () => {
    for (const dialect of ["postgres", "mysql", "sqlite", "mssql"]) {
      expect(html).toContain(`data-dialect="${dialect}"`);
    }
  });

  it("keeps every panel action", () => {
    for (const action of ["copy", "save", "open", "showProblems"]) {
      expect(html).toContain(`data-action="${action}"`);
    }
  });

  it("loads no remote assets", () => {
    expect(html).not.toMatch(/https?:\/\//);
  });
});
