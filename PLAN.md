# World Bank Explorer: Build Plan

Audience: a coding agent. Goal: a static website (hosted on GitHub Pages) that lets a user explore World Bank data series through a treemap, a choropleth map, and other collapsible panels. Keep tooling minimal. The owner does not want to learn a toolchain.

## 1. Hard constraints

- **Static only.** No server, no database, no live calls to the World Bank API from the browser.
- **No build step, no npm, no bundler.** Plain HTML, CSS, and ES modules (`<script type="module">`). The site must run by opening a folder with `python -m http.server`.
- **One front-end dependency: D3 v7**, loaded as an ES module from a CDN (`https://cdn.jsdelivr.net/npm/d3@7/+esm`). It covers treemap (`d3-hierarchy`), map (`d3-geo`), color scales, axes, and line charts. Do not add Plotly, React, or other frameworks.
- **One data-prep language: Python 3, standard library only** (`urllib`, `csv`, `zipfile`, `json`). A `pandas` import is acceptable only if it saves substantial code; prefer not.
- Deployed from the repo (root or `/docs`) via GitHub Pages. Generated data files are committed to the repo.

## 2. Repository layout

```
index.html
css/style.css
js/
  main.js            // bootstraps: loads catalog, builds panels, wires state
  state.js           // central store (see section 4)
  data.js            // fetch + cache of catalog, countries, coverage, series
  rules.js           // availability computation (section 6)
  panels/
    registry.js      // panel registration + collapse shell (section 5)
    treemap.js
    map.js
    summary.js       // metadata + summary stats
    chart.js         // line chart of the series
data/                // generated, committed
  catalog.json
  countries.json
  coverage.bin
  world.geojson
  series/<INDICATOR_ID>.json
build/
  build_data.py      // the only script; regenerates everything in data/
  type_overrides.json
  country_groups.json   // named country subsets (e.g. G7, EU, Sub-Saharan Africa)
PLAN.md
README.md            // how to rebuild data and run locally
```

## 3. Data pipeline (`build/build_data.py`)

v1 scope: **World Development Indicators (WDI) only**, but all file formats must carry a `source` field so other databases can be added later.

**Input:** the WDI bulk CSV zip from the World Bank data catalog (verify the current URL; it has been `https://databankfiles.worldbank.org/public/ddpext_download/WDI_CSV.zip`). It contains `WDICSV.csv` (wide, one column per year), `WDISeries.csv` (indicator metadata including topic), and `WDICountry.csv` (country metadata). Use this rather than ~1,500 API calls.

**Outputs:**

1. `data/countries.json`: list of `{iso3, name, region, income}` for **real countries only**. Drop aggregates (rows with blank Region in WDICountry.csv: WLD, EUU, income groups, etc.). Keep Kosovo (`XKX`). Fixed global order; the index of a country in this list is its permanent column index.
2. `data/catalog.json`: hierarchy-ready flat list:
   ```json
   {"years":[1960,2024],"accessed":"YYYY-MM-DD",
    "indicators":[{"id":"SP.POP.TOTL","source":"WDI","topic":"Health: Population",
      "name":"Population, total","unit":"count","type":"count",
      "definition":"...","citation":"...","idx":0,
      "nCountries":215,"firstYear":1960,"lastYear":2023}, ...]}
   ```
   The treemap hierarchy is derived in the browser: source → topic (split on `:` for a possible sub-level) → indicator. `idx` is the indicator's row in `coverage.bin`.
3. `data/coverage.bin`: bit-packed presence matrix. Layout: for indicator `i`, country `c`, year `y`, one bit = value present. Row-major `[i][c][y]`, each (i, c) padded to `ceil(nYears/8)` bytes. About 1,500 × 215 × 9 bytes ≈ 3 MB. Document the exact layout in a comment at the top of `build_data.py` and in `data.js`.
4. `data/series/<id>.json`: one file per indicator, loaded lazily:
   ```json
   {"id":"SP.POP.TOTL","years":[1960,2024],"values":{"USA":[...],"BRA":[...]}}
   ```
   `values` arrays span the full year range, use `null` for missing, and round to a sensible number of significant digits to keep files small. Omit countries with all nulls. Indicator IDs contain only `[A-Z0-9._]`, so they are safe as filenames.
