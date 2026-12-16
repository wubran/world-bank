export function registerPanels(grid, panelDefinitions, store, data) {
  for (const panelDefinition of panelDefinitions) {
    const shell = document.createElement("details");
    shell.className = `panel panel-${panelDefinition.id}`;
    shell.open = !panelDefinition.defaultCollapsed;

    const summary = document.createElement("summary");
    const title = document.createElement("span");
    title.className = "panel-title";
    title.textContent = panelDefinition.title;
    summary.append(title);
    if (panelDefinition.help) {
      const help = document.createElement("span");
      help.className = "help-button panel-help";
      help.textContent = "i";
      help.tabIndex = 0;
      help.setAttribute("role", "img");
      help.setAttribute("aria-label", `About ${panelDefinition.title}`);
      help.title = panelDefinition.help;
      help.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
      help.addEventListener("keydown", (event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          event.stopPropagation();
        }
      });
      summary.append(help);
    }
    shell.append(summary);

    const body = document.createElement("div");
    body.className = "panel-body";
    shell.append(body);
    grid.append(shell);

    const savedCollapsed = store.state.ui.collapsed[panelDefinition.id];
    if (savedCollapsed !== undefined) {
      shell.open = !savedCollapsed;
    }

    shell.addEventListener("toggle", () => {
      const collapsed = !shell.open;
      store.set({
        ui: {
          collapsed: {
            ...store.state.ui.collapsed,
            [panelDefinition.id]: collapsed,
          },
        },
      });
    });

    panelDefinition.init(body, store, data);
  }
}
