export default {
  id: "map",
  title: "Country map",
  defaultCollapsed: false,
  init(container) {
    container.innerHTML =
      '<p class="panel-status">No series selected.</p>' +
      '<div class="empty-state"><span>The choropleth appears in milestone 4.</span></div>';
  },
  render() {},
};
