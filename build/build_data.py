"""
World Bank static data generator.

Coverage layout:
coverage.bin is row-major [indicator][country][year].
Each indicator/country pair receives ceil(number_of_years / 8) bytes.
Within a pair, year 0 uses bit 0 of the first byte, year 7 uses bit 7,
and so on. Indicator and country offsets are fixed for all generated files.
The browser data module documents the same layout.

Regenerates data/ idempotently using only the Python standard library.
"""

from __future__ import annotations

import csv
import io
import json
import math
import re
import shutil
import sys
import urllib.request
import zipfile
from datetime import date
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SERIES_DIR = DATA_DIR / "series"
BUILD_DIR = ROOT / "build"

WDI_URL = "https://databankfiles.worldbank.org/public/ddpext_download/WDI_CSV.zip"
GEOJSON_URL = (
    "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/"
    "master/geojson/ne_110m_admin_0_countries.geojson"
)

YEARS = list(range(1960, 2025))
YEAR_SET = set(YEARS)
VALID_ID = re.compile(r"^[A-Z0-9._]+$")


def download(url: str, destination: Path) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    print(f"Downloading {url}")
    with urllib.request.urlopen(url, timeout=120) as response:
        with destination.open("wb") as output:
            shutil.copyfileobj(response, output)


def clean_float(value: str | None) -> float | None:
    if value is None:
        return None
    text = value.strip()
    if not text or text == "..":
        return None
    try:
        number = float(text)
    except ValueError:
        return None
    return number if math.isfinite(number) else None


def classify(name: str, indicator_id: str, overrides: dict) -> tuple[str, str]:
    if indicator_id in overrides:
        override = overrides[indicator_id]
        if isinstance(override, dict):
            return override.get("type", "other"), override.get("unit", "")
        if isinstance(override, str):
            return override, ""

    lowered = name.lower()
    if "% of" in lowered or "% change" in lowered or "percent" in lowered:
        return "percent", "%"
    if "(current us$)" in lowered or "(constant us$)" in lowered:
        return "currency", "US$"
    if "per 1,000" in lowered or "per 100" in lowered or "per capita" in lowered:
        return "rate", "rate"
    if "index" in lowered or "ratio" in lowered or "score" in lowered:
        return "index", "index"
    if "(number)" in lowered or "number " in lowered or "total" in lowered:
        return "count", "count"
    if "population" in lowered or "people" in lowered or "birth" in lowered:
        return "count", "people"
    if "rate" in lowered:
        return "rate", "rate"
    return "other", ""


def load_countries(wdi_zip: zipfile.ZipFile) -> list[dict]:
    with wdi_zip.open("WDICountry.csv") as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        reader = csv.DictReader(text)
        countries = []
        for row in reader:
            iso3 = (row.get("Country Code") or "").strip()
            region = (row.get("Region") or "").strip()
            if not iso3 or not region:
                continue
            countries.append({
                "iso3": iso3,
                "name": (row.get("Short Name") or row.get("Table Name") or "").strip(),
                "region": region,
                "income": (row.get("Income Group") or "").strip(),
            })
    return countries


def load_metadata(wdi_zip: zipfile.ZipFile, overrides: dict) -> list[dict]:
    indicators = []
    seen = set()
    with wdi_zip.open("WDISeries.csv") as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        reader = csv.DictReader(text)
        for row in reader:
            indicator_id = (row.get("Series Code") or "").strip()
            if not indicator_id or indicator_id in seen or not VALID_ID.match(indicator_id):
                continue
            name = (row.get("Indicator Name") or "").strip()
            topic = (row.get("Topic") or "Other").strip() or "Other"
            indicator_type, unit = classify(name, indicator_id, overrides)
            indicators.append({
                "id": indicator_id,
                "source": "WDI",
                "topic": topic,
                "name": name,
                "unit": unit,
                "type": indicator_type,
                "definition": (row.get("Long definition") or "").strip(),
                "citation": (row.get("Source") or "World Bank, World Development Indicators").strip(),
            })
            seen.add(indicator_id)

    indicators.sort(key=lambda item: item["id"])
    for idx, indicator in enumerate(indicators):
        indicator["idx"] = idx
    return indicators


