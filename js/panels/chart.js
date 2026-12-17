import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import { getSeries } from "../data.js";

const COUNTRY_COLORS = [
  "#d95f02",
  "#1b9e77",
  "#e7298a",
  "#66a61e",
  "#a6761d",
  "#666666",
  "#c23b22",
];

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function formatAxisTick(value) {
  if (value !== 0 && Math.abs(value) < 0.001) {
    return d3.format(".2e")(value);
  }
  return new Intl.NumberFormat(undefined, {
    notation: "compact",
    maximumSignificantDigits: 4,
  }).format(value);
}

function measureTickLabels(labels) {
  const context = document.createElement("canvas").getContext("2d");
  const fontSize = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) * 0.75;
  if (!context) {
    return Math.max(...labels.map((label) => label.length * fontSize * 0.62), 0);
  }
  context.font = `${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
  return Math.max(...labels.map((label) => context.measureText(label).width), 0);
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
        <label class="chart-distribution-toggle" hidden>
          <input type="checkbox">
          Show median + 25–75% range
        </label>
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
    this.distributionToggle = container.querySelector(".chart-distribution-toggle");
    this.distributionToggleInput = this.distributionToggle.querySelector("input");
    this.showDistributionWithCountries = false;
    this.distributionToggleInput.addEventListener("change", () => {
      this.showDistributionWithCountries = this.distributionToggleInput.checked;
      this.draw(this.store.state);
    });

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
      this.distributionToggle.hidden = true;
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

    const hoverCountryCode = state.hover.country;
    const selectedCountryCodes = state.selection.countries;
    const countryCodes = hoverCountryCode ? [hoverCountryCode] : selectedCountryCodes;
    const countryMode = countryCodes.length > 0;
    const showDistribution = !countryMode
      || (!hoverCountryCode && this.showDistributionWithCountries);
    this.distributionToggle.hidden = !selectedCountryCodes.length || Boolean(hoverCountryCode);
    this.distributionToggleInput.checked = this.showDistributionWithCountries;
    const yearFrom = Math.max(this.series.years[0], Number(state.rules.yearFrom));
    const yearTo = Math.min(this.series.years[1], Number(state.rules.yearTo));
    const key = `${this.requestedId}|${hoverCountryCode || ""}|${selectedCountryCodes.join(",")}|${yearFrom}|${yearTo}|${width}|${height}|${showDistribution}`;
    if (key === this.drawnKey) {
      return;
    }
    this.drawnKey = key;

    const countrySeries = countryMode
      ? countryCodes.map((iso3) => {
        const country = this.data.countries.countries.find((item) => item.iso3 === iso3);
        const values = this.series.values[iso3];
        const points = [];
        for (let year = yearFrom; year <= yearTo; year += 1) {
          const value = values?.[year - this.series.years[0]];
          points.push({ year, value: isNumber(value) ? value : null });
        }
        return { iso3, name: country?.name || iso3, points };
      }).filter((country) => country.points.some((point) => isNumber(point.value)))
      : [];
    if (countryMode && !countrySeries.length) {
      const emptyMessage = hoverCountryCode
        ? `${this.data.countries.countries.find((item) => item.iso3 === hoverCountryCode)?.name || hoverCountryCode} has no values in this year range.`
        : "The selected countries have no values in this year range.";
      this.container.querySelector(".chart-status").textContent = emptyMessage;
      this.container.querySelector(".chart-legend").replaceChildren();
      showCanvasMessage(this.canvas, emptyMessage);
      return;
    }

    const points = [];
    if (showDistribution) {
      for (let year = yearFrom; year <= yearTo; year += 1) {
        const index = year - this.series.years[0];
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
    }

    const displayedValues = countryMode
      ? countrySeries.flatMap((country) => country.points.map((point) => point.value)).filter(isNumber)
      : [];
    if (showDistribution) {
      displayedValues.push(...points.flatMap((point) => [point.low, point.high]).filter(isNumber));
    }
    const valueExtent = d3.extent(displayedValues);
    if (!isNumber(valueExtent[0]) || !isNumber(valueExtent[1])) {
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

    const indicator = this.data.catalog.indicators.find((item) => item.id === this.requestedId);
    const unit = indicator?.unit && !["count", "index", "rate"].includes(indicator.unit)
      ? indicator.unit
      : "";
    const margin = { top: 14, right: 16, bottom: 32, left: 54 };
    const y = d3.scaleLinear()
      .domain([minimum, maximum])
      .nice()
      .range([height - margin.bottom, margin.top]);
    const yTickLabels = y.ticks(5).map(formatAxisTick);
    margin.left = Math.max(
      margin.left,
      Math.ceil(measureTickLabels(yTickLabels) + (unit ? 38 : 18)),
    );
    const x = d3.scaleLinear()
      .domain([yearFrom, yearTo === yearFrom ? yearFrom + 1 : yearTo])
      .range([margin.left, width - margin.right]);

    this.canvas.replaceChildren();
    const svg = d3.select(this.canvas).selectAll("svg")
      .data([null])
      .join("svg")
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "img")
      .attr("aria-label", countryMode
        ? hoverCountryCode
          ? `${countrySeries[0].name} series over time`
          : `Selected countries series over time (${countrySeries.length})${showDistribution ? ", with global median and interquartile range" : ""}`
        : "Median and interquartile range across countries over time");
    svg.selectAll("*").remove();
    svg.classed("has-country-comparison", countryMode);

    const yAxis = d3.axisLeft(y).ticks(5);
    yAxis.tickFormat(formatAxisTick);
    const gridAxis = d3.axisLeft(y)
      .ticks(5)
      .tickSize(-(width - margin.left - margin.right))
      .tickFormat(() => "");
    svg.append("g")
      .attr("class", "chart-grid")
      .attr("transform", `translate(${margin.left},0)`)
      .call(gridAxis);

    svg.append("g")
      .attr("class", "chart-axis")
      .attr("transform", `translate(0,${height - margin.bottom})`)
      .call(d3.axisBottom(x).ticks(Math.min(7, yearTo - yearFrom + 1)).tickFormat(d3.format("d")));
    svg.append("g")
      .attr("class", "chart-axis")
      .attr("transform", `translate(${margin.left},0)`)
      .call(yAxis);
    if (unit) {
      svg.append("text")
        .attr("class", "chart-axis-label")
        .attr("text-anchor", "middle")
        .attr("transform", `translate(14,${height / 2}) rotate(-90)`)
        .text(unit);
    }

    if (showDistribution) {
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
    }

    if (countryMode) {
      const countryColors = d3.scaleOrdinal()
        .domain(this.data.countries.countries.map((country) => country.iso3).sort())
        .range(COUNTRY_COLORS);
      const line = d3.line()
        .defined((point) => isNumber(point.value))
        .x((point) => x(point.year))
        .y((point) => y(point.value));
      for (const country of countrySeries) {
        country.color = countryColors(country.iso3);
        svg.append("path")
          .datum(country.points)
          .attr("class", "chart-line chart-country-line")
          .style("stroke", country.color)
          .attr("d", line);
      }
      const status = hoverCountryCode
        ? `${countrySeries[0].name}: ${this.requestedId}`
        : `${countrySeries.length} of ${selectedCountryCodes.length} selected countries: ${this.requestedId}`;
      this.container.querySelector(".chart-status").textContent = status;
      this.renderLegend("countries", countrySeries, showDistribution);
    } else {
      this.container.querySelector(".chart-status").textContent =
        `${this.requestedId}: median across countries`;
      this.renderLegend("distribution");
    }
  },
  renderLegend(mode, countries = [], showDistribution = false) {
    const legend = this.container.querySelector(".chart-legend");
    legend.replaceChildren();
    const items = mode === "countries"
      ? countries.map((country) => ({
        keyClass: "chart-key-line",
        label: country.name,
        color: country.color,
      }))
      : [];
    if (mode === "distribution" || showDistribution) {
      items.push(
        { keyClass: "chart-key-line", label: "Median" },
        { keyClass: "chart-key-band", label: "25th–75th percentile" },
      );
    }
    for (const { keyClass, label, color } of items) {
      const item = document.createElement("span");
      item.className = "chart-legend-item";
      const key = document.createElement("i");
      key.className = keyClass;
      if (color) {
        key.style.borderTopColor = color;
      }
      const text = document.createElement("span");
      text.textContent = label;
      item.append(key, text);
      legend.append(item);
    }
  },
};
