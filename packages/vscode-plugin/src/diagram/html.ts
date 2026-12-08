import { diagramMarkup, DIAGRAM_STYLES } from "@yeti-org/diagram";

export interface DiagramHtmlOptions {
  cspSource: string;
  scriptUri: string;
}

export function getDiagramHtml({
  cspSource,
  scriptUri,
}: DiagramHtmlOptions): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta
    http-equiv="Content-Security-Policy"
    content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src ${cspSource}; img-src ${cspSource} data:;"
  />
  <title>Yeti Diagram</title>
  <style>html, body { height: 100%; margin: 0; overflow: hidden; }</style>
  <style data-yeti-diagram>${DIAGRAM_STYLES}</style>
</head>
<body>
${diagramMarkup()}
<script type="module" src="${scriptUri}"></script>
</body>
</html>`;
}
