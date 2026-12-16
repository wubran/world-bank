const countryIndicesByPayload = new WeakMap();
const selectedIndicesByRules = new WeakMap();

function getSelectedCountryIndices(rules, countries) {
  let indicesByPayload = selectedIndicesByRules.get(rules);
  if (!indicesByPayload) {
    indicesByPayload = new WeakMap();
    selectedIndicesByRules.set(rules, indicesByPayload);
  }

  let selectedIndices = indicesByPayload.get(countries);
  if (selectedIndices) {
    return selectedIndices;
  }

  let countryIndices = countryIndicesByPayload.get(countries);
  if (!countryIndices) {
    countryIndices = new Map(
      countries.countries.map((country, index) => [country.iso3, index]),
    );
    countryIndicesByPayload.set(countries, countryIndices);
  }

  selectedIndices = rules.countrySubset
    ? [...new Set(rules.countrySubset)]
      .map((iso3) => countryIndices.get(iso3))
      .filter((index) => index !== undefined)
    : countries.countries.map((_, index) => index);
  indicesByPayload.set(countries, selectedIndices);
  return selectedIndices;
}

export function isAvailable(indicatorIdx, rules, coverage, countries) {
  const firstYear = 1960;
  const lastYear = 2024;
  const nYears = lastYear - firstYear + 1;
  const stride = Math.ceil(nYears / 8);
  const countryIndices = getSelectedCountryIndices(rules, countries);
  if (!countryIndices.length) {
    return false;
  }

  const yearFrom = Math.max(firstYear, Number(rules.yearFrom) || firstYear);
  const yearTo = Math.min(lastYear, Number(rules.yearTo) || lastYear);

  if (yearFrom > yearTo) {
    return false;
  }

  const fromOffset = yearFrom - firstYear;
  const toOffset = yearTo - firstYear;
  const firstByte = Math.floor(fromOffset / 8);
  const lastByte = Math.floor(toOffset / 8);
  let firstByteMask = 0xff << (fromOffset % 8);
  let lastByteMask = 0xff >>> (7 - (toOffset % 8));
  if (firstByte === lastByte) {
    firstByteMask &= lastByteMask;
    lastByteMask = firstByteMask;
  }

  let covered = 0;

  for (const countryIdx of countryIndices) {
    const pairOffset = (indicatorIdx * countries.countries.length + countryIdx) * stride;
    let hasValue = false;

    for (let bytePos = firstByte; bytePos <= lastByte; bytePos += 1) {
      const byteMask = bytePos === firstByte
        ? firstByteMask
        : bytePos === lastByte
          ? lastByteMask
          : 0xff;
      if (coverage[pairOffset + bytePos] & byteMask) {
        hasValue = true;
        break;
      }
    }

    if (hasValue) {
      covered += 1;
    }
  }

  return covered / countryIndices.length >= (rules.minCoverage || 0);
}
