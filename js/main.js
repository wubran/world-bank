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

    let savedCollapsed = null;
    try {
      savedCollapsed = localStorage.getItem("world-bank-panel-state");
    } catch (error) {
      console.error("Could not read saved panel state.", error);
    }
    if (savedCollapsed) {
      try {
        const collapsed = JSON.parse(savedCollapsed);
        const panelIds = new Set(panelDefinitions.map((panelDefinition) => panelDefinition.id));
        if (
          !collapsed ||
          typeof collapsed !== "object" ||
          Array.isArray(collapsed) ||
          Object.entries(collapsed).some(
            ([id, value]) => !panelIds.has(id) || typeof value !== "boolean",
          )
        ) {
          throw new TypeError("Saved panel state has an invalid shape.");
        }
        set({ ui: { collapsed } });
      } catch (error) {
        console.warn("Ignoring invalid saved panel state.", error);
        try {
          localStorage.removeItem("world-bank-panel-state");
        } catch (storageError) {
          console.error("Could not remove invalid saved panel state.", storageError);
        }
      }
    }

    registerPanels(grid, panelDefinitions, store, data);

    const indicatorCount = data.catalog.indicators.length;
    const countryCount = data.countries.countries.length;
    status.textContent = `${countryCount} countries · ${indicatorCount} indicators`;

    let persistedCollapsed = JSON.stringify(state.ui.collapsed);
    subscribe((nextState) => {
      const collapsed = JSON.stringify(nextState.ui.collapsed);
      if (collapsed !== persistedCollapsed) {
        try {
          localStorage.setItem("world-bank-panel-state", collapsed);
          persistedCollapsed = collapsed;
        } catch (error) {
          console.error("Could not save panel state.", error);
        }
      }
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
    const errorPanel = document.createElement("div");
    errorPanel.className = "panel";
    const body = document.createElement("div");
    body.className = "panel-body";
    const message = document.createElement("p");
    message.setAttribute("role", "alert");
    message.textContent = error instanceof Error ? error.message : String(error);
    body.append(message);
    errorPanel.append(body);
    grid.replaceChildren(errorPanel);
  }
}

start();
