export const BASE_FIELD_FONT_SIZE = 12;
const FALLBACK_UI =
  'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';
const FALLBACK_MONO =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

export interface DiagramTheme {
  editorFontSize: number;
  uiFont: string;
  monoFont: string;
}

export function readTheme(
  root: HTMLElement,
  fallbackEditorFontSize = 0
): DiagramTheme {
  const styles = getComputedStyle(root);
  const editorSize = Number.parseFloat(
    styles.getPropertyValue("--vscode-editor-font-size")
  );
  const inheritedSize = Number.parseFloat(styles.fontSize);

  return {
    editorFontSize:
      Number.isFinite(editorSize) && editorSize > 0
        ? editorSize
        : fallbackEditorFontSize > 0
          ? fallbackEditorFontSize
          : Number.isFinite(inheritedSize) && inheritedSize > 0
            ? inheritedSize
            : 14,
    uiFont:
      styles.getPropertyValue("--vscode-font-family").trim() ||
      styles.fontFamily ||
      FALLBACK_UI,
    monoFont:
      styles.getPropertyValue("--vscode-editor-font-family").trim() ||
      FALLBACK_MONO,
  };
}

export function resolveScale(
  root: HTMLElement,
  fontSizeOverride: number | undefined,
  editorFontSize = 0
): { scale: number; theme: DiagramTheme } {
  const theme = readTheme(root, editorFontSize);
  const fontSize =
    fontSizeOverride && fontSizeOverride > 0
      ? fontSizeOverride
      : theme.editorFontSize;

  return {
    theme,
    scale: clamp(fontSize / BASE_FIELD_FONT_SIZE, 0.75, 3),
  };
}

export function applyTheme(
  root: HTMLElement,
  theme: DiagramTheme,
  scale: number
): void {
  root.style.setProperty("--ui-scale", String(scale));
  root.style.setProperty("--yeti-ui-font", theme.uiFont);
  root.style.setProperty("--yeti-mono-font", theme.monoFont);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}
