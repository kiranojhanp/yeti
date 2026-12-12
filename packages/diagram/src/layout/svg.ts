import { HEAD, ROW, rowCenterFromTop, type Box } from "./model";
import type { Diagram } from "./layout";
import { portOffsets } from "./route";
import {
  crowFootSymbol,
  SYMBOL_SCALE,
  tableColor,
  type Notation,
  type SymbolsMode,
} from "./symbols";

export interface RenderOptions {
  /** Defaults to Crow's Foot. Numeric shows only the maximum, as 1 or *. */
  notation?: Notation;
  /** Hidden removes every symbol and numeric label. Defaults to always. */
  symbols?: SymbolsMode;
}

const esc = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "");

function rgb(header: string): [number, number, number] {
  if (header.length === 4) {
    return [...header.slice(1)].map((value) =>
      parseInt(value + value, 16)
    ) as [number, number, number];
  }
  return [1, 3, 5].map((index) =>
    parseInt(header.slice(index, index + 2), 16)
  ) as [number, number, number];
}

function shorten(text: string, limit: number): string {
  const characters = [...text];
  let count = 0;
  for (let index = 0; index < characters.length; index++) {
    const character = characters[index]!;
    count += /[^\x00-\xff]/.test(character)
      ? 1.75
      : /[MW@]/.test(character)
        ? 1.42
        : 1;
    if (count > limit) {
      return esc(
        characters.slice(0, Math.max(1, index - 1)).join("") + "…"
      );
    }
  }
  return esc(text);
}

function card(box: Box): string {
  const { id, name, fields, x, y, w, h } = box;
  const scale = box.scale ?? 1;
  const headerHeight = HEAD * scale;
  const header = tableColor(box);
  const [red, green, blue] = rgb(header);
  const title =
    red * 0.3 + green * 0.59 + blue * 0.11 > 192
      ? "#263345"
      : "#ffffff";

  const rows = box.collapsed
    ? ""
    : fields
        .map((field, index) => {
          const centerY = rowCenterFromTop(box, index);
          const rowHeight = (box.scale ?? 1) * ROW;
          const marker = field.pk ? "PK" : field.fk ? "FK" : field.unique ? "U" : "";
          const markerColor = field.pk
            ? "#ce8b13"
            : field.fk
              ? "#5471d6"
              : "#7a8289";
          const available = w - 36;
          const nameX = marker ? 32 : 12;
          const nameWidth = Math.max(
            available * 0.48,
            available - field.type.length * 7.2
          );
          return `<g data-row="${index}">
      <title>${esc(field.name)} · ${esc(field.type)}${field.pk ? " · Primary key" : ""}${field.fk ? " · Foreign key" : ""}</title>
      <rect y="${centerY - rowHeight / 2}" width="${w}" height="${rowHeight}" fill="#f5f5f5"/>
      ${marker ? `<text x="12" y="${centerY + 4}" font-size="10" font-weight="700" fill="${markerColor}">${marker}</text>` : ""}
      <text x="${nameX}" y="${centerY + 5}" font-size="15" fill="#505860">${shorten(field.name, nameWidth / 7.8)}</text>
      <text x="${w - 12}" y="${centerY + 5}" text-anchor="end" font-size="14.2" fill="#7a8289">${shorten(field.type, Math.max(12, (available - Math.min(nameWidth, field.name.length * 7.8)) / 7.2))}</text>
    </g>`;
        })
        .join("");

  return `<g class="node" data-node="${id}" transform="translate(${x - w / 2} ${y - h / 2})">
    <rect width="${w}" height="${headerHeight}" fill="${header}"/>
    <text x="12" y="${headerHeight / 2 + 5.5}" font-size="16.5" font-weight="700" fill="${title}">${shorten(name, (w - 24) / 9.3)}</text>
    ${box.namespace ? `<text x="${w - 12}" y="${headerHeight / 2 + 4}" text-anchor="end" font-size="10" fill="${title}" opacity="0.75">${shorten(box.namespace, (w - 24) / 6)}</text>` : ""}
    ${rows}
    <rect class="border" width="${w}" height="${h}" stroke="none" fill="none"/>
  </g>`;
}

/** A complete standalone SVG document with 32 px of padding per side. */
export function renderSvg(
  diagram: Diagram,
  { notation = "crows-foot", symbols = "always" }: RenderOptions = {}
): string {
  const shifts = portOffsets(diagram.links);

  const edges = diagram.paths
    .map((path, index) => {
      const points = path.map((point) => `${point.x},${point.y}`).join(" ");
      const link = diagram.links[index];
      let marks = "";

      if (symbols !== "hidden" && path.length && link) {
        const tips = [
          {
            tip: path[0]!,
            next: path[1] ?? path[0]!,
            end: link.a,
            box: diagram.boxes[link.a.id],
          },
          {
            tip: path[path.length - 1]!,
            next: path[path.length - 2] ?? path[0]!,
            end: link.b,
            box: diagram.boxes[link.b.id],
          },
        ];

        marks = tips
          .map(({ tip, next, end, box }) => {
            if (!box) return "";
            // Point the glyph from the table toward the wire (away from the card).
            const angle = Math.atan2(next.y - tip.y, next.x - tip.x);
            const available =
              Math.hypot(tip.x - next.x, tip.y - next.y) /
              (path.length === 2 ? 2 : 1);
            const scale =
              Math.min(
                1,
                Math.max(0.8, shifts.get(end)?.scale ?? 1),
                available / 28
              ) * SYMBOL_SCALE;

            if (notation === "crows-foot") {
              return `<g class="cardinality" data-cardinality="${end.relation}" transform="translate(${tip.x} ${tip.y}) rotate(${(angle * 180) / Math.PI}) scale(${scale})">${crowFootSymbol(end.relation, "#2267a3", "#fbfbfb")}</g>`;
            }

            const x = tip.x + Math.cos(angle) * 9;
            const y = tip.y + Math.sin(angle) * 9 - 6;
            return `<text class="cardinality" x="${x}" y="${y}" font-size="${end.many ? 16 : 13.5}" font-weight="600" text-anchor="middle" fill="#293443" stroke="#fbfbfb" stroke-width="3" paint-order="stroke">${end.many ? "*" : "1"}</text>`;
          })
          .join("");
      }

      return `<g data-edge="${index}" class="edge">
      <polyline class="wire" points="${points}" stroke="#569fdc" stroke-width="3" stroke-linejoin="round" fill="none"/>
      ${marks}
    </g>`;
    })
    .join("");

  const cards = diagram.boxes.map(card).join("");
  const width = diagram.width + 64;
  const height = diagram.height + 64;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${diagram.left - 32} ${diagram.top - 32} ${width} ${height}">
<title>${esc(diagram.algorithm)} ER diagram</title>
<rect x="${diagram.left - 32}" y="${diagram.top - 32}" width="${width}" height="${height}" fill="#fbfbfb"/>
<g font-family="Arial, Helvetica, sans-serif">${edges}${cards}</g>
</svg>`;
}
