# World Bank Explorer

A static World Bank data explorer built with plain HTML, CSS, JavaScript, and D3 v7.

The workspace uses two main panes: a Series picker (treemap) with availability controls, and a tabbed pane for the map, summary, and chart.

Non-obvious sections and controls include concise, keyboard-focusable help tooltips.

Selecting or hovering an indicator loads its series lazily. The map uses an Equal Earth projection and a year slider, and zooms to a selected geographic region; the summary includes coverage, the source access date and download link, and an expandable country list for the selected year range; the chart shows the cross-country median and interquartile band, or the hovered map country's series.

## Explore the data

- Hover over a picker tile to see its type, coverage, and topic path; the tile and its topic/subtopic are outlined. Click it to keep it selected.
- Use the year range, country subset, and coverage controls to dim indicators with insufficient data.
- In the details pane, use the Map, Summary, and Chart tabs. Hovering a country on the map and switching to Chart shows that country's series.
- Both main panes can be collapsed from their headings; the browser remembers the collapsed state.

## Run locally

No install or build step is needed. From the repository folder:

```powershell
python -m http.server 8000
```

Open `http://localhost:8000/`.

## Rebuild data

The data pipeline requires Python 3 and the standard library:

```powershell
python build\build_data.py
```

This downloads the WDI bulk CSV and Natural Earth geojson, then replaces the generated `data/` folder.

## Deploy to GitHub Pages

1. Commit the generated `data/` files along with the site.
2. In the repository's **Settings → Pages**, choose **Deploy from a branch**.
3. Select the default branch and the `/(root)` folder, then save.

The site uses relative URLs, so it works from the repository root on GitHub Pages. It makes no live World Bank API requests; series JSON files are fetched only when needed.
