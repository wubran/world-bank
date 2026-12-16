const jsonCache = new Map();
const seriesCache = new Map();

async function fetchJson(url) {
  if (!jsonCache.has(url)) {
    jsonCache.set(url, fetch(url).then((response) => {
      if (!response.ok) {
        throw new Error(`Could not load ${url}: ${response.status}`);
      }
      return response.json();
    }));
  }
  return jsonCache.get(url);
}

export async function loadInitialData() {
  const [catalog, countries, coverageBuffer, geojson] = await Promise.all([
    fetchJson("data/catalog.json"),
    fetchJson("data/countries.json"),
    fetch("data/coverage.bin").then((response) => {
      if (!response.ok) {
        throw new Error(`Could not load data/coverage.bin: ${response.status}`);
      }
      return response.arrayBuffer();
    }),
    fetchJson("data/world.geojson"),
  ]);

  return {
    catalog,
    countries,
    coverage: new Uint8Array(coverageBuffer),
    geojson,
  };
}

export function getSeries(id) {
  if (!id) {
    return Promise.resolve(null);
  }
  if (!seriesCache.has(id)) {
    seriesCache.set(id, fetchJson(`data/series/${encodeURIComponent(id)}.json`));
  }
  return seriesCache.get(id);
}
