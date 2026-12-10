# Playground Resizable Split Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the playground's editor/output split draggable, keyboard-accessible and persistent, without changing any playground behaviour.

**Architecture:** Add the shadcn `resizable` wrapper over `react-resizable-panels@4`. A `useMediaQuery` hook picks horizontal orientation at ≥1024px and vertical below. `Playground` replaces its fixed grid with `ResizablePanelGroup`, keeping the existing `EditorPane` and `OutputPane` untouched.

**Tech Stack:** Next.js 16 (static export, client component), React 19, Tailwind v4, `react-resizable-panels@4`, Vitest (existing compile tests only).

**Spec:** `docs/superpowers/specs/2026-12-10-playground-resizable-design.md`

## Global Constraints

- `react-resizable-panels@4` API: `Group`, `Panel`, `Separator`; props `orientation`, `defaultSize="50%"`, `minSize="20%"`; persistence with `useDefaultLayout` (v4 has no `autoSaveId`).
- Panels keep their existing `rounded-lg border` cards.
- No change to compile, diagnostics, examples, share links, copy or download.
- Static export: no layout dependency at module scope; no `window` during render.
- The repo has no component-test harness; verification is typecheck, lint, build and a headless screenshot at 1440 and 390.

## Review Focus

- Orientation swap at the 1024px breakpoint must not produce a hydration warning.
- A stored split from one orientation must not apply to the other.
- Keyboard users must reach and resize the separator.
- A pane must not collapse below 20% and trap the toolbar.

---

### Task 1: Add the resizable primitive and media hook

**Files:**
- Create: `apps/web/src/components/ui/resizable.tsx`
- Create: `apps/web/src/hooks/use-media-query.ts`
- Modify: `apps/web/package.json` (dependency)

**Interfaces:**
- Produces: `ResizablePanelGroup`, `ResizablePanel`, `ResizableHandle` from `@/components/ui/resizable`.
- Produces: `useMediaQuery(query: string): boolean` from `@/hooks/use-media-query`.

- [x] **Step 1: Install the dependency**

Run: `cd apps/web && bun add react-resizable-panels`

- [x] **Step 2: Add the media hook**

Implement `useMediaQuery` with `useSyncExternalStore`, subscribing to `matchMedia(query)` and returning `false` from the server snapshot.

- [x] **Step 3: Add the wrapper**

Implement the three components over `Group`, `Panel` and `Separator`. The handle is a 2px hairline with an 8px hit area and a grip when `withHandle` is set; it rotates the grip for vertical orientation.

- [x] **Step 4: Verify types and lint**

Run: `cd apps/web && npx tsc --noEmit && bun run lint`
Expected: no errors (warnings allowed).

- [x] **Step 5: Commit**

```bash
git add apps/web/package.json bun.lock apps/web/src/components/ui/resizable.tsx apps/web/src/hooks/use-media-query.ts
git commit -m "feat(web): add resizable panels and a media query hook"
```

### Task 2: Replace the playground grid

**Files:**
- Modify: `apps/web/src/components/playground/playground.tsx:790-823`

**Interfaces:**
- Consumes: Task 1's `ResizablePanelGroup`, `ResizablePanel`, `ResizableHandle`, `useMediaQuery`.

- [x] **Step 1: Add the hook and orientation**

`const isWide = useMediaQuery("(min-width: 1024px)")`; `const orientation = isWide ? "horizontal" : "vertical"`. Render the old CSS grid until `useIsHydrated()` is true, so first paint is correct.

- [x] **Step 2: Swap the grid for the group**

Replace the grid wrapper with `ResizablePanelGroup key={orientation} orientation={orientation}` + `useDefaultLayout({ id: \`yeti-playground-${orientation}\`, onlySaveAfterUserInteractions: true, storage: layoutStorage })`. Each panel is `defaultSize="50%" minSize="20%"`; the handle uses `withHandle` and an `aria-label`. The output header uses container queries to hide the Copy label below 380px, switch the dialect select below 400px, and wrap as a last resort.

- [x] **Step 3: Verify types, lint and build**

Run: `cd apps/web && npx tsc --noEmit && bun run lint && bun run build`
Expected: all pass.

- [x] **Step 4: Verify both layouts**

Shoot 1440 and 390 with the taste-skill `shoot.mjs`, confirm two panes and a visible grip, and check the console has no hydration warning. Also verify the toolbar controls stay inside the output card at the 20% floor.

- [x] **Step 5: Commit**

```bash
git add apps/web/src/components/playground/playground.tsx
git commit -m "feat(web): make the playground split resizable"
```
