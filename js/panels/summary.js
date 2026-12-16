import { getSeries } from "../data.js";

const numberFormat = new Intl.NumberFormat(undefined, {
  maximumSignificantDigits: 5,
});

function median(sortedValues) {
  const middle = Math.floor(sortedValues.length / 2);
  return sortedValues.length % 2
    ? sortedValues[middle]
    : (sortedValues[middle - 1] + sortedValues[middle]) / 2;
}

function formatValue(value) {
  return Number.isFinite(value) ? numberFormat.format(value) : "—";
}

export default {
  id: "summary",
  title: "Series summary",
  defaultCollapsed: false,
  init(container, store, data) {
    container.innerHTML = `
      <p class="panel-status" role="status">Hover over or select an indicator in the treemap.</p>
      <article class="summary-content" hidden>
        <h2 class="summary-name"></h2>
        <p class="summary-identifier"></p>
        <dl class="summary-details"></dl>
      </article>
    `;

    this.container = container;
    this.store = store;
    this.data = data;
    this.requestedId = null;
    this.requestGeneration = 0;
    this.series = null;
    this.renderedKey = "";
  },
  render(state) {
    if (!this.container) {
      return;
    }
    const focusId = state.hover.series || state.selection.series[0] || null;
    const status = this.container.querySelector(".panel-status");
    const content = this.container.querySelector(".summary-content");

    if (!focusId) {
      this.requestGeneration += 1;
      this.requestedId = null;
      this.series = null;
      this.renderedKey = "";
      status.textContent = "Hover over or select an indicator in the treemap.";
      status.hidden = false;
      content.hidden = true;
      return;
    }

    if (this.requestedId !== focusId) {
      this.requestedId = focusId;
      this.series = null;
      const generation = ++this.requestGeneration;
      status.textContent = "Loading series details…";
      status.hidden = false;
      content.hidden = true;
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
        status.textContent = `Unable to load series details: ${error.message}`;
        status.hidden = false;
        content.hidden = true;
      });
      return;
    }

    if (!this.series) {
      return;
    }
    this.renderDetails(state);
  },
  renderDetails(state) {
    const indicator = this.data.catalog.indicators.find((item) => item.id === this.requestedId);
    if (!indicator) {
      this.container.querySelector(".panel-status").textContent = `No catalog metadata for ${this.requestedId}.`;
      return;
    }

    const yearFrom = Math.max(this.series.years[0], Number(state.rules.yearFrom));
    const yearTo = Math.min(this.series.years[1], Number(state.rules.yearTo));
    const validRange = yearFrom <= yearTo;
    const selectedYear = Number(state.ui.selectedYear ?? indicator.lastYear);
    const hasSelectedYear = validRange && selectedYear >= yearFrom && selectedYear <= yearTo;
    const renderKey = `${indicator.id}|${selectedYear}|${validRange}`;
    if (renderKey === this.renderedKey) {
      return;
    }
    this.renderedKey = renderKey;
    const yearIndex = selectedYear - this.series.years[0];
    const values = hasSelectedYear ? Object.values(this.series.values)
      .map((countryValues) => countryValues[yearIndex])
      .filter((value) => typeof value === "number" && Number.isFinite(value))
      .sort((a, b) => a - b) : [];
    const facts = [
      ["Topic", indicator.topic],
      ["Source", indicator.source],
      ["Unit", indicator.unit || "Not specified"],
      ["Data type", indicator.type],
      ["Countries with data", indicator.nCountries],
      ["Available years", `${indicator.firstYear ?? "—"}–${indicator.lastYear ?? "—"}`],
      [validRange ? `Values in ${selectedYear}` : "Values", validRange ? values.length : "No valid year range"],
      [`Minimum in ${selectedYear}`, values.length ? formatValue(values[0]) : "No data"],
      [`Median in ${selectedYear}`, values.length ? formatValue(median(values)) : "No data"],
      [`Maximum in ${selectedYear}`, values.length ? formatValue(values[values.length - 1]) : "No data"],
      ["Definition", indicator.definition || "Not provided"],
      ["Citation", indicator.citation || "Not provided"],
    ];

    const status = this.container.querySelector(".panel-status");
    status.hidden = true;
    const content = this.container.querySelector(".summary-content");
    content.hidden = false;
    content.querySelector(".summary-name").textContent = indicator.name;
    content.querySelector(".summary-identifier").textContent = indicator.id;

    const details = content.querySelector(".summary-details");
    details.replaceChildren();
    for (const [label, value] of facts) {
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      description.textContent = value === undefined || value === null
        ? "—"
        : String(value);
      details.append(term, description);
    }
  },
};