5. `data/world.geojson`: Natural Earth 110m admin-0 countries (public domain), with every feature given a reliable `iso3` property. Natural Earth's `ISO_A3` is `-99` for some countries (France, Norway, Kosovo, and others). Fall back to `ADM0_A3` or `ISO_A3_EH` and patch by hand. Log any feature that still lacks a match in `countries.json`. Strip properties to `iso3` and `name`; simplify to keep the file under ~1 MB.

**Data type classification** (`type` field, drives treemap color). Use a small fixed vocabulary: `percent`, `currency`, `count`, `rate` (per 1,000 / per capita / per 100), `index` (scores, ratios, indices), `other`. Prefer the WDI metadata unit-of-measure field; otherwise infer from the indicator name and parenthetical units. Apply per-indicator corrections from `build/type_overrides.json`. Print a summary of how many indicators fall into each type and list `other` ones so the owner can tune the heuristics. Store the source or inferred measurement unit separately from the type.

**Named country subsets** live in `build/country_groups.json` (`{"G7":["USA",...], ...}`), copied into `countries.json` or a separate `groups.json` for the UI. Also expose region and income group as built-in subsets from `countries.json`.

Pitfalls to handle: values like `..` or empty strings mean missing; aggregates must not leak into the data; the CSV is large, so stream it row by row; keep the script idempotent (rerunning overwrites `data/`).

## 4. State and data flow (`state.js`)

A tiny pub/sub store, about 30 lines, no library:

```js
state = {
  selection: { series: [], countries: [] },  // v1: series has at most 1 id; countries unused yet
  hover:     { series: null },               // transient, set by treemap mouseover
  rules:     { yearFrom, yearTo, countrySubset: null | [iso3...], minCoverage: 0..1 },
  ui:        { collapsed: { panelId: bool }, selectedYear }
}
subscribe(fn); set(patch);   // set() merges and notifies
```

- **Focus rule:** every data panel renders `focus = hover.series ?? selection.series[0] ?? null`. Hovering a treemap tile temporarily replaces what the map, summary, and chart show. When the pointer leaves, they revert to the selected series (or empty state). Clicking a tile sets `selection.series = [id]`.
- **Hover debounce:** start a short timer on tile pointer movement before setting `hover` (cancel on leave), so sweeping across tiles doesn't fire dozens of fetches.
- **Series loading:** `data.js` exposes `getSeries(id)`, which returns a cached promise. Panels `await` it. Ignore stale results (if focus changed while loading, drop the render).
- **Design for the future now:** `selection.series` and `selection.countries` are arrays even though v1 limits series to one. Panels render from the arrays, so the later compare modes (one country set × many series, or many countries × one series) become a change to the selection rules and chart panel, not a rewrite.

## 5. Panels and layout

**Panel contract** (`registry.js`): each panel module exports
```js
{ id, title, defaultCollapsed, init(containerEl, store, data), render(state) }
```
The registry creates the shell for each panel: a header bar with the title and a collapse toggle, plus a body. Implement collapsing with a native `<details>/<summary>` element or a CSS class toggle; the collapsed state is stored in `state.ui.collapsed` and optionally `localStorage`. **Adding a new panel = writing one file and adding one line to the list in `main.js`.** Panels must not reference each other; they communicate only through the store.

**Layout** (CSS grid, no framework): a responsive grid of panel boxes. The chosen v1 arrangement has availability controls integrated into the treemap pane and Map, Summary, and Chart as mutually exclusive tabs in one details pane. Both panes can collapse to their headers. Layout is driven by CSS only so the owner can rearrange by editing CSS.

**Panels in v1:**

