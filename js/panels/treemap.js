export default {
  id: "treemap",
  title: "Indicator treemap",
  defaultCollapsed: false,
  init(container, store, data) {
    container.innerHTML = `
      <form class="availability-rules" aria-label="Availability rules">
        <label>From
          <input type="number" name="yearFrom" min="1960" max="2024" value="1960">
        </label>
        <label>To
          <input type="number" name="yearTo" min="1960" max="2024" value="2024">
        </label>
        <label>Countries
          <select name="countrySubset">
            <option value="">All countries</option>
          </select>
        </label>
        <label>Minimum coverage
          <input type="range" name="minCoverage" min="0" max="100" value="0">
          <output>0%</output>
        </label>
      </form>
      <p class="panel-status">Indicator treemap is ready for milestone 3.</p>
      <div class="empty-state"><span>Select an indicator after the treemap panel is implemented.</span></div>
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
  },
  render() {},
};
