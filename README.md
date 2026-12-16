# World Bank Explorer

A static World Bank data explorer built with plain HTML, CSS, JavaScript, and D3 v7.

The workspace uses two main panes: a treemap with availability controls in its header, and a tabbed pane for the map, summary, and chart.

Non-obvious sections and controls include concise, keyboard-focusable help tooltips.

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
