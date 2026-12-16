const countryIndicesByPayload = new WeakMap();

export function isAvailable(indicatorIdx, rules, coverage, countries) {
  const firstYear = 1960;
  const lastYear = 2024;
  const nYears = lastYear - firstYear + 1;
  const stride = Math.ceil(nYears / 8);

  const selectedCountries = rules.countrySubset;
  const countrySet = selectedCountries ? new Set(selectedCountries) : null;
  const countryList = countrySet
    ? countries.countries.filter((country) => countrySet.has(country.iso3))
    : countries.countries;

  if (!countryList.length) {
    return false;
  }

  let countryIndices = countryIndicesByPayload.get(countries);
  if (!countryIndices) {
    countryIndices = new Map(
      countries.countries.map((country, index) => [country.iso3, index]),
    );
    countryIndicesByPayload.set(countries, countryIndices);
  }

  const yearFrom = Math.max(firstYear, Number(rules.yearFrom) || firstYear);
  const yearTo = Math.min(lastYear, Number(rules.yearTo) || lastYear);

  if (yearFrom > yearTo) {
    return false;
  }

  let covered = 0;

  for (const country of countryList) {
    const countryIdx = countryIndices.get(country.iso3);
    if (countryIdx === undefined) {
      continue;
    }
    const pairOffset = (indicatorIdx * countries.countries.length + countryIdx) * stride;
    const fromOffset = yearFrom - firstYear;
    const toOffset = yearTo - firstYear;
    const firstByte = Math.floor(fromOffset / 8);
    const lastByte = Math.floor(toOffset / 8);
    let mask = 0;

    for (let bytePos = firstByte; bytePos <= lastByte; bytePos += 1) {
      let byteMask = 0xff;
      if (bytePos === firstByte) {
        byteMask &= 0xff << (fromOffset % 8);
      }
      if (bytePos === lastByte) {
        byteMask &= 0xff >>> (7 - (toOffset % 8));
      }
      mask |= coverage[pairOffset + bytePos] & byteMask;
    }

    if (mask !== 0) {
      covered += 1;
    }
  }

  return covered / countryList.length >= (rules.minCoverage || 0);
}
