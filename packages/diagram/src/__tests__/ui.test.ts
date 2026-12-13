// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { createIcon } from "../icons";
import { diagramMarkup } from "../markup";
import { DIAGRAM_STYLES, injectDiagramStyles } from "../styles";
import {
  BASE_FIELD_FONT_SIZE,
  applyTheme,
  readTheme,
  resolveScale,
} from "../theme";

describe("diagramMarkup", () => {
  it("renders the controls and layout menu", () => {
    const markup = diagramMarkup();

    expect(markup).toContain('class="yeti-diagram"');
    expect(markup).toContain('id="yeti-generate"');
    expect(markup).toContain('id="yeti-filter"');
    expect(markup).toContain('data-layout="snowflake"');
    expect(markup).toContain('data-layout="manual"');
    expect(markup).toContain('data-action="reset"');
    expect(markup).toContain('data-action="auto-color"');
  });
});

describe("injectDiagramStyles", () => {
  afterEach(() => {
    document.head.innerHTML = "";
    document.body.innerHTML = "";
  });

  it("injects the stylesheet once per document", () => {
    expect(DIAGRAM_STYLES).toContain(".yeti-diagram");
    injectDiagramStyles(document);
    injectDiagramStyles(document);

    const styles = document.head.querySelectorAll("style[data-yeti-diagram]");
    expect(styles).toHaveLength(1);
    expect(styles[0]?.textContent).toContain(".yeti-diagram .app");
  });
});

describe("createIcon", () => {
  it("creates accessible SVG icons and clones cached templates", () => {
    const icon = createIcon("key");
    const clone = createIcon("key");

    expect(icon.tagName.toLowerCase()).toBe("svg");
    expect(icon.getAttribute("viewBox")).toBe("0 0 256 256");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(icon.innerHTML).toContain("<path");
    expect(clone).not.toBe(icon);
    expect(clone.innerHTML).toBe(icon.innerHTML);
  });
});

describe("theme", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  function rootWith(styles: Record<string, string> = {}) {
    const root = document.createElement("div");
    for (const [key, value] of Object.entries(styles)) {
      root.style.setProperty(key, value);
    }
    document.body.append(root);
    return root;
  }

  it("reads custom properties for editor size and fonts", () => {
    const root = rootWith({
      "--vscode-editor-font-size": "16px",
      "--vscode-font-family": "Inter",
      "--vscode-editor-font-family": "Mono",
    });

    expect(readTheme(root)).toEqual({
      editorFontSize: 16,
      uiFont: "Inter",
      monoFont: "Mono",
    });
    expect(BASE_FIELD_FONT_SIZE).toBe(12);
  });

  it("uses the explicit fallback size, inherited size, or default", () => {
    const blank = rootWith();
    expect(readTheme(blank, 20).editorFontSize).toBe(20);

    vi.stubGlobal(
      "getComputedStyle",
      () =>
        ({
          getPropertyValue: () => "",
          fontSize: "18px",
          fontFamily: "Inherited UI",
        }) as unknown as CSSStyleDeclaration
    );
    expect(readTheme(blank).editorFontSize).toBe(18);
    expect(readTheme(blank).uiFont).toBe("Inherited UI");

    vi.stubGlobal(
      "getComputedStyle",
      () =>
        ({
          getPropertyValue: () => "",
          fontSize: "",
          fontFamily: "",
        }) as unknown as CSSStyleDeclaration
    );
    expect(readTheme(blank)).toEqual({
      editorFontSize: 14,
      uiFont: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif',
      monoFont: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
    });
  });

  it("resolves overrides and clamps the scale", () => {
    const root = rootWith({ "--vscode-editor-font-size": "12px" });

    expect(resolveScale(root, 24).scale).toBe(2);
    expect(resolveScale(root, undefined).scale).toBe(1);
    expect(resolveScale(root, 1).scale).toBe(0.75);
    expect(resolveScale(root, 100).scale).toBe(3);
    expect(resolveScale(root, undefined, 18).theme.editorFontSize).toBe(12);
  });

  it("applies CSS variables to the root", () => {
    const root = rootWith();
    applyTheme(
      root,
      { editorFontSize: 14, uiFont: "UI", monoFont: "MONO" },
      1.5
    );

    expect(root.style.getPropertyValue("--ui-scale")).toBe("1.5");
    expect(root.style.getPropertyValue("--yeti-ui-font")).toBe("UI");
    expect(root.style.getPropertyValue("--yeti-mono-font")).toBe("MONO");
  });
});
