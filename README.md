# World Bank Explorer

A static data explorer for World Bank's World Development Indicators built with plain HTML, CSS, JavaScript, and D3 v7.

The workspace uses two main panes: a Series picker (treemap) with availability controls, and a tabbed pane for the map, summary, and chart.

Non-obvious sections and controls include concise, keyboard-focusable help tooltips.

Selecting or hovering an indicator loads its series lazily. The map uses an Equal Earth projection and a year slider, and zooms to a selected geographic region; the summary includes coverage, the source access date and download link, and an expandable country list for the selected year range; the chart shows selected country lines or the global median and interquartile range. While comparing countries, the global distribution can be toggled on as context. Y-axis ticks adapt to the displayed values and show compact labels.

Indicator types and units use the World Bank metadata's unit-of-measure field when present; otherwise, the builder infers them from indicator names and their parenthetical units. Per-indicator corrections live in `build/type_overrides.json`. Physical measurements such as hectares, tons, and days remain `other` rather than being mislabeled as counts; their units are still retained for the chart. The build report includes type counts and common unit labels. Unusual indicators may still need manual review.

## Explore the data

- Hover over a picker tile to see its type, coverage, and topic path; the tile and its topic/subtopic are outlined. Click it to keep it selected.
- Use the year range, country subset, and coverage controls to dim indicators with insufficient data.
- In the details pane, use the Map, Summary, and Chart tabs. Click countries on the map to toggle persistent selection; select multiple to compare their lines in Chart. Click a selected country again to deselect it, or use Clear selection to deselect all.

## Rebuilding data

The data pipeline requires Python 3 and the standard library:

```powershell
python build\build_data.py
```

This downloads the WDI bulk CSV and Natural Earth geojson, then replaces the generated `data/` folder.

The site uses relative URLs, so it works from the repository root on GitHub Pages. It makes no live World Bank API requests; series JSON files are fetched only when needed.
