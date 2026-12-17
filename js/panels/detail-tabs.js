import mapPanel from "./map.js";
import summaryPanel from "./summary.js";
import chartPanel from "./chart.js";

const views = [
  { id: "map", title: "Map", help: "Click countries to select or deselect them; select multiple countries to compare their series in the chart.", panel: mapPanel },
  { id: "summary", title: "Summary", help: "Review indicator metadata, coverage, and summary statistics.", panel: summaryPanel },
  { id: "chart", title: "Chart", help: "Compare selected countries over time; optionally show the global median and 25th–75th percentile range.", panel: chartPanel },
];

export default {
  id: "details",
  title: "Series details",
  defaultCollapsed: false,
  init(container, store, data) {
    container.innerHTML = `
      <div class="detail-tabs" role="tablist" aria-label="Series details">
        ${views.map((view, index) => `
          <button
            class="detail-tab"
            id="detail-tab-${view.id}"
            role="tab"
            aria-controls="detail-view-${view.id}"
            aria-selected="${index === 0 ? "true" : "false"}"
            title="${view.help}"
            type="button"
            data-tab="${view.id}"
          >${view.title}</button>
        `).join("")}
      </div>
      ${views.map((view, index) => `
        <section
          class="detail-tab-view"
          id="detail-view-${view.id}"
          role="tabpanel"
          aria-labelledby="detail-tab-${view.id}"
          ${index === 0 ? "" : "hidden"}
        ></section>
      `).join("")}
    `;

    container.addEventListener("pointerleave", () => {
      if (store.state.hover.country) {
        store.set({ hover: { country: null } });
      }
    });
    document.addEventListener("pointermove", (event) => {
      if (!container.contains(event.target) && store.state.hover.country) {
        store.set({ hover: { country: null } });
      }
    });

    for (const view of views) {
      view.panel.init(
        container.querySelector(`#detail-view-${view.id}`),
        store,
        data,
      );
    }

    const activate = (tabId) => {
      store.set({ ui: { activeDetailTab: tabId } });
    };

    const tabs = [...container.querySelectorAll("[data-tab]")];
    tabs.forEach((button) => {
      button.addEventListener("click", () => activate(button.dataset.tab));
    });
    container.addEventListener("keydown", (event) => {
      const currentTab = event.target.closest?.("[data-tab]");
      if (!currentTab) {
        return;
      }

      const currentIndex = tabs.indexOf(currentTab);
      let nextIndex = currentIndex;
      if (event.key === "ArrowRight") {
        nextIndex = (currentIndex + 1) % tabs.length;
      } else if (event.key === "ArrowLeft") {
        nextIndex = (currentIndex + tabs.length - 1) % tabs.length;
      } else if (event.key === "Home") {
        nextIndex = 0;
      } else if (event.key === "End") {
        nextIndex = tabs.length - 1;
      } else {
        return;
      }

      event.preventDefault();
      tabs[nextIndex].focus();
      activate(tabs[nextIndex].dataset.tab);
    });

    this.activate(container, store.state.ui.activeDetailTab || "map");
  },
  activate(container, tabId) {
    const activeId = views.some((view) => view.id === tabId) ? tabId : "map";
    container.querySelectorAll("[data-tab]").forEach((button) => {
      const active = button.dataset.tab === activeId;
      button.setAttribute("aria-selected", String(active));
      button.tabIndex = active ? 0 : -1;
    });
    container.querySelectorAll(".detail-tab-view").forEach((view) => {
      view.hidden = view.id !== `detail-view-${activeId}`;
    });
  },
  render(nextState) {
    for (const view of views) {
      view.panel.render(nextState);
    }

    const container = document.querySelector(".panel-details .panel-body");
    if (container) {
      this.activate(container, nextState.ui.activeDetailTab || "map");
    }
  },
};
