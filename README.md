# LTE PCI Mod3 Clash Analyzer

A browser-based tool for LTE RF engineers that turns a raw site table into an
interactive sector map, detects **PCI / Mod3 clashes** between neighbouring
cells, and produces a ready-to-implement **PCI re-plan** — exportable as CSV,
PDF, or KML for Google Earth.

The heavy geometry and graph work (clash detection + PCI re-planning) runs in a
Web Worker, so the UI stays responsive even with very large site tables.

[![GitHub repository](https://img.shields.io/badge/GitHub-PCI--Mod3--Clash--Analyzer-181717?logo=github)](https://github.com/MohamedAshraf366/PCI-Mod3-Clash-Analyzer)

![Next.js](https://img.shields.io/badge/Next.js-15-black?logo=next.js)
![React](https://img.shields.io/badge/React-19-149eca?logo=react)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-v4-38bdf8?logo=tailwindcss)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?logo=leaflet)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript)

---

## Description

In LTE networks, two neighbouring cells that share the same **PCI modulo 3**
value transmit their cell-specific reference signals on the same sub-carrier
offsets, causing **CRS interference** and degraded throughput. This analyzer:

1. **Imports** a site table (CSV / TSV / XLSX / XLS) with a header row.
2. **Maps** every sector as a beam wedge coloured by its Mod3 value.
3. **Detects** Mod3 and same-PCI clashes between neighbouring sectors using
   distance, beam geometry, and shared-coverage tiles (including 3-way+
   multi-sector overlaps).
4. **Re-plans** PCIs by rotating values inside each site (rotation-only by
   default; fresh 0–503 PCIs only when that toggle is off), honouring Step 5
   sector locks, and never creating a new Mod3 clash.
5. **Exports** the solved plan as CSV, a PDF report, or a KML map for Google
   Earth.

Everything runs **entirely in the browser** — no server, no data upload.

---

## Features

### Data import

- Drag & drop or file-picker upload: **CSV, TSV, TXT, XLSX, XLS, XLSM, ODS**
- Paste a table manually into the textarea
- Flexible column auto-detection (`NAME`, `TX_ID`, `LATITUDE`, `LONGITUDE`,
  `AZIMUT`, `Cell Layer`/band, `PHY_CELL_ID`/PCI, `MRBTS`, `LNBTS`, `LNCEL`, …)
- Automatic fixes with warnings: swapped lat/lon, out-of-range coordinates,
  `0,0` rows, invalid PCI values
- Chunked parsing with **live progress** (rows/s, ETA, parsed cells)
- Google Earth **KML/KMZ cell-identity files** (Point placemarks with a Serving
  Cell Identity) can also be loaded as the sector table
- Downloadable blank template and one-click sample data

### Map & analysis scope

- Leaflet map with **Google Roadmap / Hybrid / Satellite / Terrain**, **Bing
  Road / Hybrid / Satellite**, and **OpenStreetMap** layers — no API keys
- Sector beam wedges coloured by Mod3, with clashed sectors enlarged + glowing
- Draw a **polygon / rectangle / circle** analysis area, or **upload a KML/KMZ
  polygon** saved from Google Earth (e.g. `Mallawi.kmz`); only cells inside are
  analysed, while outside cells can stay visible for context. An existing area
  (drawn or uploaded) can be modified with **Edit polygon**: drag points to move
  them, click an edge handle to add a point, right-click a point to delete it
- Band / layer filter and multi-term site-name filter
- **Stable map viewport**: after the first fit for a loaded file, the map keeps
  your last center and zoom through every change (filters, locks, rotations,
  polygon edits); a different file fits once on load, and clicking a row or
  searching still jumps to that sector once
- Map search that jumps to any site or cell
- Full-screen map mode (Esc to exit)
- Virtualised rendering for large datasets (>300 cells); the initial fit is
  computed before drawing so only sectors in the fitted view are created

### Clash detection

- Neighbour search radius, sector beamwidth, and coverage length controls
- Facing-sector test, co-sited sector test, and shared-coverage tile grid
- **Multi-sector (3-way+) overlap groups** with tile counts and shared area (m²)
- Toggle: facing-only, same-band-only, ignore-same-site
- Clash links with per-link hover popups and colour pickers
- Manual link editing: select any number of sectors and link them together;
  delete individual links (deletions are excluded from the analysis)
- Live summary: cells, clash pairs, same-PCI pairs, sectors to re-plan, groups

### PCI re-plan

- **Step 5 lock list**: every sector is listed by NAME and TX_ID with an
  **Option** checkbox; ticked sectors are frozen — their PCI never moves in the
  rotation/re-plan (Step 6), the after-solve map (Step 7) or exports,
  while still counting as fixed neighbours when other sectors are scored
- **Rotation only by default**: the solver re-deals the PCI values each site
  already uses between its own sectors (exhaustive for ≤6 sectors, pairwise
  swaps above that) — it never introduces a new PCI value, in Step 6/Step 7 or
  in any export
- Toggle **"Solve by rotating PCIs inside each site"** off to additionally allow
  the lowest-conflict PCI in 0–503 and cross-site swaps, still checked against
  every detected neighbour relation so fixes never create new clashes
- **Step 6 rotation details**: every changed cell is listed with its before → after
  PCI and Mod3, plus the action that moved it — site rotation, safe PCI
  assignment, PCI swap, or manual Step 7 site rotation. Rotated sites are also
  summarised per cell above the table, manual Step 7 rotations are itemised per
  cell (each click with the before/after PCI and Mod3 of every affected sector),
  and both the CSV and PDF exports include the action and change details
- **No-new-clash guarantee**: a pair that did not already clash can never be
  made to clash, so the after-solve links are always a subset of the before ones
- Worklist hill-climbing plus a bounded simulated-annealing refinement for
  same-site rotations: it can take sideways moves that escape local minima but
  hard-rejects any move that would create a new Mod 3 clash, so residual clashes
  drop while the no-new-clash guarantee and deterministic variants stay intact
- Side-by-side **after-solve map** with changed sectors, remaining clashes, and
  explanations for conflicts that cannot be auto-fixed
- **Manual site rotation in Step 7**: every physical site is listed **as one
  total site row** (grouped by repeated site name, else shared LNBTS/MRBTS,
  else co-location — never one row per cell) with a search bar over site name /
  TX_ID / band and **Rotate ↻ / Reverse ↺** buttons (always enabled) that cycle
  that site's unlocked sectors' PCIs by one step clockwise or in reverse (Step 5
  locked sectors stay fixed), then
  recalculate the Mod 3 clashes/groups for the rotated plan; sites with fewer
  than two unlocked sectors explain why they cannot rotate. Each site row has a
  **Reset** button that restores that site's sectors to the solver default PCIs
  and cancels manual rotations for that site only (other sites keep theirs),
  recalculating the clashes; rows with manual changes are tinted and marked
  _Manually rotated_, and the header **Reset to solver plan** button is always
  visible (with a badge counting manually rotated sites) and cancels every
  site's manual rotation at once. Rotations and resets apply instantly and are
  reflected in Step 5 (current PCI), Step 6 (per-cell before → after PCI/Mod3
  rotation details and exports) and Step 7 (map). The table is
  collapsible (open by default), shows all sites at full height, and site rows
  keep a fixed order — rotating updates a row in place, never moves it
- **Find another solution** (Steps 6 and 7): re-runs the solver re-rotating the
  cells with a different seeded site order and tie-breaking, which can land on
  a different valid plan; all rules (locks, rotation-only, no new Mod 3 clash)
  still apply, and "Back to first solution" restores the default plan
- Mod3 distribution before → after

### Exports

- **PCI re-plan CSV** (`pci_replan.csv`) — site, sector, band, old/new PCI,
  old/new Mod3, action (site rotation / safe PCI assignment / PCI swap / manual
  site rotation), rotation/change details, clashes and conflicts
- **Clashes CSV** (`mod3_clashes.csv`) with reason, group, tiles, shared area
- **Overlap groups CSV** (`mod3_overlap_groups.csv`)
- **Full resolved site table CSV** (`sites_after_mod3_resolve.csv`)
- **PDF report** (`mod3_clash_report.pdf`) — clashes, groups, and the re-plan
  table with before/after PCI, action and per-cell rotation details
- **KML for Google Earth** (`mod3_clash_analysis.kml`) — sector polygons with
  resolved PCIs, the clash links exactly as drawn on the map (colours, width,
  manual links), and a separate folder of links remaining after the solve

### UX & engineering

- Light/dark theme persisted in `localStorage`
- Accessible controls (ARIA live regions, keyboard navigation, focus rings)
- Off-main-thread analysis via Web Worker with synchronous fallback and a
  latest-wins request queue (stale slider/filter requests are coalesced, and
  analysis runs ahead of queued re-plans)
- Spatial bucket index that skips impossible pairs (O(n) instead of O(n²))
- Cached beam samples and coverage tiles
- One Mod 3-independent geometry model (relations, shared tiles, candidate
  index) cached per dataset + analysis options and reused by clash analysis,
  re-planning, “Find another solution” and manual Step 7 rotations
- Map virtualisation fits the first view before drawing and only rebuilds
  layers on pan/zoom for large datasets; panning/zooming on ≤300 cells never
  redraws sectors
- Memoised manual-rotation rows so searching/rotating large site lists stays
  responsive
- Strict TypeScript, ESLint + Prettier

### Performance & solver accuracy

- **Geometry cache**: the Mod3-independent relation graph, shared-tile index and
  candidate grid are computed once per dataset + analysis options. Clash
  analysis, re-planning, “Find another solution” and manual rotations reuse it,
  and the Mod3-dependent clash/group pass is re-run only on that cached model.
- **Solver refinement**: after the deterministic worklist hill-climb, a bounded
  simulated-annealing pass explores sideways / same-site permutation moves while
  hard-rejecting anything that would create a new Mod 3 clash. Free mode also
  skips impossible PCI scans and evaluates pairwise swaps on an indexed graph.
- **Responsive UI**: stale worker requests are coalesced, analysis is prioritised
  ahead of re-plans, large maps are virtualised from the first fitted view, and
  Step 7 rotation rows are memoised.

Indicative timings from the synthetic benchmark (varies by machine):

| Operation                                         | Before | After       |
| ------------------------------------------------- | ------ | ----------- |
| Warm clash analysis, ~2,000 cells                 | ~1.1 s | ~10–30 ms   |
| Rotation-only re-plan + re-analysis, ~2,000 cells | ~4 s   | ~0.15–0.3 s |
| Free-mode solve, 3,000 dense cells                | ~5.2 s | ~0.2–0.4 s  |

The initial geometry build takes ~0.3–0.5 s for ~2,000 cells and runs in the
worker, so it never blocks the UI.

Accuracy and safety checks: differential geometry/analysis tests (20 randomized
network/option combinations, 0 mismatches), lock/mode/no-new-clash regression
(102 cases, 0 new pairs), and deterministic variants all pass. On a 3,000-cell
dense benchmark, rotation-only refinement reduced residual clashes from ~234
(hill-climb only) to ~196 for the same base of 746 clashes.

---

## How to run

### Prerequisites

- **Node.js 18.18+** (Node 20 LTS recommended)
- **npm** (bundled with Node.js)

### 1. Clone, install dependencies

```sh
git clone https://github.com/MohamedAshraf366/PCI-Mod3-Clash-Analyzer.git
cd PCI-Mod3-Clash-Analyzer
npm install
```

### 2. Start the development server

```sh
npm run dev
```

Open <http://localhost:3000> in your browser.

### 3. Production build

```sh
npm run build
npm start
```

`npm start` serves the optimized build on <http://localhost:3000>
(use `npm start -- -p 3001` for a different port).

> **After every `npm run build`, restart the running server** and hard-refresh
> the browser tab (Ctrl+F5). A server left running from a previous build keeps
> referencing its old chunk files and the page then fails with
> `ChunkLoadError` (e.g. when uploading an XLSX file).

### 4. Lint / format (optional)

```sh
npm run lint
npm run format
```

### Quick start in the app

1. Click **Load sample** (or drop your own site table).
2. Optionally pick a band, filter sites, or set the analysis area — draw a
   polygon/rectangle/circle, upload a KML/KMZ polygon, and refine it with
   **Edit polygon**.
3. Tune the neighbour radius / beamwidth if needed.
4. Explore the map (Step 4): hover links, and link/unlink sectors manually.
5. In **Step 5**, tick **Option** on any `NAME` / `TX_ID` row whose PCI must not
   move.
6. Review the suggested re-plan in **Step 6** (use **Find another solution** to
   re-rotate the cells into a different valid plan).
7. Check the after-solve map in **Step 7** — rotate individual sites manually
   there if you want, with clashes recalculated after every rotation. Rows with
   manual changes are tinted and marked _Manually rotated_; each row's
   **Reset** restores only that site to the solver plan, while the header
   **Reset to solver plan** button cancels every manual rotation at once.
8. Export the plan (CSV / PDF / KML) and the after-solve site table.

---

## Deploying to Vercel

This is a standard Next.js app and deploys with no extra configuration:

1. Push the repository to GitHub/GitLab/Bitbucket.
2. Import it in the [Vercel](https://vercel.com) dashboard (or run `vercel` from
   the project root).
3. Vercel auto-detects Next.js and uses `npm run build` / `.next`.
4. Optionally set the `SITE_URL` environment variable (e.g.
   `https://your-app.vercel.app`) so `/sitemap.xml` emits absolute URLs.

---

## Tech stack

| Area               | Technology                                             |
| ------------------ | ------------------------------------------------------ |
| Framework          | Next.js 15 (App Router), React 19                      |
| Language           | TypeScript (strict)                                    |
| Styling            | Tailwind CSS v4, `tw-animate-css`, OKLCH design tokens |
| UI primitives      | Radix UI / shadcn-ui patterns                          |
| Map                | Leaflet 1.9                                            |
| Spreadsheets       | `xlsx`, `jszip` (KMZ reading)                          |
| PDF                | `jspdf` + `jspdf-autotable`                            |
| Async state        | TanStack Query                                         |
| Off-thread compute | Web Worker (`src/lib/clash-worker.ts`)                 |

---

## Project structure

```
app/                         Next.js App Router routes, layout, metadata, sitemap
  layout.tsx                 Root layout + metadata
  page.tsx                   Landing page (renders HomeClient)
  providers.tsx              TanStack Query provider
  globals.css                Tailwind v4 + design tokens
  sitemap.ts                 Dynamic sitemap

src/
  components/
    home-client.tsx          Main UI: import, controls, tables, exports, KML
    ClashMap.tsx             Leaflet map: sectors, clash links, draw + edit tools
    client-only.tsx          SSR guard for browser-only components
    ui/                      Radix-based UI components
  hooks/
    use-clash-worker.ts      Web Worker bridge with latest-wins request queue (+ synchronous fallback)
    use-theme.ts             Light/dark theme persistence
    use-mobile.tsx           Mobile breakpoint hook
  lib/
    mod3.ts                  Core clash detection, shared-area groups, total-site grouping,
                             PCI re-plan (rotation, locks, variants, SA refinement),
                             geometry cache, per-site reset
    clash-worker.ts          Worker entry point (analyze + replan)
    read-table-file.ts       CSV/TSV/XLSX reading with progress
    read-kml.ts              KML/KMZ cell-identity (Point placemark) reading
    read-polygon.ts          KML/KMZ polygon extraction for the analysis area
    utils.ts                 cn() helper
```

---

## How it works (short version)

1. **Parse** the site table into `Cell` records (id, site, band, lat/lon,
   azimuth, PCI, Mod3, Nokia identifiers).
2. **Index** cells into a lat/lon bucket grid sized to the search radius, so
   only plausible neighbour pairs are compared.
3. **Stamp** each sector's beam footprint onto a ground tile grid; tiles shared
   by 2+ same-Mod3 sectors reveal pairwise and 3-way+ interference.
4. **Relate** each candidate pair (facing beams, co-sited beams, or overlapping
   footprints) and record a clash when Mod3 (or PCI) matches.
5. **Re-plan**: rotate PCIs within each physical site to reduce conflicts
   (rotation-only by default; lowest-conflict 0–503 PCIs and cross-site swaps
   only when that toggle is off), skipping Step 5 locked sectors and always
   re-scoring every neighbour relation so no new clash is introduced, then
   refine with a bounded no-new-clash simulated-annealing pass. Alternative
   plans re-rotate with a different seeded order. Every moved cell is tagged
   with its action (site rotation / safe PCI assignment / PCI swap) and its
   before → after PCI and Mod3 for Step 6.
6. **Review & adjust**: Step 6 shows the suggested re-plan with per-cell
   before/after PCI, site rotation summaries and any manual Step 7 rotation
   log; Step 7 recalculates clashes after every manual site rotation.
7. **Re-analyse** the resolved cells and present before/after maps, tables,
   and exports — including per-cell rotation details in the PCI plan CSV/PDF.

---

## License

© Mohamed Ashraf — all rights reserved.
