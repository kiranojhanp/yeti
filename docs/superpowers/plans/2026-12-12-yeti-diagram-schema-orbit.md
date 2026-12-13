# Yeti Diagram: Schema Orbit Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace `elkjs` in the Yeti VS Code diagram with a deterministic, DOM-free engine that places, routes, measures and renders entity-relationship diagrams, and add the Schema Orbit UX around it.

**Architecture:** A new `packages/diagram/src/layout/` module holds the model, adapter, three placement algorithms, collision separation, orthogonal router, metrics, symbols and SVG renderer. `view.ts` consumes it for placement and routed edges while keeping the existing DOM cards. The extension host consumes the same modules for SVG export and persistence.

**Tech Stack:** TypeScript (ESM, strict), Vitest, tsup, VS Code webview, `@yeti-org/parse`.

**Spec:** `docs/superpowers/specs/2026-12-12-yeti-diagram-schema-orbit-design.md`

## Global Constraints

- Card geometry, multiplied by `--ui-scale`: width 260, header 36, field row 24, bottom padding 6.
- Engine modules must not import the DOM, `vscode`, or `elkjs`. They may import types from `../data`.
- Layout modes: `snowflake` → radial, `vertical` → hierarchical/vertical, `horizontal` → hierarchical/horizontal, `force-directed` → force-directed, `manual` → no placement.
- Re-run placement only when schema structure, layout mode, or spacing changes. Card-size changes (collapse, font scale) only re-route and re-measure.
- Defaults: spacing 80 (range 24–200, step 4), notation `crows-foot`, symbols `auto`.
- SVG export runs at scale 1 with 32 px padding per side and includes all symbols unless `symbols: "hidden"`.
- Clean reimplementation only; do not copy `~/Downloads/schema-orbit` source verbatim.
- Remove `elkjs` from `@yeti-org/diagram` dependencies and from the webview bundle.
- Existing `data.test.ts` tests must pass unchanged.

## Review Focus

- A link points at a missing node or field, or a node has duplicate short names across namespaces: skip only that link, never corrupt `boxes`/`paths` indices or throw.
- A `1:1` ref where neither column is annotated nullable, and a `1:N`/`N:1` where the FK has no annotation: render `1`/`1` (and `1` at the one-end), never a blank or inverted glyph.
- Collapsing or expanding a table while an auto layout is active: do not re-place the whole diagram; lower cards must not overlap and edges must re-route to the new header.
- Dragging a card in an auto mode, then reopening the editor: keep the drag; then changing spacing or mode: re-seed and discard the drag.
- A 100-table schema, or many links sharing one field: finish within the performance target, do not freeze, and split shared ports instead of stacking glyphs.

---

### Task 1: Layout model, adapter and cardinality mapping

**Files:**
- Create: `packages/diagram/src/layout/model.ts`
- Create: `packages/diagram/src/layout/adapter.ts`
- Modify: `packages/diagram/src/data.ts` (`DiagramField`, `toDiagramField`, `DiagramLayout`)
- Test: `packages/diagram/src/__tests__/adapter.test.ts`

**Interfaces:**
- Consumes: `DiagramData`, `DiagramEdge`, `DiagramField`, `DiagramNode`, `DiagramLayout` from `../data`.
- Produces:
  - `type Cardinality = "0..1" | "1" | "0..*" | "1..*"`
  - `CARDINALITY_LABELS: Record<Cardinality, string>`
  - `HEAD = 36`, `ROW = 24`, `PAD = 6`, `DEPTH_COLORS`
  - `type Orientation = "horizontal" | "vertical"`
  - `interface Point { x: number; y: number }`
  - `interface LayoutField { name; type; pk; fk; required; unique }`
  - `interface LayoutTable { name; namespace?; header?; fields; w; h; collapsed? }`
  - `interface LayoutEnd { id; fields; many; relation }`
  - `interface LayoutLink { a; b; name?; inactive? }`
  - `interface LayoutSchema { tables; links }`
  - `interface Box extends LayoutTable, Point { id; depth; role }`
  - `function offset(b: Box, e: LayoutEnd): number`
  - `const CARD = { width: 260, header: 36, field: 24, padding: 6 }`
  - `interface CardSize { width: number; height: number }`
  - `interface AdapterOptions { collapsed: ReadonlySet<string>; scale: number }`
  - `function measureCard(node: DiagramNode, options: AdapterOptions): CardSize`
  - `function mapCardinality(edge: DiagramEdge, from: DiagramNode, to: DiagramNode): { a: Cardinality; b: Cardinality }`
  - `function toLayoutSchema(data: DiagramData, options: AdapterOptions): LayoutSchema`

- [ ] **Step 1: Write the failing adapter test**

```ts
import { describe, expect, it } from "vitest";
import type { DiagramData, DiagramEdge, DiagramNode } from "../data";
import { CARD, mapCardinality, measureCard, toLayoutSchema } from "../layout/adapter";

function node(
  id: string,
  name: string,
  fields: Array<Partial<DiagramNode["fields"][number]> & { name: string }>
): DiagramNode {
  return {
    id,
    kind: "entity",
    namespace: "app",
    name,
    fields: fields.map((field) => ({
      type: "integer",
      kind: "scalar",
      pk: false,
      fk: false,
      unique: false,
      required: true,
      ...field,
    })),
  };
}

function edge(
  from: string,
  to: string,
  fromField: string,
  toField: string | undefined,
  cardinality: DiagramEdge["cardinality"]
): DiagramEdge {
  return { id: `${from}.${fromField}->${to}.${toField ?? ""}`, from, to, fromField, toField, cardinality };
}

function data(nodes: DiagramNode[], edges: DiagramEdge[]): DiagramData {
  return { hasSchema: true, fileName: "schema.yeti", filePath: "/tmp/schema.yeti", nodes, edges, errorCount: 0 };
}

const users = node("entity:app.users", "users", [{ name: "id", pk: true }]);
const posts = node("entity:app.posts", "posts", [
  { name: "id", pk: true },
  { name: "author_id", required: true },
]);

describe("mapCardinality", () => {
  it("maps N:1 with a required FK to 0..* / 1", () => {
    expect(mapCardinality(edge(posts.id, users.id, "author_id", "id", "N:1"), posts, users)).toEqual({
      a: "0..*",
      b: "1",
    });
  });

  it("maps N:1 with a nullable FK to 0..* / 0..1", () => {
    const nullable = node("entity:app.posts", "posts", [{ name: "author_id", required: false }]);
    expect(mapCardinality(edge(nullable.id, users.id, "author_id", "id", "N:1"), nullable, users)).toEqual({
      a: "0..*",
      b: "0..1",
    });
  });

  it("maps 1:N with a nullable right FK to 0..1 / 0..*", () => {
    const nullable = node("entity:app.posts", "posts", [{ name: "author_id", required: false }]);
    expect(mapCardinality(edge(users.id, nullable.id, "id", "author_id", "1:N"), users, nullable)).toEqual({
      a: "0..1",
      b: "0..*",
    });
  });

  it("maps 1:1 per-end nullability and defaults unknown to 1 / 1", () => {
    const left = node("entity:app.a", "a", [{ name: "id" }]);
    const right = node("entity:app.b", "b", [{ name: "a_id" }]);
    expect(mapCardinality(edge(left.id, right.id, "id", "a_id", "1:1"), left, right)).toEqual({
      a: "1",
      b: "1",
    });
    const nullableLeft = node("entity:app.a", "a", [{ name: "id", required: false }]);
    expect(mapCardinality(edge(nullableLeft.id, right.id, "id", "a_id", "1:1"), nullableLeft, right)).toEqual({
      a: "0..1",
      b: "1",
    });
  });

  it("maps N:N to 0..* / 0..*", () => {
    expect(mapCardinality(edge(posts.id, users.id, "author_id", "id", "N:N"), posts, users)).toEqual({
      a: "0..*",
      b: "0..*",
    });
  });
});

describe("toLayoutSchema", () => {
  it("preserves link order and splits composite fields", () => {
    const links = node("entity:app.links", "links", [
      { name: "user_id" },
      { name: "role_id" },
    ]);
    const schema = toLayoutSchema(
      data([users, links], [edge(links.id, users.id, "user_id, role_id", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links[0]!.a.fields).toEqual(["user_id", "role_id"]);
  });

  it("resolves the target primary key when the edge has no toField", () => {
    const teams = node("entity:app.teams", "teams", [{ name: "id", pk: true }]);
    const members = node("entity:app.members", "members", [{ name: "team", kind: "entity" }]);
    const schema = toLayoutSchema(
      data([members, teams], [edge(members.id, teams.id, "team", undefined, "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links[0]!.b.fields).toEqual(["id"]);
  });

  it("skips links whose endpoint node is missing", () => {
    const schema = toLayoutSchema(
      data([users], [edge("entity:app.missing", users.id, "id", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(0);
  });

  it("skips links whose declared field is missing", () => {
    const schema = toLayoutSchema(
      data([users, posts], [edge(posts.id, users.id, "nope", "id", "N:1")]),
      { collapsed: new Set(), scale: 1 }
    );
    expect(schema.links).toHaveLength(0);
  });

  it("keeps fields for collapsed cards and measures the header only", () => {
    const schema = toLayoutSchema(data([posts], []), {
      collapsed: new Set([posts.id]),
      scale: 1,
    });
    expect(schema.tables[0]!.fields).toHaveLength(2);
    expect(schema.tables[0]!.collapsed).toBe(true);
    expect(schema.tables[0]!.h).toBe(CARD.header);
  });
});

describe("measureCard", () => {
  it("scales width, field rows and bottom padding", () => {
    expect(measureCard(posts, { collapsed: new Set(), scale: 2 })).toEqual({
      width: CARD.width * 2,
      height: (CARD.header + 2 * CARD.field + CARD.padding) * 2,
    });
  });

  it("returns header height when collapsed", () => {
    expect(measureCard(posts, { collapsed: new Set([posts.id]), scale: 1 })).toEqual({
      width: CARD.width,
      height: CARD.header,
    });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/adapter.test.ts`
