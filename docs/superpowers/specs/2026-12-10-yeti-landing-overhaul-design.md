# Yeti landing page UI overhaul — design

Date: 2026-12-10
Status: approved — approach A chosen by the user.

## Intent

The landing page reads as a developer-tool page, but four sections undercut it:

- **Features** puts four pale blue-grey slabs on a near-black page and fills them with tiny fake terminals and dead space.
- **Why** repeats the terminal for a third time and leaves the lower half of the section empty.
- **License** repeats the terminal for a fourth time on another pale slab.
- **FAQ** is a plain list of six always-open answers, a full screen of unbroken text.

The goal is to make those sections carry the same visual weight and craft as the hero and the schema→SQL comparison, using 21st references as structure only.

## Goals

- Different composition in each section, not four copies of one card.
- Every visual is real product content: code, schema, terminal output, a comparison — no generic dashboards.
- Keep the existing copy, links, Shiki rendering, custom Yeti grammar and inline foreign key.
- Keep the page on its existing tokens, fonts and kit CSS.
- Stay passable by the finish gate at 1440 and 390.

## Non-goals

- No copy rewrite beyond the trims needed to fit a card.
- No playground changes this round.
- No new runtime dependencies.
- No change to the hero's wording or the schema→SQL comparison section.

## Approaches considered

- **A — Targeted overhaul (chosen).** Rebuild features, why, license and FAQ; keep the hero, comparison and footer.
- **B — Full rebuild.** New hero, nav, features, license, FAQ and footer. More change, more risk to the current identity, and no clear gain over A because the hero already works.
- **C — Playground first.** Improve `/playground` and leave the landing. Deferred; the landing has the visible defects.

## Design

### Features → dark bento grid

Three columns, two rows:

| Cell | Span | Content |
|---|---|---|
| Generate | 2 columns × row 1 | Hub diagram: `schema.yeti` → PostgreSQL / MySQL / SQLite / SQL Server |
| Output | 1 column × rows 1–2 | A dark terminal: `yeti generate` → `schema.sql`, then `psql -f` |
| Pull | 1 column × row 2 | A dark terminal: `yeti pull` → tables, keys, indexes |
| Diff | 1 column × row 2 | A diff: rename, added line, blocked destructive change |

Adapted from 21st **Bento Grid** by Kokonut UI (id 622): equal radii, hairline borders, a faint dot grid on hover, a 2px lift, a small status chip per card. Structure only; the palette, type and content are Yeti's.

### Why → comparison band + stats

- Heading and copy on the left, no terminal.
- A two-column trade card: **Inside an ORM** (schema in classes, migrations generated, runtime in the app) against **With Yeti** (schema is a file, SQL is the output, no runtime).
- The 4 / 1 / 0 stats stay, as a full-width row under the card.

### License → dark checklist card

- One card, two panes: the eight rows on the left, a dark install terminal on the right.
- The pale ground and the `--p-h` fake panel are removed.

### FAQ → numbered accordion

Adapted from 21st **Ghost Accordion** (id 29230): borderless items, `01`–`06` numbers, a plus that becomes a cross, first item open.

Implemented with the project's existing Radix accordion, not a new dependency.

## Constraints

- Next.js static export; the landing is a server component with two client components.
- The landing kit (`src/app/kit/*` + `landing.css`) owns layout, type and colour; additions go in `landing.css`.
- Shiki highlighting stays server-rendered.
- The gate's waivers are at capacity; any new finding must be fixed, not waived.

## Left to the builder

- Exact bento spans at 1024 and 768, and the stacking order at 390.
- Whether the accordion animates height with CSS or Radix.
- The dark terminal chrome details (dots, label, status colour).
