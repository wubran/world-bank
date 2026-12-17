import { getSeries } from "../data.js";

function formatAccessDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.valueOf())
    ? value
    : new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "long",
      day: "numeric",
      timeZone: "UTC",
    }).format(date);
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
        <details class="summary-country-list">
          <summary class="summary-country-heading"></summary>
          <div class="summary-country-table-wrap">
            <table class="summary-country-table">
              <thead>
                <tr><th scope="col">Country</th><th scope="col">Code</th><th scope="col">Years with data</th></tr>
              </thead>
              <tbody></tbody>
            </table>
          </div>
        </details>
      </article>
    `;

    this.container = container;
    this.store = store;
    this.data = data;
    this.requestedId = null;
    this.requestGeneration = 0;
    this.series = null;
    this.renderedKey = "";
    this.renderedCountryRange = "";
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
    const renderKey = `${indicator.id}|${yearFrom}|${yearTo}|${validRange}`;
    if (renderKey === this.renderedKey) {
      return;
    }
    this.renderedKey = renderKey;
    const facts = [
      ["Topic", indicator.topic],
      ["Source", indicator.source],
      ["Unit", indicator.unit || "Not specified"],
      ["Data type", indicator.type],
      ["Countries with data", indicator.nCountries],
      ["Available years", `${indicator.firstYear ?? "—"}–${indicator.lastYear ?? "—"}`],
      ["Definition", indicator.definition || "Not provided"],
      ["Citation", indicator.citation || "Not provided"],
      ["Source accessed", this.data.catalog.accessed
        ? formatAccessDate(this.data.catalog.accessed)
        : "Not recorded"],
      {
        label: "Source data",
        href: `https://api.worldbank.org/v2/en/indicator/${encodeURIComponent(indicator.id)}?downloadformat=csv`,
        value: "Download series CSV (ZIP)",
      },
    ];

    const status = this.container.querySelector(".panel-status");
    status.hidden = true;
    const content = this.container.querySelector(".summary-content");
    content.hidden = false;
    content.querySelector(".summary-name").textContent = indicator.name;
    content.querySelector(".summary-identifier").textContent = indicator.id;

    const details = content.querySelector(".summary-details");
    details.replaceChildren();
    for (const fact of facts) {
      const { label, value, href } = Array.isArray(fact)
        ? { label: fact[0], value: fact[1], href: null }
        : fact;
      const term = document.createElement("dt");
      term.textContent = label;
      const description = document.createElement("dd");
      if (href) {
        const link = document.createElement("a");
        link.href = href;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = value;
        description.append(link);
      } else {
        description.textContent = value === undefined || value === null
          ? "—"
          : String(value);
      }
      details.append(term, description);
    }

    const countryRangeKey = `${indicator.id}|${yearFrom}|${yearTo}|${validRange}`;
    if (countryRangeKey !== this.renderedCountryRange) {
      this.renderedCountryRange = countryRangeKey;
      this.renderCountryList(yearFrom, yearTo, validRange);
    }
  },
  renderCountryList(yearFrom, yearTo, validRange) {
    const details = this.container.querySelector(".summary-country-list");
    const heading = details.querySelector(".summary-country-heading");
    const tbody = details.querySelector("tbody");
    const entries = [];
    if (validRange) {
      const firstIndex = Math.max(0, Math.ceil(yearFrom) - this.series.years[0]);
      const lastIndex = Math.min(
        this.series.years[1] - this.series.years[0],
        Math.floor(yearTo) - this.series.years[0],
      );
      for (const country of this.data.countries.countries) {
        const values = this.series.values[country.iso3];
        if (!values) {
          continue;
        }

        let yearsWithData = 0;
        for (let index = firstIndex; index <= lastIndex; index += 1) {
          if (Number.isFinite(values[index])) {
            yearsWithData += 1;
          }
        }
        if (yearsWithData) {
          entries.push({ ...country, yearsWithData });
        }
      }
      entries.sort((a, b) => a.name.localeCompare(b.name));
    }

    heading.textContent = validRange
      ? `Countries with data, ${Math.ceil(yearFrom)}–${Math.floor(yearTo)} (${entries.length})`
      : "Countries with data — choose a valid year range";
    tbody.replaceChildren();
    if (!entries.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 3;
      cell.textContent = validRange ? "No countries have data in this range." : "No valid year range selected.";
      row.append(cell);
      tbody.append(row);
      return;
    }

    for (const country of entries) {
      const row = document.createElement("tr");
      for (const value of [country.name, country.iso3, country.yearsWithData]) {
        const cell = document.createElement("td");
        cell.textContent = String(value);
        row.append(cell);
      }
      tbody.append(row);
    }
  },
};