Expected: FAIL — cannot resolve `../layout/adapter`.

- [ ] **Step 3: Implement the model and adapter**

Create `model.ts` with the types and constants above. `DEPTH_COLORS` is `["#316998", "#16a085", "#c0392b", "#ed9815"]`. `offset` returns `-b.h / 2 + HEAD / 2` when `b.collapsed` or the field index is not found, else `-b.h / 2 + HEAD + ROW * (0.5 + index)`.

Create `adapter.ts`:
- `measureCard`: width `CARD.width * scale`; height `(CARD.header + Math.max(node.fields.length, 1) * CARD.field + CARD.padding) * scale`, or `CARD.header * scale` when collapsed.
- `mapCardinality`: switch on `edge.cardinality`; nullable when `required === false`; formula from the spec's cardinality section.
- `toLayoutSchema`: one table per node in order; keep full `fields` even when collapsed; set `collapsed`; one link per edge in order, skipping edges whose node index is missing. Resolve `fromField`/`toField` by splitting on commas and keeping names that exist; if a declared field has no matching name, skip the link. If `toField` is omitted (entity-typed relation), use the target's PK fields, else its first field.
- In `data.ts`, add `required: boolean` to `DiagramField` and set `required: field.nullability === "not_null"` in `toDiagramField`. Add `"force-directed"` to `DiagramLayout`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/adapter.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/model.ts packages/diagram/src/layout/adapter.ts packages/diagram/src/data.ts packages/diagram/src/__tests__/adapter.test.ts
git commit -m "feat(diagram): add layout model and Yeti data adapter"
```

---

### Task 2: Hierarchical placement

**Files:**
- Create: `packages/diagram/src/layout/hierarchy.ts`
- Test: `packages/diagram/src/__tests__/hierarchy.test.ts`

**Interfaces:**
- Consumes: `Box`, `LayoutLink`, `LayoutEnd`, `Orientation`, `offset` from `./model` (`Orientation` is defined there in Task 1 and re-exported from `layout.ts` in Task 6).
- Produces: `function hierarchical(nodes: Box[], links: LayoutLink[], boxes: Box[], gap: number, orientation: Orientation): void` — mutates `nodes` coordinates.

Port the behavior in the spec's "Tabular placement" section. Pin these constants:
- 6 barycenter passes, alternating direction; weight `barycenter * 0.65 + initial * 0.35`; 0.7 field-offset weight.
- 10 isotonic passes, alternating layer direction; aim `b.y * 0.36 + target * 0.64`.
- Fact-table root when a name matches `/(^|\.)(fact|fct)(_|$)/i`.
- `columnGap = max(48, gap)`; `vGap = max(30, gap * 0.78, min(gap * 2.25, clearance))`.
- Vertical orientation swaps main/cross axis: main uses `y`/`h`, cross uses `x`/`w`; ports still use `offset`.

- [ ] **Step 1: Write the failing hierarchy test**

```ts
import { describe, expect, it } from "vitest";
import { hierarchical } from "../layout/hierarchy";
import type { Box, LayoutLink } from "../layout/model";

function box(id: number, name: string): Box {
  return { id, name, fields: [], w: 260, h: 100, x: 0, y: 0, depth: 0, role: 0 };
}

// `child` is the many end, `parent` is the one end; the engine orients the
// dependency from the referenced key to the foreign key.
function link(child: number, parent: number): LayoutLink {
  return {
    a: { id: child, fields: [], many: true, relation: "0..*" },
    b: { id: parent, fields: [], many: false, relation: "1" },
  };
}

