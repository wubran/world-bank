# World Bank Explorer

A static World Bank data explorer built with plain HTML, CSS, JavaScript, and D3 v7.

The workspace uses two main panes: a treemap with availability controls in its header, and a tabbed pane for the map, summary, and chart.

Non-obvious sections and controls include concise, keyboard-focusable help tooltips.

Selecting or hovering an indicator loads its series lazily. The map uses an Equal Earth projection and a year slider; the summary includes coverage and per-year distribution statistics; the chart shows the cross-country median and interquartile band, or the hovered map country's series.

## Run locally

From the repository folder:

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

## Deploy

Commit the repository and enable GitHub Pages for the repository root. The site uses relative URLs and can run from the repository root.
