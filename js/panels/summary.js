export default {
  id: "summary",
  title: "Series summary",
  defaultCollapsed: false,
  init(container) {
    container.innerHTML =
      '<p class="panel-status">No series selected.</p>' +
      '<div class="empty-state"><span>Series metadata and statistics appear in milestone 4.</span></div>';
  },
  render() {},
};