describe("hierarchical", () => {
  it("ranks dependents after their parents on the horizontal axis", () => {
    const nodes = [box(0, "users"), box(1, "posts"), box(2, "comments")];
    hierarchical(nodes, [link(1, 0), link(2, 1)], nodes, 80, "horizontal");
    expect(nodes[0]!.x).toBeLessThan(nodes[1]!.x);
    expect(nodes[1]!.x).toBeLessThan(nodes[2]!.x);
  });

  it("ranks dependents below their parents on the vertical axis", () => {
    const nodes = [box(0, "users"), box(1, "posts")];
    hierarchical(nodes, [link(1, 0)], nodes, 80, "vertical");
    expect(nodes[0]!.y).toBeLessThan(nodes[1]!.y);
  });

  it("is deterministic", () => {
    const make = () => [box(0, "a"), box(1, "b"), box(2, "c")];
    const first = make();
    const second = make();
    const links = [link(1, 0), link(2, 0)];
    hierarchical(first, links, first, 80, "horizontal");
    hierarchical(second, links, second, 80, "horizontal");
    expect(first.map((b) => [b.x, b.y])).toEqual(second.map((b) => [b.x, b.y]));
  });

  it("keeps every coordinate finite", () => {
    const nodes = [box(0, "a"), box(1, "b")];
    hierarchical(nodes, [link(1, 0)], nodes, 80, "horizontal");
    for (const b of nodes) {
      expect(Number.isFinite(b.x)).toBe(true);
      expect(Number.isFinite(b.y)).toBe(true);
    }
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/hierarchy.test.ts`
Expected: FAIL — cannot resolve `../layout/hierarchy`.

- [ ] **Step 3: Implement `hierarchical`**

Implement the six phases in order: orient links, remove feedback edges (keep them in `links` for routing), rank (longest path or fact-root breadth-first), place shared leaves, barycenter-order, isotonic-relax, then the wide-diagram terminal adjustment. Use stable id tie-breaks.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/hierarchy.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/hierarchy.ts packages/diagram/src/__tests__/hierarchy.test.ts
git commit -m "feat(diagram): add hierarchical placement"
```

---

### Task 3: Radial and force-directed placement

**Files:**
- Create: `packages/diagram/src/layout/radial.ts`
- Create: `packages/diagram/src/layout/force.ts`
- Test: `packages/diagram/src/__tests__/placement.test.ts`

**Interfaces:**
- Consumes: `Box`, `LayoutSchema`, `LayoutLink` from `./model`.
- Produces:
  - `interface Forest { components: number[][]; children: number[][]; neighbors: number[][] }`
  - `function forest(schema: LayoutSchema, boxes: Box[]): Forest`
  - `function radial(nodes: Box[], children: number[][], boxes: Box[], gap: number): void`
  - `function force(nodes: Box[], neighbors: number[][], boxes: Box[], gap: number): void`

Pin these constants:
- `forest`: fact prefix wins; score `Number(isFact) * boxes.length + degree`; BFS depth; role `min(2, depth)`.
- `radial`: `widen = max(1, ringCount / 5.8)`; `rx = (maxW + gap) * widen`; `ry = (maxH / 2 + root.h / 2 + gap * 0.88) * widen`; ring radius `max(previous + max(0.8, 1 / widen) * 0.62, count / (2π * widen))`.
- `force`: golden-angle init, `size = sqrt(n) * (180 + gap)`; 260 iterations (125 above 150 nodes); damping 0.72; centre pull 0.003/0.005; spring 0.055; repulsion 4.1 with a 70 cap and 0.16 extra; no randomness.

- [ ] **Step 1: Write the failing placement test**

```ts
import { describe, expect, it } from "vitest";
import { forest, radial } from "../layout/radial";
import { force } from "../layout/force";
import type { Box, LayoutSchema } from "../layout/model";

function box(id: number, name: string, w = 260, h = 100): Box {
  return { id, name, fields: [], w, h, x: 0, y: 0, depth: -1, role: 0 };
}

function schema(names: string[], pairs: Array<[number, number]>): LayoutSchema {
  return {
    tables: names.map((name) => ({ name, fields: [], w: 260, h: 100 })),
    links: pairs.map(([a, b]) => ({
      a: { id: a, fields: [], many: true, relation: "0..*" },
      b: { id: b, fields: [], many: false, relation: "1" },
    })),
  };
}

describe("radial", () => {
  it("puts deeper nodes farther from the root ring", () => {
    const g = schema(["hub", "a", "b"], [[0, 1], [0, 2]]);
    const boxes = g.tables.map((t, id) => box(id, t.name));
    const { components, children, neighbors } = forest(g, boxes);
    expect(components).toHaveLength(1);
    radial(boxes, children, boxes, 80);
    const distance = (b: Box) => Math.hypot(b.x - boxes[0]!.x, b.y - boxes[0]!.y);
    expect(distance(boxes[1]!)).toBeGreaterThan(0);
    expect(distance(boxes[2]!)).toBeGreaterThan(0);
    expect(neighbors[0]!.sort()).toEqual([1, 2]);
  });
});

describe("force", () => {
  it("is deterministic and keeps linked cards apart", () => {
    const g = schema(["a", "b"], [[0, 1]]);
    const first = g.tables.map((t, id) => box(id, t.name));
    const second = g.tables.map((t, id) => box(id, t.name));
    const f1 = forest(g, first);
    const f2 = forest(g, second);
    force(first, f1.neighbors, first, 80);
    force(second, f2.neighbors, second, 80);
    expect(first.map((b) => [b.x, b.y])).toEqual(second.map((b) => [b.x, b.y]));
    const gap = Math.hypot(first[0]!.x - first[1]!.x, first[0]!.y - first[1]!.y);
    expect(gap).toBeGreaterThan(80);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/placement.test.ts`
Expected: FAIL — cannot resolve `../layout/radial`.

- [ ] **Step 3: Implement `forest`, `radial` and `force`**

Implement the reference behavior with the pinned constants. `forest` mutates `depth` and `role`; `radial` and `force` only write `x`/`y`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/placement.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/radial.ts packages/diagram/src/layout/force.ts packages/diagram/src/__tests__/placement.test.ts
git commit -m "feat(diagram): add radial and force-directed placement"
```

---

### Task 4: Orthogonal router and port offsets

**Files:**
- Create: `packages/diagram/src/layout/route.ts`
- Test: `packages/diagram/src/__tests__/route.test.ts`

**Interfaces:**
- Consumes: `Box`, `LayoutEnd`, `LayoutLink`, `Point`, `ROW`, `offset` from `./model`.
- Produces:
  - `interface RouteOptions { rounded?: boolean; full?: boolean }` (defaults `true`, `true`)
  - `function portOffsets(links: LayoutLink[]): Map<LayoutEnd, { shift: number; scale: number }>`
  - `function route(boxes: Box[], links: LayoutLink[], options?: RouteOptions): Point[][]`

Port the spec's routing behavior, extended to the dominant axis:
- Choose horizontal ports when `|dx| >= |dy|`, vertical ports otherwise.
- Horizontal: `p = (src.x ± src.w/2, src.y + offset(src, a))`, `q = (dst.x ∓ dst.w/2, dst.y + offset(dst, b))`.
- Vertical: `p = (src.x + offset(src, a), src.y ± src.h/2)`, `q = (dst.x + offset(dst, b), dst.y ∓ dst.h/2)`.
- Inset `7 + (i * 7) % 5`; bend cost 24; A* turn cost 24; shared-run penalty `min(130, shared * 0.8)`; crossing penalty 36; lane extra 7; candidate fractions `[0.5, 0.28, 0.72, 0.12, 0.88, 0.4, 0.6, 0, 1]`; side lengths `[34, 48, 22, 12, 65]`; detour widths `[25, 12]`; round radius `min(8, before/2, after/2)` with terminal reserve `max(2, lead - 28)`.
- `portOffsets`: group by `id + ":" + fields[0]`; split the row pitch when more than one symbol group shares a port; scale `pitch / 22`.
- `full: false` skips A* and uses the best candidate route.

- [ ] **Step 1: Write the failing router test**

```ts
import { describe, expect, it } from "vitest";
import { portOffsets, route } from "../layout/route";
import type { Box, LayoutLink } from "../layout/model";

function box(id: number, name: string, x: number, y: number, w = 260, h = 100): Box {
  return { id, name, fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }], w, h, x, y, depth: 0, role: 0 };
}

function link(a: number, b: number, field = "id"): LayoutLink {
  return {
    a: { id: a, fields: [field], many: true, relation: "0..*" },
    b: { id: b, fields: [field], many: false, relation: "1" },
  };
}

describe("route", () => {
  it("attaches horizontal ports to the card sides", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 600, 100)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false, full: false });
    expect(path![0]!.x).toBe(230);
    expect(path!.at(-1)!.x).toBe(470);
    expect(path!.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
  });

  it("attaches vertical ports to the card sides", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 100, 600)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false, full: false });
    expect(path![0]!.y).toBe(150);
    expect(path!.at(-1)!.y).toBe(550);
  });

  it("produces axis-aligned segments before rounding", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 600, 300)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false });
    for (let i = 1; i < path!.length; i++) {
      const a = path![i - 1]!;
      const b = path![i]!;
      expect(a.x === b.x || a.y === b.y).toBe(true);
    }
  });

  it("routes around an intervening card in full mode", () => {
    const boxes = [box(0, "a", 100, 100), box(1, "b", 800, 100), box(2, "blocker", 450, 100)];
    const [path] = route(boxes, [link(0, 1)], { rounded: false, full: true });
    for (let i = 1; i < path!.length; i++) {
      const a = path![i - 1]!;
      const b = path![i]!;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const inside =
        Math.abs(mid.x - 450) < 130 && Math.abs(mid.y - 100) < 50;
      expect(inside).toBe(false);
    }
  });

  it("splits shared ports between different symbols", () => {
    const first = link(0, 1);
    const second = link(0, 1);
    second.a = { ...second.a, relation: "1..*" };
    const offsets = portOffsets([first, second]);
    expect(offsets.get(first.a)!.shift).not.toBe(offsets.get(second.a)!.shift);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/route.test.ts`
Expected: FAIL — cannot resolve `../layout/route`.

- [ ] **Step 3: Implement `portOffsets` and `route`**

Implement candidate generation, scoring, A* fallback, obstacle trimming for the terminal cards, track accumulation and rounding. Keep `route` deterministic by sorting links on `(distance, original index)`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/route.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/route.ts packages/diagram/src/__tests__/route.test.ts
git commit -m "feat(diagram): add orthogonal router and port splitting"
```

---

### Task 5: Bounds, overlaps and crossings

**Files:**
- Create: `packages/diagram/src/layout/measure.ts`
- Test: `packages/diagram/src/__tests__/measure.test.ts`

**Interfaces:**
- Consumes: `Box`, `Point` from `./model`.
- Produces:
  - `interface Bounds { left: number; top: number; width: number; height: number }`
  - `interface Metrics extends Bounds { overlaps: number; crossings: number; intersections: Point[] }`
  - `function bounds(boxes: Box[], paths: Point[][]): Bounds`
  - `function measure(boxes: Box[], paths: Point[][]): Metrics`

Port the spec's "Metrics" section exactly: proper-intersection test, vertex-ray alternation, endpoint/tangency/collinear exclusion, positive-area overlap, ceiling bounds.

- [ ] **Step 1: Write the failing metrics test**

```ts
import { describe, expect, it } from "vitest";
import { bounds, measure } from "../layout/measure";
import type { Box } from "../layout/model";

function box(id: number, x: number, y: number, w = 100, h = 100): Box {
  return { id, name: String(id), fields: [], w, h, x, y, depth: 0, role: 0 };
}

describe("measure", () => {
  it("counts one proper crossing", () => {
    const result = measure([], [
      [{ x: 0, y: 50 }, { x: 100, y: 50 }],
      [{ x: 50, y: 0 }, { x: 50, y: 100 }],
    ]);
    expect(result.crossings).toBe(1);
    expect(result.intersections).toEqual([{ x: 50, y: 50 }]);
  });

  it("does not count a shared endpoint", () => {
    const result = measure([], [
      [{ x: 0, y: 0 }, { x: 100, y: 0 }],
      [{ x: 0, y: 0 }, { x: 0, y: 100 }],
    ]);
    expect(result.crossings).toBe(0);
  });

  it("counts overlapping card pairs and ignores touching borders", () => {
    expect(measure([box(0, 100, 100), box(1, 150, 150)], []).overlaps).toBe(1);
    expect(measure([box(0, 100, 100), box(1, 300, 100)], []).overlaps).toBe(0);
  });

  it("includes paths in bounds and rounds up", () => {
    const result = bounds([box(0, 100, 100)], [[{ x: -10, y: 0 }, { x: 250, y: 220 }]]);
    expect(result).toEqual({ left: -10, top: 0, width: 260, height: 220 });
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/measure.test.ts`
Expected: FAIL — cannot resolve `../layout/measure`.

- [ ] **Step 3: Implement `bounds` and `measure`**

Use `1e-7` epsilon. Bounds start from box rectangles and include every path point; width/height use `Math.ceil`.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/measure.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/measure.ts packages/diagram/src/__tests__/measure.test.ts
git commit -m "feat(diagram): add crossing, overlap and bounds metrics"
```

---

### Task 6: Separation, layout orchestrator and comparison

**Files:**
- Create: `packages/diagram/src/layout/separate.ts`
- Create: `packages/diagram/src/layout/layout.ts`
- Test: `packages/diagram/src/__tests__/layout.test.ts`

**Interfaces:**
- Consumes: `hierarchical`, `forest`, `radial`, `force`, `route`, `measure`, `bounds`, `LayoutSchema`, `Box`, `LayoutLink`, `Point`, `Orientation`.
- Produces:
  - `const algorithms = ["hierarchical", "radial", "force-directed"] as const`
  - `type Algorithm = typeof algorithms[number]`
  - `export type { Orientation } from "./model"`
  - `interface LayoutOptions { algorithm?: Algorithm; spacing?: number; orientation?: Orientation; routing?: "full" | "fast" }`
  - `interface Diagram extends Metrics { boxes: Box[]; paths: Point[][]; links: LayoutLink[]; algorithm: Algorithm; spacing: number; orientation: Orientation }`
  - `function separate(nodes: Box[], pad: number): void`
  - `function layout(schema: LayoutSchema, options?: LayoutOptions): Diagram`
  - `function compareLayouts(schema: LayoutSchema, options?: Omit<LayoutOptions, "algorithm">): Diagram[]`

Port `separate` (iterative pairwise separation plus perimeter fallback) and the `layout` orchestration from the spec: components, loose tables, placement, `separate` with `max(24, gap * 0.58)`, shelf packing with `limit = sqrt(sum((w + gap) * (h + gap)) * 1.5)`, round positions, route, measure. `compareLayouts` maps the three algorithms in order.

- [ ] **Step 1: Write the failing layout test**

```ts
import { describe, expect, it } from "vitest";
import { algorithms, compareLayouts, layout } from "../layout/layout";
import type { LayoutSchema } from "../layout/model";

function schema(count: number, pairs: Array<[number, number]> = []): LayoutSchema {
  return {
    tables: Array.from({ length: count }, (_, i) => ({
      name: "table_" + i,
      fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
      w: 260,
      h: 100,
    })),
    links: pairs.map(([a, b]) => ({
      a: { id: a, fields: ["id"], many: true, relation: "0..*" },
      b: { id: b, fields: ["id"], many: false, relation: "1" },
    })),
  };
}

describe("layout", () => {
  it("is deterministic for all algorithms", () => {
    for (const algorithm of algorithms) {
      const first = layout(schema(4, [[0, 1], [1, 2], [2, 3]]), { algorithm, spacing: 80 });
      const second = layout(schema(4, [[0, 1], [1, 2], [2, 3]]), { algorithm, spacing: 80 });
      expect(first.boxes.map((b) => [b.x, b.y])).toEqual(second.boxes.map((b) => [b.x, b.y]));
    }
  });

  it("returns no overlapping cards for a sparse schema", () => {
    const result = layout(schema(6, [[0, 1], [1, 2], [3, 4]]), { algorithm: "hierarchical", spacing: 80 });
    expect(result.overlaps).toBe(0);
    expect(result.paths).toHaveLength(result.links.length);
  });

  it("shelf-packs disconnected components", () => {
    const result = layout(schema(4, [[0, 1], [2, 3]]), { algorithm: "hierarchical", spacing: 80 });
    const first = result.boxes.slice(0, 2);
    const second = result.boxes.slice(2);
    const rightOfFirst = Math.max(...first.map((b) => b.x + b.w / 2));
    const leftOfSecond = Math.min(...second.map((b) => b.x - b.w / 2));
    expect(leftOfSecond).toBeGreaterThan(rightOfFirst);
  });

  it("compares the three algorithms", () => {
    expect(compareLayouts(schema(3, [[0, 1]]), { spacing: 80 }).map((d) => d.algorithm)).toEqual([
      "hierarchical",
      "radial",
      "force-directed",
    ]);
  });

  it("lays out and routes 100 tables within the target", () => {
    const pairs = Array.from({ length: 99 }, (_, i) => [i, i + 1] as [number, number]);
    const started = performance.now();
    const result = layout(schema(100, pairs), { algorithm: "hierarchical", spacing: 80 });
    expect(result.boxes).toHaveLength(100);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/layout.test.ts`
Expected: FAIL — cannot resolve `../layout/layout`.

- [ ] **Step 3: Implement `separate` and the orchestration**

Implement `separate` and `layout` as described. Use `routing: "fast"` as `{ full: false }` and the default as full routing.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/layout.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/separate.ts packages/diagram/src/layout/layout.ts packages/diagram/src/__tests__/layout.test.ts
git commit -m "feat(diagram): add separation, layout orchestration and comparison"
```

---

### Task 7: Symbols and standalone SVG export

**Files:**
- Create: `packages/diagram/src/layout/symbols.ts`
- Create: `packages/diagram/src/layout/svg.ts`
- Test: `packages/diagram/src/__tests__/symbols.test.ts`

**Interfaces:**
- Consumes: `Cardinality`, `DEPTH_COLORS`, `HEAD`, `ROW`, `PAD`, `Box`, `Diagram`, `LayoutField`, `portOffsets`.
- Produces:
  - `type Notation = "crows-foot" | "numeric"`
  - `type SymbolsMode = "auto" | "always" | "hidden"`
  - `function crowFootSymbol(c: Cardinality, color?: string): string`
  - `function tableColor(b: Pick<Box, "header" | "depth">): string`
  - `interface RenderOptions { notation?: Notation; symbols?: SymbolsMode }`
  - `function renderSvg(diagram: Diagram, options?: RenderOptions): string`

`crowFootSymbol` emits a `<g>` with `stroke` defaulting to `currentColor`, a wire `M1 0 H27`, an outer fork or bar, and an inner circle or bar. `tableColor` prefers a valid header hex, else `DEPTH_COLORS[depth % 4]`. `renderSvg` emits a standalone document with 64 px total padding, escaped text, full cards (namespace, fields, PK/FK marks), routed polylines and symbols unless `symbols === "hidden"`.

- [ ] **Step 1: Write the failing symbols/SVG test**

```ts
import { describe, expect, it } from "vitest";
import { crowFootSymbol, tableColor } from "../layout/symbols";
import { renderSvg } from "../layout/svg";
import type { Diagram } from "../layout/layout";

describe("crowFootSymbol", () => {
  it("uses a fork and circle for 0..*", () => {
    const svg = crowFootSymbol("0..*");
    expect(svg).toContain("M1  -9 L14 0 L1 9");
    expect(svg).toContain("<circle");
  });

  it("uses two bars for 1", () => {
    expect(crowFootSymbol("1").match(/V8/g)).toHaveLength(2);
  });

  it("uses a fork and bar for 1..*", () => {
    const svg = crowFootSymbol("1..*");
    expect(svg).toContain("M1  -9 L14 0 L1 9");
    expect(svg).toContain("M20 -8 V8");
  });

  it("uses a bar and circle for 0..1", () => {
    const svg = crowFootSymbol("0..1");
    expect(svg).toContain("M6 -8 V8");
    expect(svg).toContain("<circle");
  });
});

describe("tableColor", () => {
  it("prefers a valid header and otherwise uses the depth palette", () => {
    expect(tableColor({ header: "#abc", depth: 0 })).toBe("#abc");
    expect(tableColor({ depth: 1 })).toBe("#16a085");
  });
});

describe("renderSvg", () => {
  const diagram: Diagram = {
    boxes: [
      {
        id: 0,
        name: "users <admin>",
        fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }],
        w: 260,
        h: 66,
        x: 130,
        y: 33,
        depth: 0,
        role: 0,
      },
    ],
    paths: [],
    links: [],
    algorithm: "hierarchical",
    spacing: 80,
    orientation: "horizontal",
    left: 0,
    top: 0,
    width: 260,
    height: 66,
    overlaps: 0,
    crossings: 0,
    intersections: [],
  };

  it("emits a padded document and escapes names", () => {
    const svg = renderSvg(diagram);
    expect(svg).toContain('viewBox="-32 -32 324 130"');
    expect(svg).toContain("users &lt;admin&gt;");
  });

  it("drops symbols when hidden", () => {
    expect(renderSvg(diagram, { symbols: "hidden" })).not.toContain("cardinality");
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/diagram && bunx vitest run src/__tests__/symbols.test.ts`
Expected: FAIL — cannot resolve `../layout/symbols`.

- [ ] **Step 3: Implement `symbols.ts` and `svg.ts`**

Implement the four glyphs, the depth palette, escaping, card rendering with contrast-safe title text, cards collapsed to header, and symbol placement at path tips using `portOffsets` scales. `symbols: "auto"` and `"always"` both render all symbols in a static SVG.

- [ ] **Step 4: Run the test to verify it passes**

Run: `cd packages/diagram && bunx vitest run src/__tests__/symbols.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/layout/symbols.ts packages/diagram/src/layout/svg.ts packages/diagram/src/__tests__/symbols.test.ts
git commit -m "feat(diagram): add cardinality symbols and SVG export"
```

---

### Task 8: Layout subpath, modes, placement cache and package wiring

**Files:**
- Create: `packages/diagram/src/layout/modes.ts`
- Create: `packages/diagram/src/layout/cache.ts`
- Create: `packages/diagram/src/layout/index.ts`
- Modify: `packages/diagram/package.json` (exports, dependencies)
- Modify: `packages/vscode-plugin/tsup.webview.config.ts` (remove `elkjs`)
- Test: `packages/diagram/src/__tests__/modes.test.ts`, `packages/diagram/src/__tests__/cache.test.ts`

**Interfaces:**
- Consumes: `DiagramLayout` from `../data`; `Algorithm`, `Orientation`; `LayoutSchema`.
- Produces:
  - `interface Placement { algorithm: Algorithm; orientation: Orientation }`
  - `function layoutModeToPlacement(mode: DiagramLayout): Placement | null`
  - `interface PlacementKey { schema: string; algorithm: Algorithm; orientation: Orientation; spacing: number }`
  - `function placementKey(schema: LayoutSchema, placement: Placement, spacing: number): PlacementKey`
  - `function samePlacement(a: PlacementKey | null, b: PlacementKey): boolean`
  - `src/layout/index.ts` re-exports every public engine symbol.
  - `package.json` export `"./layout"`.

- [ ] **Step 1: Write the failing mode/cache test**

```ts
import { describe, expect, it } from "vitest";
import { layoutModeToPlacement } from "../layout/modes";
import { placementKey, samePlacement } from "../layout/cache";
import type { LayoutSchema } from "../layout/model";

const schema: LayoutSchema = {
  tables: [
    { name: "a", fields: [{ name: "id", type: "int", pk: true, fk: false, required: true, unique: false }], w: 260, h: 66 },
    { name: "b", fields: [], w: 260, h: 36 },
  ],
  links: [{ a: { id: 0, fields: ["id"], many: true, relation: "0..*" }, b: { id: 1, fields: ["id"], many: false, relation: "1" } }],
};

describe("layoutModeToPlacement", () => {
  it("maps Yeti modes to the engine", () => {
    expect(layoutModeToPlacement("snowflake")).toEqual({ algorithm: "radial", orientation: "horizontal" });
    expect(layoutModeToPlacement("vertical")).toEqual({ algorithm: "hierarchical", orientation: "vertical" });
    expect(layoutModeToPlacement("horizontal")).toEqual({ algorithm: "hierarchical", orientation: "horizontal" });
    expect(layoutModeToPlacement("force-directed")).toEqual({ algorithm: "force-directed", orientation: "horizontal" });
    expect(layoutModeToPlacement("manual")).toBeNull();
  });
});

describe("placement cache", () => {
  it("ignores card sizes and collapsed state", () => {
    const key = placementKey(schema, { algorithm: "radial", orientation: "horizontal" }, 80);
    const collapsed = { ...schema, tables: schema.tables.map((t) => ({ ...t, h: 36 })) };
    expect(samePlacement(key, placementKey(collapsed, { algorithm: "radial", orientation: "horizontal" }, 80))).toBe(true);
  });

  it("changes when the schema, spacing or algorithm changes", () => {
    const key = placementKey(schema, { algorithm: "radial", orientation: "horizontal" }, 80);
    expect(samePlacement(key, placementKey(schema, { algorithm: "radial", orientation: "horizontal" }, 96))).toBe(false);
    expect(samePlacement(key, placementKey(schema, { algorithm: "force-directed", orientation: "horizontal" }, 80))).toBe(false);
    const extra = { ...schema, tables: [...schema.tables, { name: "c", fields: [], w: 260, h: 36 }] };
    expect(samePlacement(key, placementKey(extra, { algorithm: "radial", orientation: "horizontal" }, 80))).toBe(false);
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd packages/diagram && bunx vitest run src/__tests__/modes.test.ts src/__tests__/cache.test.ts`
Expected: FAIL — cannot resolve `../layout/modes`.

- [ ] **Step 3: Implement `modes.ts` and `cache.ts`**

- `modes.ts`: the mapping table from the spec.
- `cache.ts`: `schema` string from table names plus link endpoints/fields; excludes `w`, `h`, `collapsed`; `samePlacement` compares the four fields.

- [ ] **Step 4: Create `index.ts` and wire the package**

- `index.ts`: re-export from `model`, `adapter`, `layout`, `route`, `measure`, `symbols`, `svg`, `modes`, `cache`.
- `package.json`: add the `./layout` export; remove `elkjs` from `dependencies`.
- `tsup.webview.config.ts`: drop `"elkjs"` from `noExternal`.

- [ ] **Step 5: Run the tests, typecheck and build**

Run: `cd packages/diagram && bunx vitest run src/__tests__/modes.test.ts src/__tests__/cache.test.ts && bun run check-types && bun run build`
Expected: PASS, no type errors, `dist/` written.
Then run `bun install` from the repo root to update the lockfile and `rg -n "elkjs" packages/diagram packages/vscode-plugin` to confirm no references remain.

- [ ] **Step 6: Commit**

```bash
git add packages/diagram/src/layout packages/diagram/package.json packages/vscode-plugin/tsup.webview.config.ts bun.lock
git commit -m "feat(diagram): export layout engine and remove elkjs"
```

---

### Task 9: Webview placement pipeline

**Files:**
- Modify: `packages/diagram/src/view.ts`
- Modify: `packages/diagram/src/styles.ts` only if a CSS hook is needed
- Test: none (pure helpers tested in Task 8); verify with typecheck, build and the checklist below.

**Interfaces:**
- Consumes: `toLayoutSchema`, `measureCard`, `layout`, `route`, `placementKey`, `samePlacement`, `layoutModeToPlacement`, `Diagram`, `PlacementKey`.
- Produces in `view.ts`:
  - `DiagramDataMessage` gains `spacing?: number`, `notation?: "crows-foot" | "numeric"`, `symbols?: "auto" | "always" | "hidden"`.
  - State gains `spacing`, `notation`, `symbols`, `diagram: Diagram | null`, `placementKey: PlacementKey | null`.
  - `computePlacement(): Positions`; `routePositions(): Diagram`.

- [ ] **Step 1: Replace the elk pipeline**

Remove `elkOptions` and `elkLayoutNodes` and the `elkjs` dynamic import. In `render()`:
1. Build `schema = toLayoutSchema(data, { collapsed: state.collapsed, scale: state.uiScale })`.
2. Compute `placement = layoutModeToPlacement(state.layout)`.
3. If `placement` is not null and (`needsLayout` or (`state.placementKey` is set and `!samePlacement(state.placementKey, nextKey)`)), call `layout(schema, { ...placement, spacing: state.spacing * state.uiScale, routing: "full" })`, convert each box to top-left, set `state.positions`, store `state.diagram`, and remember `nextKey`. If positions already exist and `state.placementKey` is null, adopt `nextKey` without re-placing, so saved drags survive the first render.
4. If `placement` is null, use `manualLayout()` and build boxes from `state.positions`, then `route(boxes, schema.links, { full: true })` and `measure`.
5. Never throw into the UI: catch, `console.error`, `flash("Layout failed; keeping positions")`, and fall back to `manualLayout()`.

- [ ] **Step 2: Route after drag and card-size changes**

- On drag end and on collapse/expand, rebuild boxes from `state.positions` and call `route(boxes, schema.links, { full: false })` during the drag, `{ full: true }` on release.
- Do not recompute placement for collapse or font-scale changes; only re-route and re-measure.
- Keep `persistPositions()` and `basePositions()` semantics unchanged.

- [ ] **Step 3: Typecheck, build and smoke-test**

Run: `cd packages/diagram && bun run check-types && bun run build`
Expected: PASS.

Manual checklist in VS Code:
1. Open `packages/vscode-plugin/test/fixtures/schema.yeti` and run `Yeti: Open Diagram`.
2. Each of Snowflake, Vertical, Horizontal, Force-directed renders without overlaps or console errors.
3. Manual mode keeps cards where they are; dragging saves and survives closing/reopening the panel.
4. Collapsing a card does not rearrange the diagram and does not create overlaps.
5. Changing editor font size re-routes but does not re-place.

- [ ] **Step 4: Commit**

```bash
git add packages/diagram/src/view.ts
git commit -m "feat(diagram): place diagrams with the schema orbit engine"
```

---

### Task 10: Routed edges, cardinality glyphs and symbol modes

**Files:**
- Modify: `packages/diagram/src/view.ts`
- Modify: `packages/diagram/src/styles.ts`
- Test: none; typecheck + build + checklist.

**Interfaces:**
- Consumes: `route`, `portOffsets`, `crowFootSymbol`, `Diagram`, `Notation`, `SymbolsMode`.
- Produces: `renderEdges()` uses `state.diagram.paths` when the geometry matches, else re-routes; each edge group contains `.wire`, `.cardinalities`, `.hit`, `.label`.

- [ ] **Step 1: Replace `edgeGeometry`**

- Build each path `d` from the routed polyline (`M x y L ...`).
- Position one cardinality group per end at the path tip, transformed by `translate(tip) scale(side * scale)`.
- Crow's foot: `crowFootSymbol(relation)`; numeric: a `<text>` with `1` or `*`.
- Add a transparent `.hit` polyline with `stroke-width` 13 and `pointer-events: stroke`.
- Remove the old `arrow` polygon and the always-on cardinality text.
- Set `data-symbols` on the world: `auto`, `always`, `hidden`.

- [ ] **Step 2: Add CSS**

- `.cardinalities { color: var(--edge); }`; `.cardinalities path, .cardinalities circle { fill: none; stroke: currentColor; }`.
- `.edge .hit { fill: none; stroke: transparent; stroke-width: 13; pointer-events: stroke; }`.
- `[data-symbols="hidden"] .cardinalities { display: none; }`.
- `[data-symbols="auto"] .edge:not(.is-active) .cardinalities { display: none; }`.
- Hovering an edge or a direct link of the selected table adds `.is-active` (reuse existing classes).

- [ ] **Step 3: Typecheck, build and smoke-test**

Run: `cd packages/diagram && bun run check-types && bun run build`
Expected: PASS.

Manual checklist:
1. Crow's Foot shows fork/bar/circle glyphs at both ends; numeric shows `1`/`*`.
2. On demand shows glyphs only for the hovered/directly linked edge; Always shows all; Hidden shows none.
3. Hovering a line highlights the linked field rows in both cards.
4. Glyphs sit on the line, not inside the card, and do not overlap on shared fields.

- [ ] **Step 4: Commit**

```bash
git add packages/diagram/src/view.ts packages/diagram/src/styles.ts
git commit -m "feat(diagram): render routed edges and relationship symbols"
```

---

### Task 11: Metrics footer, crossing markers and compare layouts

**Files:**
- Modify: `packages/diagram/src/markup.ts`
- Modify: `packages/diagram/src/view.ts`
- Modify: `packages/diagram/src/styles.ts`
- Test: none; typecheck + build + checklist.

**Interfaces:**
- Consumes: `compareLayouts`, `Diagram`, `measure`.
- Produces: `#yeti-metrics`, `#yeti-crossings`, `#yeti-compare` dialog, `renderMetrics(diagram)`, `renderCompare(diagrams)`.

- [ ] **Step 1: Add markup**

In the footer, add `<span id="yeti-metrics">—</span>` and a button `#yeti-crossing-toggle` with an eye icon, hidden when crossings are zero. Add a `<dialog id="yeti-compareDialog">` with a title, a metrics grid and a close button.

- [ ] **Step 2: Wire metrics and markers**

- After each route/measure, set metrics text to `N crossings · M overlaps · W × H`.
- `#yeti-crossing-toggle` toggles a `<g id="yeti-crossing-marks">` with one circle per `diagram.intersections`.
- Recompute after drag, spacing, mode and schema changes.

- [ ] **Step 3: Wire compare**

- "Compare layouts" runs `compareLayouts(schema, { spacing: state.spacing * state.uiScale })`.
- Render one row per algorithm with a mini SVG (boxes as rects, paths as polylines), crossings, overlaps, dimensions and area.
- Mark the lowest value in each row when values differ.
- "Use layout" posts `setLayout` with the matching Yeti mode and closes the dialog.
- Disable the button and show a notice above 250 tables.

- [ ] **Step 4: Typecheck, build and smoke-test**

Run: `cd packages/diagram && bun run check-types && bun run build`
Expected: PASS.

Manual checklist:
1. Metrics update after mode/spacing changes and after a drag.
2. The eye toggle draws markers exactly at crossings; zero crossings hides the toggle.
3. Compare shows three layouts with miniatures; apply changes the layout and closes.
4. The compare dialog has a title, focus moves into it, and Escape closes it.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/markup.ts packages/diagram/src/view.ts packages/diagram/src/styles.ts
git commit -m "feat(diagram): add metrics, crossing markers and layout comparison"
```

---

### Task 12: Layout picker, spacing and notation controls

**Files:**
- Modify: `packages/diagram/src/markup.ts`
- Modify: `packages/diagram/src/view.ts`
- Modify: `packages/diagram/src/styles.ts`
- Test: none; typecheck + build + checklist.

**Interfaces:**
- Consumes: `DiagramLayout`, `Notation`, `SymbolsMode`, `state.spacing`.
- Produces: layout menu options for `snowflake`, `vertical`, `horizontal`, `force-directed`, `manual`; `#yeti-spacing` range input; notation menu with `crows-foot`/`numeric` and `auto`/`always`/`hidden`; messages `setSpacing`, `setNotation`, `setSymbols`.

- [ ] **Step 1: Extend the layout menu**

Add the Force-directed option and a spacing row:
```html
<label class="spacing" for="yeti-spacing"><span>Spacing</span><output id="yeti-spacingValue">80 px</output></label>
<input id="yeti-spacing" type="range" min="24" max="200" step="4" value="80" />
```
Use the same menu structure as the existing layout options.

- [ ] **Step 2: Add the notation menu**

Add a footer button with a popover containing:
- notation radio buttons `Crow’s Foot` and `Numeric`;
- symbol mode radio buttons `On demand`, `Always`, `Hidden`;
- a four-row legend: `1` (Exactly one), `0..1` (Zero or one), `1..*` (One or many), `0..*` (Zero or many), each with its glyph and `data-relation`;
- one line of help text that changes with the mode.

Use `aria-pressed`/`aria-checked` on each choice and close on Escape or outside click.

- [ ] **Step 3: Wire controls**

- Layout option click posts `{ type: "setLayout", layout, positions: basePositions() }` as today.
- Spacing `input` updates the label and debounces a full placement; `change` posts `{ type: "setSpacing", spacing }`.
- Disable the spacing input when `state.layout === "manual"`.
- Notation/symbol choice updates `state.notation`/`state.symbols`, re-renders edges, and posts `setNotation`/`setSymbols`.
- Reset clears positions/collapsed and re-renders as today.

- [ ] **Step 4: Typecheck, build and smoke-test**

Run: `cd packages/diagram && bun run check-types && bun run build`
Expected: PASS.

Manual checklist:
1. All five layout options are present and checked state follows the active one.
2. Spacing changes re-place the diagram and update the label; it is disabled in Manual.
3. Notation switches between glyphs and `1`/`*`.
4. Symbol modes show glyphs on demand, always, or never; the legend matches.
5. Every choice exposes a pressed/checked state and is reachable by keyboard.
6. Reset returns to the configured default layout and spacing.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/markup.ts packages/diagram/src/view.ts packages/diagram/src/styles.ts
git commit -m "feat(diagram): add layout, spacing and notation controls"
```

---

### Task 13: Selection, tracing and inspector

**Files:**
- Modify: `packages/diagram/src/markup.ts`
- Modify: `packages/diagram/src/view.ts`
- Modify: `packages/diagram/src/styles.ts`
- Test: none; typecheck + build + checklist.

**Interfaces:**
- Consumes: `DiagramData`, `DiagramEdge`, `DiagramNode`, `state.diagram`.
- Produces: `selectedEdge`, `hoveredEdge`; `#yeti-inspector` aside; `renderInspector()`.

- [ ] **Step 1: Add selection state and tracing**

- Add `selectedEdge: string | null` and `hoveredEdge: string | null`.
- `pointerenter`/`pointerleave` on `.edge .hit` set the preview edge; click pins it.
- `activate` (node or edge) sets the selection; Escape clears it.
- `applyActiveClasses` dims unrelated nodes/edges and adds `.is-traced` to field rows whose names are in the active edge's `fromField`/`toField`.
- Selecting a table activates all edges touching it.

- [ ] **Step 2: Add the inspector**

Add `<aside id="yeti-inspector" hidden>` next to the canvas. When a node is selected, list its relationships (other table, fields, cardinality) and columns (name, type, key icon). When an edge is selected, show both endpoints, cardinality labels, relation name and linked columns. Clicking a relationship selects that edge; clicking an endpoint selects that node. Add a close button. Hide the inspector when nothing is selected.

- [ ] **Step 3: CSS**

Make `.app` a flex row containing the canvas and a 260 px inspector when visible; collapse the inspector below 700 px into an overlay. Reuse `.node`, `.fields` and `.layout-option` tokens.

- [ ] **Step 4: Typecheck, build and smoke-test**

Run: `cd packages/diagram && bun run check-types && bun run build`
Expected: PASS.

Manual checklist:
1. Hovering a line previews it; clicking pins it; Escape clears.
2. Selecting a table highlights all its links and traces the linked rows.
3. The inspector lists relationships and columns; clicking navigates.
4. The inspector hides on clear and does not break pan/zoom.
5. Focused edges are reachable with Tab, activate with Enter/Space, and expose an aria label with both endpoints.

- [ ] **Step 5: Commit**

```bash
git add packages/diagram/src/markup.ts packages/diagram/src/view.ts packages/diagram/src/styles.ts
git commit -m "feat(diagram): add selection tracing and inspector"
```

---

### Task 14: Find, keyboard shortcuts and export button

**Files:**
- Modify: `packages/diagram/src/view.ts`
- Modify: `packages/diagram/src/markup.ts`
- Test: none; typecheck + build + checklist.

**Interfaces:**
- Consumes: existing filter input, `fit`, `zoomBy`, `postMessage`.
- Produces: Ctrl/Cmd+K focus, Enter fit-first-match, `f`/`+`/`-`/`0` keys, Export button posting `{ type: "exportSvg" }`.

- [ ] **Step 1: Keyboard**

- Ctrl/Cmd+K focuses the filter and selects its text.
- Enter in the filter fits the first visible match (compute bounds from matching nodes).
- `f` fits, `+`/`=` zooms in, `-` zooms out, `0` resets to 100% around the canvas centre.
- Keep `/` and Escape behavior.

- [ ] **Step 2: Export button**

Add an Export button next to Fit in the footer; it posts `{ type: "exportSvg" }`. Show the existing `flash("Exported SVG")` when the host replies with `{ type: "status", message: "Exported SVG" }`.

- [ ] **Step 3: Typecheck, build and smoke-test**

Run: `cd packages/diagram && bun run check-types && bun run build`
Expected: PASS.

Manual checklist:
1. Ctrl/Cmd+K focuses the filter; Enter fits the first match.
2. `f`, `+`, `-`, `0` work when focus is not in an input.
3. Export posts the message and shows the status.

- [ ] **Step 4: Commit**

```bash
git add packages/diagram/src/view.ts packages/diagram/src/markup.ts
git commit -m "feat(diagram): add find, keyboard shortcuts and export action"
```

---

### Task 15: Extension settings, state migration and messages

**Files:**
- Modify: `packages/vscode-plugin/package.json`
- Modify: `packages/vscode-plugin/src/diagram/panel.ts`
- Modify: `packages/vscode-plugin/src/diagram/webview.ts`
- Create: `packages/vscode-plugin/src/diagram/state.ts`
- Test: `packages/vscode-plugin/src/__tests__/state.test.ts`

**Interfaces:**
- Consumes: `DiagramLayout`, `Notation`, `SymbolsMode`.
- Produces:
  - `const STATE_VERSION = 1`
  - `function needsPositionMigration(stored: number | undefined): boolean`
  - `function resolveStoredColor(value: string | undefined): string | undefined`
  - Settings `yeti.diagram.spacing`, `yeti.diagram.notation`, `yeti.diagram.symbols`; `yeti.diagram.layout` gains `force-directed`.
  - Panel getters `spacing()`, `notation()`, `symbols()`; messages `setSpacing`, `setNotation`, `setSymbols`.

- [ ] **Step 1: Write the failing state test**

```ts
import { describe, expect, it } from "vitest";
import { needsPositionMigration, resolveStoredColor, STATE_VERSION } from "../diagram/state";

describe("state migration", () => {
  it("migrates missing and older versions once", () => {
    expect(needsPositionMigration(undefined)).toBe(true);
    expect(needsPositionMigration(STATE_VERSION - 1)).toBe(true);
    expect(needsPositionMigration(STATE_VERSION)).toBe(false);
  });
});

describe("resolveStoredColor", () => {
  it("uses the fallback for a VS Code chart variable", () => {
    expect(resolveStoredColor("var(--vscode-charts-blue, #6b7cff)")).toBe("#6b7cff");
  });

  it("passes hex through and ignores invalid values", () => {
    expect(resolveStoredColor("#abc")).toBe("#abc");
    expect(resolveStoredColor("red")).toBeUndefined();
    expect(resolveStoredColor(undefined)).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run: `cd packages/vscode-plugin && bunx vitest run src/__tests__/state.test.ts`
Expected: FAIL — cannot resolve `../diagram/state`.

- [ ] **Step 3: Add the settings and command contributions**

In `package.json`: add the three settings, `force-directed` to the layout enum, labels and descriptions; add `yeti.exportDiagram` to `contributes.commands`, `editor/title` and `commandPalette` (Task 16 wires it).

- [ ] **Step 4: Implement `state.ts`**

Implement `STATE_VERSION = 1`, `needsPositionMigration` and `resolveStoredColor` (regex `^var\(--vscode-charts-[a-z]+, (#[0-9a-f]{3}|#[0-9a-f]{6})\)$` with case-insensitive matching, else accept a hex value).

- [ ] **Step 5: Wire the panel and webview**

- `panel.ts`: pass `spacing`, `notation`, `symbols`; read settings with defaults; update the `layout()` getter and `isLayout` for `force-directed`; on open, if `needsPositionMigration(storedVersion)` clear that schema's positions and write the version; handle `setSpacing` by clearing that schema's positions and updating the setting, `setNotation`/`setSymbols` by updating the setting, then re-post `data`. In `handleConfigurationChange`, treat `yeti.diagram.spacing` like a layout change and clear saved positions.
- `webview.ts`: forward `spacing`, `notation`, `symbols` from `data` messages (no new case needed if they ride on `data`).

- [ ] **Step 6: Run the test and typecheck**

Run: `cd packages/vscode-plugin && bunx vitest run src/__tests__/state.test.ts && bun run check-types`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add packages/vscode-plugin/package.json packages/vscode-plugin/src/diagram/panel.ts packages/vscode-plugin/src/diagram/webview.ts packages/vscode-plugin/src/diagram/state.ts packages/vscode-plugin/src/__tests__/state.test.ts
git commit -m "feat(vscode): add diagram settings and state migration"
```

---

### Task 16: SVG export command in the extension host

**Files:**
- Create: `packages/vscode-plugin/src/diagram/data-source.ts`
- Create: `packages/vscode-plugin/src/export-diagram.ts`
- Modify: `packages/vscode-plugin/src/diagram/panel.ts` (use `data-source.ts`)
- Modify: `packages/vscode-plugin/src/extension.ts`
- Modify: `packages/vscode-plugin/package.json` (command/menu already added in Task 15)
- Test: none beyond typecheck/build and the manual checklist; adapter/layout/svg are covered by Tasks 1–7.

**Interfaces:**
- Consumes: `buildDiagramData`, `expandPartials`, `YetiParser`, `loadProject`, `toLayoutSchema`, `measureCard`, `layout`, `renderSvg`, `layoutModeToPlacement`, `resolveStoredColor`.
- Produces:
  - `function loadDiagramData(document: vscode.TextDocument): DiagramData`
  - `function exportDiagram(context: vscode.ExtensionContext, document: vscode.TextDocument): Promise<void>`
  - Command `yeti.exportDiagram`.

- [ ] **Step 1: Extract the data loader**

Move the parse/expand/`buildDiagramData` block from `panel.ts` into `data-source.ts` so the panel and export share it. Keep the exact same inputs (`fileName`, `filePath`, `errorCount`).

- [ ] **Step 2: Resolve the document and read state**

- Determine the document: the panel's schema if open, else `vscode.window.activeTextEditor?.document` when it is `yeti`; otherwise show `Yeti: Open a Yeti schema or diagram first.`
- `data = loadDiagramData(document)`.
- Read settings (`layout`, `spacing`, `notation`, `symbols`) and workspace state (`positions`, `collapsed`, `colors`). Reuse the panel's per-schema key builders by moving them to pure string helpers in `state.ts` (e.g. `positionsKey(uri.toString())`), so export and panel cannot drift.

- [ ] **Step 3: Build and render the export**

- `schema = toLayoutSchema(data, { collapsed, scale: 1 })`.
- If positions are missing for any table and the mode is auto, run `layout(schema, { ...placement, spacing, routing: "full" })`; otherwise place boxes from the saved positions and `route` + `measure`.
- Resolve colors with `resolveStoredColor`; apply to `schema.tables[i].header`.
- `svg = renderSvg(diagram, { notation, symbols })`.
- `showSaveDialog` with default `<schemaBase>-<layout>.svg`; write with `workspace.fs.writeFile`; show `Exported SVG`.

- [ ] **Step 4: Wire the command**

Register `yeti.exportDiagram` in `extension.ts`, using the active editor and the existing `DiagramPanel` instance to find the tracked schema. Add a `panel.export()` method that returns the tracked document or undefined.

- [ ] **Step 5: Typecheck, build and smoke-test**

Run: `cd packages/vscode-plugin && bun run check-types && bun run build`
Expected: PASS.

Manual checklist:
1. With a diagram open, `Yeti: Export Diagram as SVG` writes a file that opens in a browser and shows all tables and symbols.
2. With only a `.yeti` editor open, the command still exports the active schema.
3. With no Yeti file open, it shows the error message.
4. Hidden symbol mode produces a clean SVG; numeric mode uses `1`/`*`.

- [ ] **Step 6: Commit**

```bash
git add packages/vscode-plugin/src/diagram/data-source.ts packages/vscode-plugin/src/export-diagram.ts packages/vscode-plugin/src/diagram/panel.ts packages/vscode-plugin/src/extension.ts
git commit -m "feat(vscode): export diagrams as SVG"
```

---

### Task 17: Documentation and full verification

**Files:**
- Modify: `packages/diagram/README.md`
- Modify: `packages/vscode-plugin/CHANGELOG.md`
- Modify: `packages/vscode-plugin/README.md` if it documents the diagram options
- Test: full build and test suite.

- [ ] **Step 1: Update docs**

- `packages/diagram/README.md`: document the `@yeti-org/diagram/layout` entry point, the three algorithms, the adapter, notation modes, metrics and `renderSvg`.
- `CHANGELOG.md`: one entry for the engine, layout modes, symbols, metrics, compare, inspector, export.
- `vscode-plugin/README.md`: list the new settings and the export command.

- [ ] **Step 2: Run the full verification**

Run from the repo root:

```bash
bun run build
bun run test
```

Expected: both succeed. Then run the package checks:

```bash
cd packages/diagram && bun run check-types
cd ../vscode-plugin && bun run check-types
```

Expected: no type errors.

- [ ] **Step 3: Smoke-test the packaged extension**

Run: `cd packages/vscode-plugin && bun run package:vsix`
Install the generated VSIX in a clean VS Code profile and run through the Task 9–16 manual checklists once.

- [ ] **Step 4: Commit**

```bash
git add packages/diagram/README.md packages/vscode-plugin/CHANGELOG.md packages/vscode-plugin/README.md
git commit -m "docs: document the schema orbit diagram engine"
```

---

## Plan Self-Review

- **Spec coverage:** every spec section maps to a task — adapter/cardinality (1), hierarchy (2), radial/force (3), routing (4), metrics (5), separation/orchestration/compare (6), symbols/SVG (7), package/export subpath (8), webview placement (9), edges/symbols (10), metrics/compare UI (11), picker/spacing (12), selection/inspector (13), find/export UI (14), settings/state (15), export command (16), docs/verification (17).
- **Review Focus:** missing links and 1:1 glyphs are tested in Task 1; collapse/scale placement key is tested in Task 8; drag persistence is covered by the Task 9 manual checklist; 100 tables and shared ports are tested in Tasks 6 and 4.
- **Type consistency:** `LayoutSchema`, `Box`, `LayoutLink`, `Diagram`, `Metrics`, `PlacementKey`, `Notation` and `SymbolsMode` are defined once and reused; `force-directed` is added to `DiagramLayout` in Task 1 before Task 8 consumes it.
- **Proportion:** the plan carries signatures, constants and test assertions; algorithm bodies stay in the spec and the implementer's judgment.
