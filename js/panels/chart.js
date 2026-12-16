import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import { getSeries } from "../data.js";

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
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
  id: "chart",
  title: "Time chart",
  defaultCollapsed: false,
  init(container, store, data) {
    container.innerHTML = `
      <div class="chart-toolbar">
        <span class="chart-status" role="status">Hover over or select an indicator in the treemap.</span>
        <div class="chart-legend"></div>
      </div>
      <div class="chart-canvas" role="img" aria-label="Indicator values over time">
        <div class="empty-state"><span>Select an indicator to view its history.</span></div>
      </div>
    `;

    this.container = container;
    this.store = store;
    this.data = data;
    this.requestedId = null;
    this.requestGeneration = 0;
    this.series = null;
    this.drawnKey = "";
    this.canvas = container.querySelector(".chart-canvas");

    this.resizeObserver = new ResizeObserver(() => this.render(this.store.state));
    this.resizeObserver.observe(this.canvas);
  },
  render(state) {
    if (!this.container) {
      return;
    }
    const focusId = state.hover.series || state.selection.series[0] || null;
    const status = this.container.querySelector(".chart-status");

    if (!focusId) {
      this.requestGeneration += 1;
      this.requestedId = null;
      this.series = null;
      this.drawnKey = "";
      status.textContent = "Hover over or select an indicator in the treemap.";
      this.container.querySelector(".chart-legend").replaceChildren();
      this.canvas.innerHTML = '<div class="empty-state"><span>Select an indicator to view its history.</span></div>';
      return;
    }

    if (this.requestedId !== focusId) {
      this.requestedId = focusId;
      this.series = null;
      this.drawnKey = "";
      const generation = ++this.requestGeneration;
      status.textContent = "Loading series…";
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
        status.textContent = `Unable to load series: ${error.message}`;
        showCanvasMessage(this.canvas, `Unable to load series: ${error.message}`, "alert");
      });
      return;
    }

    if (!this.series) {
      return;
    }
    this.draw(state);
  },
  draw(state) {
    const width = Math.floor(this.canvas.clientWidth);
    const height = Math.floor(this.canvas.clientHeight);
    if (width < 240 || height < 180) {
      return;
    }

    const countryCode = state.hover.country;
    const yearFrom = Math.max(this.series.years[0], Number(state.rules.yearFrom));
    const yearTo = Math.min(this.series.years[1], Number(state.rules.yearTo));
    const key = `${this.requestedId}|${countryCode || "*"}|${yearFrom}|${yearTo}|${width}|${height}`;
    if (key === this.drawnKey) {
      return;
    }
    this.drawnKey = key;

    const country = countryCode
      ? this.data.countries.countries.find((item) => item.iso3 === countryCode)
      : null;
    const specificValues = countryCode ? this.series.values[countryCode] : null;
    if (countryCode && (!specificValues || !specificValues.some(isNumber))) {
      this.container.querySelector(".chart-status").textContent =
        `${country?.name || countryCode} has no values for this indicator.`;
      this.container.querySelector(".chart-legend").replaceChildren();
      this.canvas.innerHTML = '<div class="empty-state"><span>No values are available for this country.</span></div>';
      return;
    }

    const points = [];
    for (let year = yearFrom; year <= yearTo; year += 1) {
      const index = year - this.series.years[0];
      if (countryCode) {
        const value = specificValues[index];
        points.push({ year, value: isNumber(value) ? value : null });
        continue;
      }

      const values = Object.values(this.series.values)
        .map((countryValues) => countryValues[index])
        .filter(isNumber)
        .sort((a, b) => a - b);
      if (!values.length) {
        points.push({ year, low: null, median: null, high: null });
        continue;
      }
      points.push({
        year,
        low: d3.quantileSorted(values, 0.25),
        median: d3.quantileSorted(values, 0.5),
        high: d3.quantileSorted(values, 0.75),
      });
    }

    const valueExtent = countryCode
      ? d3.extent(points, (point) => point.value).filter(isNumber)
      : d3.extent(points.flatMap((point) => [point.low, point.high]).filter(isNumber));
    if (!valueExtent.length) {
      this.container.querySelector(".chart-status").textContent = "No values are available in this year range.";
      this.container.querySelector(".chart-legend").replaceChildren();
      this.canvas.innerHTML = '<div class="empty-state"><span>No values are available in this year range.</span></div>';
      return;
    }

    let [minimum, maximum] = valueExtent;
    if (minimum === maximum) {
      const padding = Math.abs(minimum) * 0.05 || 1;
      minimum -= padding;
      maximum += padding;
    } else {
      const padding = (maximum - minimum) * 0.06;
      minimum -= padding;
      maximum += padding;
    }

    const margin = { top: 14, right: 16, bottom: 32, left: 54 };
    const x = d3.scaleLinear()
      .domain([yearFrom, yearTo === yearFrom ? yearFrom + 1 : yearTo])
      .range([margin.left, width - margin.right]);
    const y = d3.scaleLinear()
      .domain([minimum, maximum])
      .nice()
      .range([height - margin.bottom, margin.top]);

    this.canvas.replaceChildren();
    const svg = d3.select(this.canvas).selectAll("svg")
      .data([null])
      .join("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", countryCode
        ? `${country?.name || countryCode} series over time`
        : "Median and interquartile range across countries over time");
    svg.selectAll("*").remove();

    const yAxis = d3.axisLeft(y).ticks(5);
    svg.append("g")
      .attr("class", "chart-grid")
      .attr("transform", `translate(${margin.left},0)`)
      .call(yAxis.tickSize(-(width - margin.left - margin.right)).tickFormat(() => ""));

    svg.append("g")
      .attr("class", "chart-axis")
      .attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(Math.min(7, yearTo - yearFrom + 1)).tickFormat(d3.format("d")));
    svg.append("g")
      .attr("class", "chart-axis")
      .attr("transform", `translate(${margin.left},0)`)
      .call(yAxis);

    if (countryCode) {
      const line = d3.line()
        .defined((point) => isNumber(point.value))
        .x((point) => x(point.year))
        .y((point) => y(point.value));
      svg.append("path")
        .datum(points)
        .attr("class", "chart-line")
        .attr("d", line);
      this.container.querySelector(".chart-status").textContent =
        `${country?.name || countryCode}: ${this.requestedId}`;
      this.renderLegend("country");
    } else {
      const area = d3.area()
        .defined((point) => isNumber(point.low) && isNumber(point.high))
        .x((point) => x(point.year))
        .y0((point) => y(point.low))
        .y1((point) => y(point.high));
      const line = d3.line()
        .defined((point) => isNumber(point.median))
        .x((point) => x(point.year))
        .y((point) => y(point.median));
      svg.append("path")
        .datum(points)
        .attr("class", "chart-area")
        .attr("d", area);
      svg.append("path")
        .datum(points)
        .attr("class", "chart-line")
        .attr("d", line);
      this.container.querySelector(".chart-status").textContent =
        `${this.requestedId}: median across countries`;
      this.renderLegend("distribution");
    }
  },
  renderLegend(mode) {
    const legend = this.container.querySelector(".chart-legend");
    legend.replaceChildren();
    const items = mode === "country"
      ? [["chart-key-line", "Country value"]]
      : [["chart-key-line", "Median"], ["chart-key-band", "25th–75th percentile"]];
    for (const [keyClass, label] of items) {
      const item = document.createElement("span");
      item.className = "chart-legend-item";
      const key = document.createElement("i");
      key.className = keyClass;
      const text = document.createElement("span");
      text.textContent = label;
      item.append(key, text);
      legend.append(item);
    }
  },
};
