import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import { set } from "../state.js";
import { isAvailable } from "../rules.js";

export default {
  id: "treemap",
  title: "Series picker",
  help: "Each tile is an indicator series; tile area reflects the number of countries with data. Color shows its data type. Dimmed tiles do not meet the availability rule.",
  defaultCollapsed: false,
  init(container, store, data) {
    container.innerHTML = `
      <form class="availability-rules" aria-label="Availability rules">
        <div class="year-range">
          <label for="year-from">From</label>
          <input id="year-from" type="number" name="yearFrom" min="1960" max="2024" value="1960">
          <label for="year-to">To</label>
          <input id="year-to" type="number" name="yearTo" min="1960" max="2024" value="2024">
          <button
            class="help-button"
            type="button"
            aria-label="About year range"
            title="Limit the years used to judge data availability. This does not change the years shown in the series."
          >i</button>
        </div>
        <div class="country-control">
          <label for="country-subset">Countries</label>
          <select id="country-subset" name="countrySubset">
            <option value="">All countries</option>
          </select>
          <button
            class="help-button"
            type="button"
            aria-label="About country subset"
            title="Choose a named group, region, or income group. Availability is evaluated only within that set; selecting a geographic region also zooms the map to it."
          >i</button>
        </div>
        <div class="coverage-control">
          <label for="minimum-coverage">Coverage</label>
          <input id="minimum-coverage" type="range" name="minCoverage" min="0" max="100" value="0">
          <output>0%</output>
          <button
            class="help-button"
            type="button"
            aria-label="About coverage"
            title="The minimum share of selected countries that must have at least one value in the chosen year range."
          >i</button>
        </div>
      </form>
      <div class="treemap-meta">
        <p class="panel-status">Choose a series</p>
        <div class="treemap-legend" aria-label="Indicator type legend"></div>
      </div>
      <div class="treemap-canvas" role="group" aria-label="World Bank indicators"></div>
    `;

    const subset = container.querySelector('[name="countrySubset"]');
    for (const [groupName, codes] of Object.entries(data.countries.groups || {})) {
      const option = document.createElement("option");
      option.value = JSON.stringify(codes);
      option.textContent = groupName;
      subset.append(option);
    }

    const regions = [...new Set(data.countries.countries.map((country) => country.region).filter(Boolean))];
    for (const region of regions) {
      const option = document.createElement("option");
      option.value = JSON.stringify(
        data.countries.countries
          .filter((country) => country.region === region)
          .map((country) => country.iso3),
      );
      option.textContent = region;
      subset.append(option);
    }

    const incomes = [...new Set(data.countries.countries.map((country) => country.income).filter(Boolean))];
    for (const income of incomes) {
      const option = document.createElement("option");
      option.value = JSON.stringify(
        data.countries.countries
          .filter((country) => country.income === income)
          .map((country) => country.iso3),
      );
      option.textContent = income;
      subset.append(option);
    }

    const form = container.querySelector(".availability-rules");
    form.querySelectorAll(".help-button").forEach((button) => {
      button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
    });
    form.addEventListener("input", () => {
      const formData = new FormData(form);
      const from = Number(formData.get("yearFrom"));
      const to = Number(formData.get("yearTo"));
      const subsetValue = formData.get("countrySubset");
      const coverage = Number(formData.get("minCoverage")) / 100;

      container.querySelector("output").value = `${Math.round(coverage * 100)}%`;
      store.set({
        rules: {
          yearFrom: Number.isFinite(from) ? from : 1960,
          yearTo: Number.isFinite(to) ? to : 2024,
          countrySubset: subsetValue ? JSON.parse(subsetValue) : null,
          minCoverage: Number.isFinite(coverage) ? coverage : 0,
        },
      });
    });

    this.container = container;
    this.store = store;
    this.data = data;
    this.hoverTimer = null;
    this.hoverCandidate = null;
    this.highlightedId = null;
    this.lastPointerPosition = null;
    this.availability = new Map();
    this.lastSize = { width: 0, height: 0 };

    const canvas = container.querySelector(".treemap-canvas");
    canvas.addEventListener("pointermove", (event) => {
      const tile = event.target.closest?.("g[role='button']");
      if (!tile) {
        if (this.hoverTimer !== null) {
          clearTimeout(this.hoverTimer);
          this.hoverTimer = null;
          this.hoverCandidate = store.state.hover.series;
        }
        return;
      }

      const node = d3.select(tile).datum();
      const indicatorId = node?.data.id;
      if (!indicatorId) {
        return;
      }

      this.lastPointerPosition = { x: event.clientX, y: event.clientY };
      this.setActiveTile(node);
      this.showTooltip(node, event.clientX, event.clientY);

      if (indicatorId === this.hoverCandidate) {
        return;
      }

      this.hoverCandidate = indicatorId;
      clearTimeout(this.hoverTimer);
      this.hoverTimer = setTimeout(() => {
        this.hoverTimer = null;
        set({ hover: { series: indicatorId } });
      }, 70);
    });
    canvas.addEventListener("focusin", (event) => {
      const tile = event.target.closest?.("g[role='button']");
      if (!tile) {
        return;
      }

      const node = d3.select(tile).datum();
      const indicatorId = node?.data.id;
      if (!indicatorId) {
        return;
      }

      this.hoverCandidate = indicatorId;
      const bounds = tile.getBoundingClientRect();
      this.lastPointerPosition = {
        x: bounds.left + bounds.width / 2,
        y: bounds.top + bounds.height / 2,
      };
      this.setActiveTile(node);
      this.showTooltip(node, this.lastPointerPosition.x, this.lastPointerPosition.y);
      clearTimeout(this.hoverTimer);
      this.hoverTimer = setTimeout(() => {
        this.hoverTimer = null;
        set({ hover: { series: indicatorId } });
      }, 70);
    });
    canvas.addEventListener("focusout", (event) => {
      if (canvas.contains(event.relatedTarget) || canvas.matches(":hover")) {
        return;
      }

      clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
      this.hoverCandidate = null;
      this.clearActiveTile();
      this.lastPointerPosition = null;
      this.hideTooltip();
      set({ hover: { series: null } });
    });
    canvas.addEventListener("pointerleave", () => {
      clearTimeout(this.hoverTimer);
      this.hoverTimer = null;
      this.hoverCandidate = null;
      this.clearActiveTile();
      this.lastPointerPosition = null;
      this.hideTooltip();
      set({ hover: { series: null } });
    });

    this.build(container, store, data);

    this.resizeObserver = new ResizeObserver(([entry]) => {
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      if (width !== this.lastSize.width || height !== this.lastSize.height) {
        this.build(container, store, data);
      }
    });
    this.resizeObserver.observe(container.querySelector(".treemap-canvas"));
  },
  build(container, store, data) {
    const canvas = container.querySelector(".treemap-canvas");
    const width = Math.floor(canvas.clientWidth);
    const height = Math.floor(canvas.clientHeight);
    if (!width || !height) {
      return;
    }
    this.highlightedId = null;
    this.lastSize = { width, height };

    const types = ["percent", "currency", "count", "rate", "index", "other"];
    const colors = d3.scaleOrdinal()
      .domain(types)
      .range(["#66c2a5", "#fc8d62", "#d9bd68", "#e78ac3", "#a6d854", "#b8b8b8"]);
    this.colors = colors;

    const legend = container.querySelector(".treemap-legend");
    legend.innerHTML = types.map((type) =>
      `<span><i style="background:${colors(type)}"></i>${type}</span>`
    ).join("");

    this.availability.clear();
    for (const indicator of data.catalog.indicators) {
      this.availability.set(
        indicator.id,
        isAvailable(indicator.idx, store.state.rules, data.coverage, data.countries),
      );
    }

    const rootData = { name: "World Development Indicators", source: "WDI", children: [] };
    const topics = d3.group(data.catalog.indicators, (indicator) => {
      const topic = indicator.topic || "Other";
      return topic.includes(":") ? topic.split(":")[0].trim() : topic;
    });

    for (const [topicName, indicators] of topics) {
      const subtopics = d3.group(indicators, (indicator) => {
        const topic = indicator.topic || "Other";
        const pieces = topic.split(":");
        return pieces.length > 1 ? pieces[1].trim() : "General";
      });
      rootData.children.push({
        name: topicName,
        children: [...subtopics].map(([subtopicName, subIndicators]) => ({
          name: subtopicName,
          children: subIndicators.map((indicator) => ({
            name: indicator.name,
            id: indicator.id,
            value: indicator.nCountries || 1,
            nCountries: indicator.nCountries || 0,
            type: indicator.type,
          })),
        })),
      });
    }

    const root = d3.hierarchy(rootData)
      .sum((node) => node.children ? 0 : node.value)
      .sort((a, b) => b.value - a.value);

    d3.treemap()
      .tile(d3.treemapSquarify)
      .size([width, height])
      .paddingOuter(2)
      .paddingTop(2)
      .paddingInner(1)
      .round(true)(root);

    d3.select(canvas).selectAll("*").remove();
    const svg = d3.select(canvas)
      .append("svg")
      .attr("width", width)
      .attr("height", height)
      .attr("viewBox", `0 0 ${width} ${height}`)
      .attr("role", "presentation");

    const tooltip = document.createElement("div");
    tooltip.className = "treemap-tooltip";
    tooltip.id = "treemap-hover-tooltip";
    tooltip.setAttribute("role", "tooltip");
    tooltip.hidden = true;
    canvas.append(tooltip);
    this.tooltip = tooltip;

    const leaves = root.leaves();
    const selectedId = store.state.selection.series[0] || null;

    const tile = svg.append("g")
      .selectAll("g")
      .data(leaves)
      .join("g")
      .attr("transform", (node) => `translate(${node.x0},${node.y0})`)
      .attr("tabindex", 0)
      .attr("role", "button")
      .attr("aria-label", (node) => {
        const path = node.ancestors()
          .filter((ancestor) => ancestor.depth > 0 && ancestor.depth < node.depth)
          .reverse()
          .map((ancestor) => ancestor.data.name);
        return `${node.data.name}, ${path.join(", ")}, ${node.data.type}`;
      })
      .on("click", (_, node) => {
        set({ selection: { series: [node.data.id], countries: [] } });
      })
      .on("keydown", (event, node) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          set({ selection: { series: [node.data.id], countries: [] } });
        }
      });

    tile.append("rect")
      .attr("width", (node) => node.x1 - node.x0)
      .attr("height", (node) => node.y1 - node.y0)
      .attr("fill", (node) => this.availability.get(node.data.id) ? colors(node.data.type) : "#b8b8b8")
      .attr("opacity", (node) => this.availability.get(node.data.id) ? 1 : 0.28)
      .attr("stroke", (node) => node.data.id === selectedId ? "#111827" : "#fff")
      .attr("stroke-width", (node) => node.data.id === selectedId ? 3 : 0.5);

    this.hierarchyLayer = svg.append("g")
      .attr("class", "treemap-hierarchy-highlights")
      .attr("pointer-events", "none");

    const activeId = this.hoverCandidate || store.state.hover.series;
    const activeNode = leaves.find((node) => node.data.id === activeId);
    if (activeNode) {
      this.setActiveTile(activeNode);
      if (this.lastPointerPosition) {
        this.showTooltip(activeNode, this.lastPointerPosition.x, this.lastPointerPosition.y);
      }
    }
  },
  showTooltip(node, clientX, clientY) {
    const tooltip = this.tooltip;
    if (!tooltip) {
      return;
    }

    const isAvailable = this.availability.get(node.data.id);
    if (
      tooltip.dataset.indicatorId !== node.data.id ||
      tooltip.dataset.available !== String(isAvailable)
    ) {
      tooltip.replaceChildren();
      const heading = document.createElement("div");
      heading.className = "treemap-tooltip-heading";
      const type = document.createElement("span");
      type.className = "treemap-tooltip-type";
      const availability = document.createElement("span");
      availability.className = "treemap-tooltip-availability";
      const name = document.createElement("strong");
      name.className = "treemap-tooltip-name";
      const path = document.createElement("div");
      path.className = "treemap-tooltip-path";
      const coverage = document.createElement("div");
      coverage.className = "treemap-tooltip-coverage";

      const ancestors = node.ancestors()
        .filter((ancestor) => ancestor.depth > 0 && ancestor.depth < node.depth)
        .reverse();
      type.textContent = node.data.type;
      type.style.setProperty("--indicator-color", this.colors(node.data.type));
      availability.textContent = isAvailable ? "Meets coverage rule" : "Below coverage rule";
      availability.classList.toggle("is-unavailable", !isAvailable);
      name.textContent = node.data.name;
      const source = document.createElement("span");
      source.className = "treemap-tooltip-path-source";
      source.textContent = "WDI";
      path.append(source);
      for (const ancestor of ancestors) {
        const separator = document.createElement("span");
        separator.className = "treemap-tooltip-path-separator";
        separator.textContent = "›";
        const directory = document.createElement("span");
        directory.className = ancestor.depth === 1
          ? "treemap-tooltip-directory-topic"
          : "treemap-tooltip-directory-subtopic";
        directory.textContent = ancestor.data.name;
        path.append(separator, directory);
      }
      coverage.textContent = `${node.data.nCountries.toLocaleString()} countries with data`;
      heading.append(type, availability);
      tooltip.append(heading, name, path, coverage);
      tooltip.dataset.indicatorId = node.data.id;
      tooltip.dataset.available = String(isAvailable);
    }

    tooltip.hidden = false;
    const canvasBounds = this.container.querySelector(".treemap-canvas").getBoundingClientRect();
    const leftOfPointer = clientX - canvasBounds.left + 14;
    const topOfPointer = clientY - canvasBounds.top + 14;
    const left = leftOfPointer + tooltip.offsetWidth > canvasBounds.width - 8
      ? clientX - canvasBounds.left - tooltip.offsetWidth - 14
      : leftOfPointer;
    const top = topOfPointer + tooltip.offsetHeight > canvasBounds.height - 8
      ? clientY - canvasBounds.top - tooltip.offsetHeight - 14
      : topOfPointer;
    tooltip.style.left = `${Math.max(8, Math.min(left, canvasBounds.width - tooltip.offsetWidth - 8))}px`;
    tooltip.style.top = `${Math.max(8, Math.min(top, canvasBounds.height - tooltip.offsetHeight - 8))}px`;
  },
  hideTooltip() {
    if (this.tooltip) {
      this.tooltip.hidden = true;
    }
  },
  setActiveTile(node) {
    if (this.highlightedId === node.data.id) {
      return;
    }

    this.highlightedId = node.data.id;
    d3.select(this.container).select(".treemap-canvas svg")
      .selectAll("g[role='button']")
      .classed("is-active-hover", (tile) => tile.data.id === this.highlightedId);
    this.highlightHierarchy(node);
  },
  clearActiveTile() {
    this.highlightedId = null;
    if (this.container) {
      d3.select(this.container).select(".treemap-canvas svg")
        .selectAll("g.is-active-hover")
        .classed("is-active-hover", false);
    }
    this.hierarchyLayer?.selectAll("*").remove();
  },
  highlightHierarchy(node) {
    const ancestors = node.ancestors()
      .filter((ancestor) => ancestor.depth > 0 && ancestor.depth < node.depth)
      .sort((a, b) => a.depth - b.depth);

    this.hierarchyLayer.selectAll("*").remove();
    this.hierarchyLayer.selectAll("rect")
      .data(ancestors)
      .join("rect")
      .attr("class", (ancestor) => ancestor.depth === 1
        ? "treemap-path-outline treemap-path-topic"
        : "treemap-path-outline treemap-path-subtopic")
      .attr("x", (ancestor) => ancestor.x0)
      .attr("y", (ancestor) => ancestor.y0)
      .attr("width", (ancestor) => ancestor.x1 - ancestor.x0)
      .attr("height", (ancestor) => ancestor.y1 - ancestor.y0);
  },
  render(nextState) {
    if (!this.container || !this.container.querySelector("svg")) {
      return;
    }

    if (nextState.rules !== this.lastRules) {
      this.lastRules = nextState.rules;
      for (const indicator of this.data.catalog.indicators) {
        this.availability.set(
          indicator.id,
          isAvailable(indicator.idx, nextState.rules, this.data.coverage, this.data.countries),
        );
      }
    }

    const selectedId = nextState.selection.series[0] || null;
    const tile = d3.select(this.container).select(".treemap-canvas svg")
      .selectAll("g[role='button']");

    tile.classed("is-selected", (node) => node.data.id === selectedId);
    tile.select("rect")
      .attr("fill", (node) => this.availability.get(node.data.id) ? this.colors(node.data.type) : "#b8b8b8")
      .attr("opacity", (node) => this.availability.get(node.data.id) ? 1 : 0.28)
      .attr("stroke", (node) => node.data.id === selectedId ? "#111827" : "#fff")
      .attr("stroke-width", (node) => node.data.id === selectedId ? 3 : 0.5);

    const focusedId = nextState.hover.series || selectedId;
    const focusedIndicator = this.data.catalog.indicators.find((item) => item.id === focusedId);
    this.container.querySelector(".panel-status").textContent = focusedIndicator
      ? `${focusedIndicator.name} (${focusedIndicator.id})`
      : "Choose a series";
  },
};
