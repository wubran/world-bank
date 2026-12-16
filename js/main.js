import * as d3 from "https://cdn.jsdelivr.net/npm/d3@7/+esm";
import { state, set, subscribe } from "./state.js";
import { loadInitialData } from "./data.js";
import { registerPanels } from "./panels/registry.js";
import treemapPanel from "./panels/treemap.js";
import detailTabsPanel from "./panels/detail-tabs.js";

const grid = document.querySelector("#panel-grid");
const status = document.querySelector("#load-status");

const store = {
  state,
  set,
  subscribe,
};

const panelDefinitions = [
  treemapPanel,
  detailTabsPanel,
];

async function start() {
  try {
    const data = await loadInitialData();

    const savedCollapsed = localStorage.getItem("world-bank-panel-state");
    if (savedCollapsed) {
      try {
        set({ ui: { collapsed: JSON.parse(savedCollapsed) } });
      } catch {
        localStorage.removeItem("world-bank-panel-state");
      }
    }

    registerPanels(grid, panelDefinitions, store, data);

    const indicatorCount = data.catalog.indicators.length;
    const countryCount = data.countries.countries.length;
    status.textContent = `${countryCount} countries · ${indicatorCount} indicators`;

    subscribe((nextState) => {
      localStorage.setItem(
        "world-bank-panel-state",
        JSON.stringify(nextState.ui.collapsed),
      );
      for (const panelDefinition of panelDefinitions) {
        panelDefinition.render(nextState);
      }
    });

    for (const panelDefinition of panelDefinitions) {
      panelDefinition.render(state);
    }
  } catch (error) {
    console.error(error);
    status.textContent = "Unable to load data";
    grid.innerHTML =
      '<div class="panel"><div class="panel-body">' +
      `<p role="alert">${error.message}</p></div></div>`;
  }
}

void d3;
start();