1. **Treemap** (`treemap.js`): `d3.treemap` over source → topic → indicator, leaf size = `nCountries` (or a constant 1; make it a single config line). Fill color = `type` (categorical scale, with a small legend). Tiles that fail the availability rule (section 6) are drawn gray with reduced opacity, but remain hoverable and clickable. A compact hover/focus tooltip supplies indicator, type, coverage, and topic path without crowding the tiles; the hovered tile and its topic/subtopic path are outlined. The selected tile gets an outline; clicking a topic may zoom into it as a later enhancement.
2. **Map** (`map.js`): choropleth from `world.geojson`, Equal Earth projection (`d3.geoEqualEarth`), sequential color scale (use a log or quantile scale when the data is skewed), distinct "no data" fill, and a legend. Shows `selectedYear` (default: latest year with data inside the rules' time range). Automatically fit the map to a selected geographic region; keep the world view for other country groups. Countries outside the rules' country subset are drawn dimmed. Hover on a country shows name + value in a small readout. Click to persistently select/deselect countries, use Clear selection to clear all, and compare selected country lines in the chart. Support keyboard navigation and selection.
3. **Summary / metadata** (`summary.js`): name, ID, topic, unit, type, definition, citation and access date, source download link, coverage stats (countries with data, first/last year). Shows the *focus* series and includes a collapsible country table for the selected year range.
4. **Chart** (`chart.js`): line chart of the focus series. Show the global distribution over time (median line with 25–75% band) when no countries are selected, selected countries as separate lines when one or more are selected, or a temporarily hovered map country as a preview. Allow the global median and interquartile range to be toggled as context while comparing selected countries. Scale the Y axis to all displayed values and keep tick labels legible.
5. **Availability controls** (integrated into `treemap.js`): inputs for year range, country subset (named groups, regions, income levels, or all), and minimum coverage %. They write into `state.rules`; defaults mean "no restriction", so nothing is grayed out until the user sets a rule.
6. **Details tabs** (`detail-tabs.js`): present the map, summary, and chart one at a time in a shared pane. The views continue to render from the central store.

## 6. Availability rule (`rules.js`)

A pure function `isAvailable(indicatorIdx, rules, coverage, countries)` used by the treemap:

- Let `S` = countries in `rules.countrySubset` (all if null) and `[y0, y1]` = the year range.
- A country counts as **covered** if it has at least one non-missing value in `[y0, y1]`. (Keep this definition in one function so it is easy to change, e.g. to "≥ N% of years".)
- Indicator is available if `covered(S) / |S| ≥ rules.minCoverage`.
- Compute for all indicators whenever rules change, reading bits from `coverage.bin` (one `ArrayBuffer`, loaded once). Target: under ~50 ms for ~1,500 indicators × 215 countries. If slower, precompute per-indicator per-country first/last year as a fallback and compare ranges instead of scanning bits.

## 7. Milestones (do in order; each is runnable and reviewable)

1. **Data pipeline.** `build_data.py` produces all `data/` files. Print a validation report: counts of countries/indicators, types histogram, unmatched map features, total size of `data/`.
2. **Skeleton.** `index.html`, CSS grid, store, panel registry with collapse shells and empty panels.
3. **Treemap** with type colors, click-to-select, hover-to-focus, outline on selection.
4. **Map + summary + chart** reacting to focus (hover preview, revert on leave).
5. **Availability controls + graying out** in the treemap.
6. **Polish:** loading and empty states, legend, keyboard-accessible collapse toggles, README with rebuild and deploy instructions.

## 8. Acceptance criteria

- Opens locally via `python -m http.server`, and works on GitHub Pages with relative URLs only (no leading `/` paths).
- Total initial load (catalog + countries + coverage + geojson) under ~6 MB. Series files load only on demand.
- Hovering any treemap tile updates the map, summary, and chart within ~300 ms of the pointer settling, and moving off the treemap restores the selected series.
- Collapsing any panel hides its body without breaking others. A new panel can be added by touching only one new file and one registry line.
- Gray-out reflects the rules and updates live as controls change.
- No console errors; no unmatched countries on the map except explicitly listed exceptions.

## 9. Explicitly out of scope for v1 (but don't block it)

- Comparison modes (countries × series), multi-selection, and multiple lines in the chart. The state shape in section 4 already supports them.
- Databases other than WDI. Add by extending `build_data.py` with a new source loader; the catalog's `source` field and the treemap's top level already accommodate this.
- Scheduled data refresh. A GitHub Action that runs `build_data.py` and commits `data/` can be added later; don't build it now.
- Search box, URL-shareable state (hash params), mobile-specific layout.

## 10. Working notes for the agent

- Prefer small, readable files over clever abstractions. The owner is not a front-end specialist, so comment non-obvious logic, especially the `coverage.bin` layout and the focus rule.
- Do not add dependencies beyond D3 without asking.
- After each milestone, summarize what works and anything that deviated from this plan.
