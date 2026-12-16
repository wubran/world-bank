export function registerPanels(grid, panelDefinitions, store, data) {
  for (const panelDefinition of panelDefinitions) {
    const shell = document.createElement("details");
    shell.className = `panel panel-${panelDefinition.id}`;
    shell.open = !panelDefinition.defaultCollapsed;

    const summary = document.createElement("summary");
    summary.textContent = panelDefinition.title;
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
