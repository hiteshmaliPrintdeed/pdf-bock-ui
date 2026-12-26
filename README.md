# pdfblock-ui-clone

A **standalone, static UI shell** that pixel-clones the UI of
**https://pdfblock.graphxcpi.com/** ("PressProof / PDF Block"), built to be iterated on in
isolation and later **hand-moved into the graphx-frontend monorepo**.

> Scope on purpose: this is a **presentation-only** shell. No PDF rendering, no draggable
> overlays, no API/auth, no real state logic — everything is faked from `src/mock.ts`.
> Section/inspector tab switching uses trivial `useState` only.

## Run

```bash
pnpm install
pnpm dev        # → http://localhost:5280/
```

Best viewed at ~1280–1440px desktop width (the target's primary layout).

## What it reproduces

A 3-column PDF personalization / proofing tool:

- **Chrome** — top app bar (PressProof · PDF Block · workspace), file tab bar (Acura_10.pdf ·
  File · undo/redo · Saved · "13 not ready" · Proof · Generate), far-left tool rail
  (Pick/Text/Picture/Combine/Guide/Hand).
- **5 sections** (left-panel tabs) — **Fields**, **PDF prep**, **File info**, **Records**,
  **Proof**. Each drives both the left panel and the right rail.
- **Center canvas** — static Acura business-card artwork with field overlay boxes, numbered
  preflight badges, a floating field toolbar, canvas toolbar, page tab + legend.
- **Right inspector** — Fields → Field / Clean up / Preview (OPS name, preset groups, kind,
  default value, when-long, font, size, align, place). Other sections → their own rails
  (Not-ready list, box table, Before-it-goes-out, Versions/Certificate/Publish).

## Design tokens (measured from the live app)

In `src/styles.css`. Font **Source Sans 3** @ 13px base; accent **`#2f5fd0`** (indigo);
control radius **2px**, card radius **8px**; app bg `#f0f0f0`, cards white + hairline border
+ soft shadow. Dense, flat, sharp-cornered.

## Structure

```
src/
  styles.css   tokens + Tailwind v4 + font
  mock.ts      all static data (fields, presets, preflight, boxes…)
  ui.tsx       local primitives (Button, IconButton, Select, Checkbox, Toggle,
               SegmentedControl, Card, Badge, SearchInput…) — named to mirror @graphx/ui
  chrome.tsx   TopBar, FileTabBar, IconRail, SectionTabs
  canvas.tsx   CanvasToolbar, CanvasStage, FieldOverlay, FloatingFieldToolbar, CanvasFooter
  panels.tsx   FieldsPanel, PdfPrepPanel, FileInfoPanel, RecordsPanel, ProofPanel
  inspector.tsx Field/Clean up/Preview inspector
  app.tsx      shell + the non-Fields right rails + section wiring
```

## Moving it into graphx-frontend (later)

The stack deliberately mirrors graphx (React + Vite + TS + Tailwind v4 + lucide-react) so the
move is **copy-and-swap, not a rewrite**. No new libraries were added.

| This repo | graphx equivalent |
|---|---|
| `ui/` Button, Select, Checkbox, Toggle, Card, Badge, Tabs | `@graphx/ui` (1:1) |
| `ui/` Tooltip, SegmentedControl, IconButton, SearchInput | not in `@graphx/ui` — keep local or add to the package |
| icons | `lucide-react` (same dep) |
| canvas/overlays/rulers/thumbs/toolbar | portal-web `features/storefront/design-studio/components/*` |
| real PDF render (later) | `pdfjs-dist@4.10.38` (portal-web dep) |
| draggable/resizable overlays (later) | `konva@10.x` (portal-web dep) |
| state / validation (later) | `zustand`, `zod` |

Full plan: `~/.claude/plans/piped-foraging-clarke.md` (the approved build plan).
