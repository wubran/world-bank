import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import { getSeries } from "../data.js";

const NO_DATA = "#aeb8c2";
const PALETTE = ["#d6e5f5", "#a2c6e2", "#6baed6", "#3182bd", "#08519c"];
const formatValue = new Intl.NumberFormat(undefined, {
  maximumSignificantDigits: 4,
});
const formatCompact = new Intl.NumberFormat(undefined, {
  notation: "compact",
  maximumSignificantDigits: 3,
});

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function latestYearWithData(series, yearFrom, yearTo) {
  const firstYear = series.years[0];
  for (let year = yearTo; year >= yearFrom; year -= 1) {
    const index = year - firstYear;
    if (Object.values(series.values).some((values) => isNumber(values[index]))) {
      return year;
    }
  }
  return yearTo;
}

function showCanvasMessage(canvas, message, role = null) {
  const emptyState = document.createElement("div");
  emptyState.className = "empty-state";
  const text = document.createElement("span");
  text.textContent = message;
  if (role) {
    text.setAttribute("role", role);
  }
  emptyState.append(text);
  canvas.replaceChildren(emptyState);
}

export default {
  id: "map",
  title: "Country map",
  defaultCollapsed: false,
  init(container, store, data) {
    container.innerHTML = `
      <div class="map-toolbar">
        <span class="map-series-name">No indicator selected</span>
        <div class="map-toolbar-controls">
          <label class="map-year-control">
            Year
            <input type="range" min="1960" max="2024" value="2024" aria-label="Map year">
            <output>2024</output>
          </label>
          <span class="map-readout" role="status">Hover over a country for its value.</span>
        </div>
      </div>
      <div class="map-legend" aria-label="Map value legend"></div>
      <div class="map-canvas" role="img" aria-label="Map of indicator values by country">
        <div class="empty-state"><span>Hover over or select an indicator in the treemap.</span></div>
      </div>
    `;

    this.container = container;
    this.store = store;
    this.data = data;
    this.regionSubsets = [...new Set(
      data.countries.countries.map((country) => country.region).filter(Boolean),
    )].map((region) => new Set(
      data.countries.countries
        .filter((country) => country.region === region)
        .map((country) => country.iso3),
    ));
    this.canvas = container.querySelector(".map-canvas");
    this.yearInput = container.querySelector('input[type="range"]');
    this.yearOutput = container.querySelector("output");
    this.requestedId = null;
    this.requestGeneration = 0;
    this.series = null;
    this.drawnKey = "";

    this.yearInput.addEventListener("input", () => {
      store.set({
        ui: {
          selectedYear: Number(this.yearInput.value),
          selectedYearManual: true,
        },
      });
    });

    this.canvas.addEventListener("pointermove", (event) => {
      const countryPath = event.target.closest?.("[data-country]");
      if (!countryPath) {
        return;
      }
      const iso3 = countryPath.getAttribute("data-country");
      if (iso3 && store.state.hover.country !== iso3) {
        store.set({ hover: { country: iso3 } });
      }
    });
    this.resizeObserver = new ResizeObserver(() => {
      if (this.series) {
        this.draw(store.state);
      }
    });
    this.resizeObserver.observe(this.canvas);
  },
  render(state) {
    if (!this.container) {
      return;
    }
    const focusId = state.hover.series || state.selection.series[0] || null;

    if (!focusId) {
      this.requestGeneration += 1;
      this.requestedId = null;
      this.series = null;
      this.drawnKey = "";
      this.container.querySelector(".map-series-name").textContent = "No indicator selected";
      this.container.querySelector(".map-readout").textContent = "Hover over a country for its value.";
      this.yearInput.disabled = true;
      this.container.querySelector(".map-legend").replaceChildren();
      this.canvas.innerHTML =
        '<div class="empty-state"><span>Hover over or select an indicator in the treemap.</span></div>';
      return;
    }

    const indicator = this.data.catalog.indicators.find((item) => item.id === focusId);
    this.container.querySelector(".map-series-name").textContent = indicator?.name || focusId;
    this.container.querySelector(".map-series-name").title = indicator?.name || focusId;

    if (this.requestedId !== focusId) {
      this.requestedId = focusId;
      this.series = null;
      this.drawnKey = "";
      const generation = ++this.requestGeneration;
      this.yearInput.disabled = true;
      this.canvas.innerHTML = '<div class="empty-state"><span>Loading series…</span></div>';

      getSeries(focusId).then((series) => {
        if (generation !== this.requestGeneration || this.requestedId !== focusId) {
          return;
        }
        this.series = series;
        this.render(this.store.state);
      }).catch((error) => {
        if (generation !== this.requestGeneration || this.requestedId !== focusId) {
          return;
        }
        console.error(error);
        showCanvasMessage(this.canvas, `Unable to load series: ${error.message}`, "alert");
      });
      return;
    }

    if (!this.series) {
      return;
    }
    const yearFrom = Math.max(this.series.years[0], Number(state.rules.yearFrom));
    const yearTo = Math.min(this.series.years[1], Number(state.rules.yearTo));
    if (yearFrom > yearTo) {
      this.yearInput.min = String(this.series.years[0]);
      this.yearInput.max = String(this.series.years[1]);
      this.yearInput.disabled = true;
      this.yearOutput.value = "—";
      this.container.querySelector(".map-readout").textContent = "Choose a valid year range.";
      this.container.querySelector(".map-legend").replaceChildren();
      this.renderLegend(null, []);
      this.canvas.innerHTML = '<div class="empty-state"><span>Choose a valid year range to display the map.</span></div>';
      this.drawnFocusId = focusId;
      this.lastRules = state.rules;
      this.drawnKey = `invalid|${focusId}|${state.rules.yearFrom}|${state.rules.yearTo}`;
      return;
    }
    if (this.updateYear(state, focusId)) {
      return;
    }
    this.draw(this.store.state);
    this.updateReadout(this.store.state);
  },
  updateYear(state, focusId) {
    const yearFrom = Math.max(this.series.years[0], Number(state.rules.yearFrom));
    const yearTo = Math.min(this.series.years[1], Number(state.rules.yearTo));

    let selectedYear = state.ui.selectedYear;
    const changedFocus = this.drawnFocusId !== focusId;
    const changedRules = this.lastRules !== state.rules;
    if (
      !state.ui.selectedYearManual &&
      (selectedYear === null || changedFocus || changedRules)
    ) {
      selectedYear = latestYearWithData(this.series, yearFrom, yearTo);
    } else if (selectedYear === null) {
      selectedYear = yearTo;
    }
    selectedYear = Math.max(yearFrom, Math.min(yearTo, Number(selectedYear)));

    this.drawnFocusId = focusId;
    this.lastRules = state.rules;
    this.yearInput.min = String(yearFrom);
    this.yearInput.max = String(yearTo);
    this.yearInput.disabled = false;
    this.yearInput.value = String(selectedYear);
    this.yearOutput.value = String(selectedYear);

    const changedSelection = selectedYear !== state.ui.selectedYear;
    if (changedSelection) {
      this.store.set({ ui: { selectedYear } });
    }
    return changedSelection;
  },
  draw(state) {
    const yearFrom = Math.max(this.series.years[0], Number(state.rules.yearFrom));
    const yearTo = Math.min(this.series.years[1], Number(state.rules.yearTo));
    if (yearFrom > yearTo) {
      return;
    }

    const width = Math.floor(this.canvas.clientWidth);
    const height = Math.floor(this.canvas.clientHeight);
    if (width < 100 || height < 100) {
      return;
    }
    const year = Number(state.ui.selectedYear);
    const key = `${this.requestedId}|${year}|${width}|${height}|${state.rules.countrySubset?.join(",") || "*"}`;
    if (key === this.drawnKey) {
      return;
    }
    this.drawnKey = key;

    const yearIndex = year - this.series.years[0];
    const entries = this.data.geojson.features.map((feature) => ({
      feature,
      iso3: feature.properties.iso3,
      name: feature.properties.name,
      value: this.series.values[feature.properties.iso3]?.[yearIndex],
    }));
    const values = entries.map((entry) => entry.value).filter(isNumber);
    const color = values.length
      ? d3.scaleQuantile().domain(values).range(PALETTE)
      : null;
    const countrySubset = state.rules.countrySubset
      ? new Set(state.rules.countrySubset)
      : null;
    const selectedRegion = countrySubset && this.regionSubsets.find((region) =>
      region.size === countrySubset.size
      && [...region].every((iso3) => countrySubset.has(iso3))
    );
    const regionFeatures = selectedRegion
      ? entries.filter((entry) => selectedRegion.has(entry.iso3)).map((entry) => entry.feature)
      : [];
    const mapGeometry = regionFeatures.length
      ? { type: "FeatureCollection", features: regionFeatures }
      : this.data.geojson;

    const projection = d3.geoEqualEarth()
      .fitSize([width - 12, height - 12], mapGeometry);
    const path = d3.geoPath(projection);
    this.canvas.replaceChildren();
    const svg = d3.select(this.canvas).selectAll("svg")
      .data([null])
      .join("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "presentation");
    svg.selectAll("*").remove();

    svg.append("g")
      .selectAll("path")
      .data(entries)
      .join("path")
      .attr("class", "map-country")
      .attr("data-country", (entry) => entry.iso3)
      .attr("d", (entry) => path(entry.feature))
      .attr("fill", (entry) => isNumber(entry.value) && color ? color(entry.value) : NO_DATA)
      .attr("opacity", (entry) => countrySubset && !countrySubset.has(entry.iso3) ? 0.2 : 1)
      .append("title")
      .text((entry) => {
        const value = isNumber(entry.value) ? formatValue.format(entry.value) : "No data";
        return `${entry.name}: ${value} (${year})`;
      });

    this.renderLegend(color, values);
    this.canvas.setAttribute("aria-label", `Map of ${this.requestedId} in ${year}`);
  },
  renderLegend(color, values) {
    const legend = this.container.querySelector(".map-legend");
    legend.replaceChildren();
    if (color && values.length) {
      for (const swatchColor of PALETTE) {
        const [low, high] = color.invertExtent(swatchColor);
        const label = low === high
          ? formatCompact.format(low)
          : `${formatCompact.format(low)}–${formatCompact.format(high)}`;
        const item = document.createElement("span");
        item.className = "map-legend-item";
        const swatch = document.createElement("i");
        swatch.className = "map-legend-swatch";
        swatch.style.backgroundColor = swatchColor;
        const text = document.createElement("span");
        text.textContent = label;
        item.append(swatch, text);
        legend.append(item);
      }
    }
    const noData = document.createElement("span");
    noData.className = "map-legend-item";
    const noDataSwatch = document.createElement("i");
    noDataSwatch.className = "map-legend-swatch";
    noDataSwatch.style.backgroundColor = NO_DATA;
    const noDataLabel = document.createElement("span");
    noDataLabel.textContent = "No data";
    noData.append(noDataSwatch, noDataLabel);
    legend.append(noData);
  },
  updateReadout(state) {
    const readout = this.container.querySelector(".map-readout");
    const iso3 = state.hover.country;
    if (!iso3) {
      readout.textContent = "Hover over a country for its value.";
      return;
    }
    const country = this.data.countries.countries.find((item) => item.iso3 === iso3);
    const value = this.series.values[iso3]?.[Number(state.ui.selectedYear) - this.series.years[0]];
    readout.textContent = `${country?.name || iso3}: ${isNumber(value) ? formatValue.format(value) : "No data"}`;
  },
};