def round_value(value: float) -> float:
    if value == 0:
        return 0.0
    if abs(value) >= 1e12:
        return round(value, 0)
    if abs(value) >= 1e6:
        return round(value, 3)
    if abs(value) >= 1:
        return round(value, 6)
    return round(value, 8)


def process_series(
    wdi_zip: zipfile.ZipFile,
    countries: list[dict],
    indicators: list[dict],
) -> tuple[bytearray, dict[str, dict]]:
    country_index = {country["iso3"]: index for index, country in enumerate(countries)}
    indicator_index = {indicator["id"]: indicator["idx"] for indicator in indicators}
    stride = math.ceil(len(YEARS) / 8)
    coverage = bytearray(len(indicators) * len(countries) * stride)
    stats = {
        indicator["id"]: {"nCountries": 0, "firstYear": None, "lastYear": None}
        for indicator in indicators
    }

    with wdi_zip.open("WDICSV.csv") as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        reader = csv.DictReader(text)
        for row in reader:
            country_code = (row.get("Country Code") or "").strip()
            indicator_id = (row.get("Indicator Code") or "").strip()
            if country_code not in country_index or indicator_id not in indicator_index:
                continue

            country_pos = country_index[country_code]
            indicator_pos = indicator_index[indicator_id]
            values = []
            for year in YEARS:
                value = clean_float(row.get(str(year)))
                values.append(round_value(value) if value is not None else None)

            if not any(value is not None for value in values):
                continue

            series_key = (indicator_pos * len(countries) + country_pos)
            base_offset = series_key * stride
            for year_pos, value in enumerate(values):
                if value is not None:
                    coverage[base_offset + year_pos // 8] |= 1 << (year_pos % 8)

            country_stats = stats[indicator_id]
            present_positions = [index for index, value in enumerate(values) if value is not None]
            if present_positions:
                country_stats["nCountries"] += 1
                first_year = YEARS[present_positions[0]]
                last_year = YEARS[present_positions[-1]]
                if country_stats["firstYear"] is None:
                    country_stats["firstYear"] = first_year
                    country_stats["lastYear"] = last_year
                else:
                    country_stats["firstYear"] = min(country_stats["firstYear"], first_year)
                    country_stats["lastYear"] = max(country_stats["lastYear"], last_year)


    # The second pass is required because the WDI CSV is in country-major rows.
    # Reopen it and group sparse values into one JSON file per indicator.
    series_rows: dict[str, dict[str, list[float | None]]] = {
        indicator["id"]: {} for indicator in indicators
    }
    with wdi_zip.open("WDICSV.csv") as raw:
        text = io.TextIOWrapper(raw, encoding="utf-8-sig", newline="")
        reader = csv.DictReader(text)
        for row in reader:
            country_code = (row.get("Country Code") or "").strip()
            indicator_id = (row.get("Indicator Code") or "").strip()
            if country_code not in country_index or indicator_id not in indicator_index:
                continue
            values = [
                round_value(value)
                if (value := clean_float(row.get(str(year)))) is not None
                else None
                for year in YEARS
            ]
            if any(value is not None for value in values):
                series_rows[indicator_id][country_code] = values

    for indicator in indicators:
        indicator_id = indicator["id"]
        payload = {
            "id": indicator_id,
            "source": "WDI",
            "years": [YEARS[0], YEARS[-1]],
            "values": series_rows[indicator_id],
        }
        (SERIES_DIR / f"{indicator_id}.json").write_text(
            json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
            encoding="utf-8",
        )

    return coverage, stats


def load_geojson() -> dict:
    path = DATA_DIR / "world.geojson"
    if not path.exists():
        download(GEOJSON_URL, DATA_DIR / "_world.geojson")
        source_path = DATA_DIR / "_world.geojson"
    else:
        source_path = path
    with source_path.open("r", encoding="utf-8") as handle:
        geo = json.load(handle)
    if source_path.name == "_world.geojson":
        source_path.unlink()
    return geo


def prepare_geojson(geo: dict, countries: list[dict]) -> tuple[dict, list[str]]:
    country_codes = {country["iso3"] for country in countries}
    name_patches = {
        "France": "FRA",
        "Norway": "NOR",
        "Kosovo": "XKX",
        "Somaliland": "SOL",
    }
    allowed_map_exceptions = {
        "Antarctica",
        "Falkland Islands / Malvinas",
        "French Southern and Antarctic Lands",
        "Northern Cyprus",
        "Somaliland",
        "Taiwan",
        "Western Sahara",
    }
    stripped_features = []
    unmatched = []

    for feature in geo.get("features", []):
        props = feature.get("properties", {})
        name = props.get("NAME_LONG") or props.get("NAME") or ""
        candidates = [
            props.get("ISO_A3_EH"),
            props.get("ADM0_A3"),
            props.get("ISO_A3"),
        ]
        iso3 = name_patches.get(name)
        if iso3 is None:
            iso3 = next(
                (
                    candidate.strip()
                    for candidate in candidates
                    if candidate
                    and candidate.strip() not in {"-99", "-1"}
                    and candidate.strip() in country_codes
                ),
                None,
            )
        if iso3 not in country_codes:
            if name not in allowed_map_exceptions:
                unmatched.append(name)
            continue
        stripped_features.append({
            "type": "Feature",
            "properties": {"iso3": iso3, "name": name},
            "geometry": feature.get("geometry"),
        })

    return {
        "type": "FeatureCollection",
        "features": stripped_features,
    }, sorted(set(unmatched))


def reset_outputs() -> None:
    if DATA_DIR.exists():
        shutil.rmtree(DATA_DIR)
    DATA_DIR.mkdir(parents=True)
    SERIES_DIR.mkdir(parents=True)


def main() -> int:
    overrides_path = BUILD_DIR / "type_overrides.json"
    overrides = json.loads(overrides_path.read_text(encoding="utf-8")) if overrides_path.exists() else {}

    reset_outputs()

    wdi_path = ROOT / "_WDI_CSV.zip"
    if not wdi_path.exists():
        download(WDI_URL, wdi_path)

    print("Reading WDI metadata...")
    with zipfile.ZipFile(wdi_path) as wdi_zip:
        countries = load_countries(wdi_zip)
        indicators = load_metadata(wdi_zip, overrides)
        coverage, stats = process_series(wdi_zip, countries, indicators)

    (DATA_DIR / "coverage.bin").write_bytes(coverage)

    for indicator in indicators:
        indicator.update(stats[indicator["id"]])

    catalog = {
        "years": [YEARS[0], YEARS[-1]],
        "accessed": date.today().isoformat(),
        "indicators": indicators,
    }
    (DATA_DIR / "catalog.json").write_text(
        json.dumps(catalog, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    country_groups_path = BUILD_DIR / "country_groups.json"
    groups = (
        json.loads(country_groups_path.read_text(encoding="utf-8"))
        if country_groups_path.exists()
        else {}
    )
    country_payload = {
        "countries": countries,
        "groups": groups,
        "source": "WDI",
    }
    (DATA_DIR / "countries.json").write_text(
        json.dumps(country_payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    geo_path = DATA_DIR / "_world.geojson"
    download(GEOJSON_URL, geo_path)
    with geo_path.open("r", encoding="utf-8") as handle:
        raw_geo = json.load(handle)
    geo_path.unlink()
    prepared_geo, unmatched = prepare_geojson(raw_geo, countries)
    (DATA_DIR / "world.geojson").write_text(
        json.dumps(prepared_geo, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    type_counts: dict[str, int] = {}
    other_names = []
    for indicator in indicators:
        indicator_type = indicator["type"]
        type_counts[indicator_type] = type_counts.get(indicator_type, 0) + 1
        if indicator_type == "other":
            other_names.append(indicator["name"])

    total_size = sum(path.stat().st_size for path in DATA_DIR.rglob("*") if path.is_file())
    print("\nValidation report")
    print(f"Countries: {len(countries)}")
    print(f"Indicators: {len(indicators)}")
    print(f"Coverage: {len(coverage)} bytes")
    print("Types:", ", ".join(f"{key}={value}" for key, value in sorted(type_counts.items())))
    print(f"Other indicators: {len(other_names)}")
    if other_names:
        print("Other examples:")
        for name in other_names[:40]:
            print(f"  - {name}")
    print(f"Unmatched map features: {len(unmatched)}")
    for name in unmatched:
        print(f"  - {name}")
    print(f"Total data size: {total_size / 1024 / 1024:.2f} MB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
