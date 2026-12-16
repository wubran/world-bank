export default {
  id: "chart",
  title: "Time chart",
  defaultCollapsed: false,
  init(container) {
    container.innerHTML =
      '<p class="panel-status">No series selected.</p>' +
      '<div class="empty-state"><span>The global distribution chart appears in milestone 4.</span></div>';
  },
  render() {},
};
