export default {
  id: "rules",
  title: "Availability rules",
  defaultCollapsed: false,
  init(container) {
    container.innerHTML =
      '<p class="panel-status">Default rules use the full time range and all countries.</p>' +
      '<div class="empty-state"><span>Availability controls appear in milestone 5.</span></div>';
  },
  render() {},
};
