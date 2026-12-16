export const state = {
  selection: { series: [], countries: [] },
  hover: { series: null, country: null },
  rules: {
    yearFrom: 1960,
    yearTo: 2024,
    countrySubset: null,
    minCoverage: 0,
  },
  ui: {
    collapsed: {},
    selectedYear: null,
    selectedYearManual: false,
  },
};

const listeners = new Set();

export function set(patch) {
  for (const [key, value] of Object.entries(patch)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      state[key] &&
      typeof state[key] === "object"
    ) {
      state[key] = { ...state[key], ...value };
    } else {
      state[key] = value;
    }
  }
  for (const listener of listeners) {
    listener(state);
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
