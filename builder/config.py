"""Loading and validating region files and the pinned sources file."""

from __future__ import annotations

import re
import tomllib
from dataclasses import dataclass, field
from pathlib import Path


class ConfigError(ValueError):
    """A region or sources file is missing something or makes no sense."""


_ID = re.compile(r"^[a-z0-9][a-z0-9_-]*$")
_TAG = re.compile(r"^[A-Za-z0-9_:.-]+=[A-Za-z0-9_:.;-]+$")
_COLOR = re.compile(r"^#[0-9a-fA-F]{6}$")
_SAFE_FILE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]*$")


@dataclass(frozen=True)
class MapSpec:
    bbox: tuple[float, float, float, float]
    maxzoom: int
    center: tuple[float, float]
    zoom: float


@dataclass(frozen=True)
class PoiSpec:
    id: str
    tags: tuple[str, ...]
    color: str
    label: dict[str, str]
    default: bool = False
    # Instead of OpenStreetMap tags: an official list served as GeoJSON points
    # in WGS84 (or a paged list of items with a "location" point), and which
    # of its fields ("name.fi" for a nested one) become the popup's name, address ...
    geojson: str | None = None
    properties: dict[str, str] = field(default_factory=dict)


ZIM_SOURCES = ("kiwix", "varu")


@dataclass(frozen=True)
class ZimSpec:
    name: str
    flavour: str | None = None
    url: str | None = None  # bypass the catalogue with a direct link
    # "kiwix": downloaded from the Kiwix catalogue. "varu": built from books/ by
    # the `books` step and hosted with the release.
    source: str = "kiwix"


@dataclass(frozen=True)
class DocumentSpec:
    url: str
    file: str
    title: dict[str, str]
    lang: str | None = None


@dataclass(frozen=True)
class Region:
    id: str
    country_code: str
    languages: tuple[str, ...]
    name: dict[str, str]
    map: MapSpec | None
    pois: tuple[PoiSpec, ...] = ()
    library: tuple[ZimSpec, ...] = ()
    documents: tuple[DocumentSpec, ...] = ()
    attribution: tuple[str, ...] = field(default_factory=tuple)
    osm_extract: str | None = None  # [routing]: the OpenStreetMap extract the road network is built from
    places_ads: str | None = None  # [places]: the Estonian address register's extract list, for search
    places_osm: bool = False  # [places]: search from the OpenStreetMap extract of [routing] instead
    guides: str | None = None  # the emergency guide: regions/guides/<guides>.json


def _require(table: dict, key: str, where: str):
    if key not in table:
        raise ConfigError(f"{where}: missing '{key}'")
    return table[key]


def _labels(value, where: str) -> dict[str, str]:
    if isinstance(value, str):
        return {"en": value}
    if not isinstance(value, dict) or not value or not all(isinstance(v, str) for v in value.values()):
        raise ConfigError(f"{where}: expected text or a table like {{ en = \"…\", et = \"…\" }}")
    return dict(value)


def _parse_map(table: dict) -> MapSpec:
    bbox = _require(table, "bbox", "[map]")
    if not (isinstance(bbox, list) and len(bbox) == 4 and all(isinstance(n, (int, float)) for n in bbox)):
        raise ConfigError("[map] bbox must be [west, south, east, north]")
    west, south, east, north = (float(n) for n in bbox)
    if not (-180 <= west < east <= 180 and -90 <= south < north <= 90):
        raise ConfigError("[map] bbox must be [west, south, east, north] with west < east and south < north")
    maxzoom = int(table.get("maxzoom", 15))
    if not 0 <= maxzoom <= 15:
        raise ConfigError("[map] maxzoom must be between 0 and 15")
    center = table.get("center", [(west + east) / 2, (south + north) / 2])
    if not (isinstance(center, list) and len(center) == 2):
        raise ConfigError("[map] center must be [longitude, latitude]")
    return MapSpec(
        bbox=(west, south, east, north),
        maxzoom=maxzoom,
        center=(float(center[0]), float(center[1])),
        zoom=float(table.get("zoom", 6)),
    )


def _parse_pois(items: list) -> tuple[PoiSpec, ...]:
    seen: set[str] = set()
    out = []
    for i, item in enumerate(items):
        where = f"[[pois]] #{i + 1}"
        poi_id = _require(item, "id", where)
        if not _ID.match(poi_id):
            raise ConfigError(f"{where}: id '{poi_id}' must be lowercase letters, digits, - or _")
        if poi_id in seen:
            raise ConfigError(f"{where}: duplicate id '{poi_id}'")
        seen.add(poi_id)
        geojson = item.get("geojson")
        if geojson is not None and not str(geojson).startswith("https://"):
            raise ConfigError(f"{where}: geojson must be an https:// URL")
        tags = item.get("tags", [])
        if geojson is None and (not tags or not all(isinstance(tag, str) and _TAG.match(tag) for tag in tags)):
            raise ConfigError(f"{where}: tags must be a list of OpenStreetMap \"key=value\" strings")
        properties = item.get("properties", {})
        if not isinstance(properties, dict) or not all(isinstance(v, str) for v in properties.values()):
            raise ConfigError(f"{where}: properties must map popup fields to source fields")
        color = item.get("color", "#455a64")
        if not _COLOR.match(color):
            raise ConfigError(f"{where}: color must look like #1a2b3c")
        out.append(PoiSpec(
            id=poi_id,
            tags=tuple(tags),
            color=color,
            label=_labels(item.get("label", poi_id), where),
            default=bool(item.get("default", False)),
            geojson=geojson,
            properties=dict(properties),
        ))
    return tuple(out)


def _parse_documents(items: list) -> tuple[DocumentSpec, ...]:
    out = []
    for i, item in enumerate(items):
        where = f"[[documents]] #{i + 1}"
        url = _require(item, "url", where)
        if not url.startswith(("https://", "http://")):
            raise ConfigError(f"{where}: url must be http(s)")
        file = _require(item, "file", where)
        if not _SAFE_FILE.match(file):
            raise ConfigError(f"{where}: file '{file}' must be a plain file name")
        out.append(DocumentSpec(
            url=url, file=file,
            title=_labels(item.get("title", file), where),
            lang=item.get("lang"),
        ))
    return tuple(out)


def parse_region(data: dict, repo: Path = Path(__file__).resolve().parent.parent) -> Region:
    # TOML trap: a top-level key written below a [[table]] belongs to that table.
    for section in ("pois", "library", "documents"):
        if data.get(section) and "attribution" in data[section][-1]:
            raise ConfigError(f"attribution sits under the last [[{section}]], so it is not a region setting; "
                              "move it above the first [[...]] section")
    region_id = _require(data, "id", "region")
    if not _ID.match(region_id):
        raise ConfigError(f"region id '{region_id}' must be lowercase letters, digits, - or _")
    country = _require(data, "country_code", "region")
    if not re.fullmatch(r"[A-Z]{2}", country):
        raise ConfigError("country_code must be a two-letter ISO 3166-1 code such as EE")
    languages = data.get("languages", ["en"])
    if not languages or not all(re.fullmatch(r"[a-z]{2}", code) for code in languages):
        raise ConfigError("languages must be a list of two-letter codes such as [\"et\", \"en\"]")

    osm_extract = None
    if "routing" in data:
        osm_extract = _require(data["routing"], "osm_extract", "[routing]")
        if not (isinstance(osm_extract, str) and osm_extract.startswith("https://") and osm_extract.endswith(".osm.pbf")):
            raise ConfigError("[routing] osm_extract must be an https:// link to an .osm.pbf file")

    places_ads, places_osm = None, False
    if "places" in data:
        table = data["places"]
        if ("ads" in table) == ("osm" in table):
            raise ConfigError("[places] needs exactly one of ads = \"https://…\" or osm = true")
        if "ads" in table:
            places_ads = table["ads"]
            if not (isinstance(places_ads, str) and places_ads.startswith("https://")):
                raise ConfigError("[places] ads must be an https:// link to the address register's extract list")
        else:
            places_osm = table["osm"]
            if places_osm is not True:
                raise ConfigError("[places] osm must be true (or leave it out)")
            if osm_extract is None:
                raise ConfigError("[places] osm = true reads the [routing] extract, so the region needs [routing]")

    guides = data.get("guides")
    if guides is not None:
        if not (isinstance(guides, str) and _ID.match(guides)):
            raise ConfigError("guides must be the name of a file in regions/guides/, such as \"ee\"")
        if not (repo / "regions" / "guides" / f"{guides}.json").is_file():
            raise ConfigError(f"guides = \"{guides}\": there is no regions/guides/{guides}.json")

    library = []
    for i, item in enumerate(data.get("library", [])):
        name = _require(item, "name", f"[[library]] #{i + 1}")
        source = item.get("source", "kiwix")
        if source not in ZIM_SOURCES:
            raise ConfigError(f"[[library]] #{i + 1} ({name}): source must be \"kiwix\" or \"varu\", not {source!r}")
        if source == "varu" and (item.get("flavour") or item.get("url")):
            raise ConfigError(f"[[library]] #{i + 1} ({name}): a source = \"varu\" book has no flavour or url")
        library.append(ZimSpec(name=name, flavour=item.get("flavour"), url=item.get("url"), source=source))

    return Region(
        id=region_id,
        country_code=country,
        languages=tuple(languages),
        name=_labels(data.get("name", f"Varu – {country}"), "name"),
        map=_parse_map(data["map"]) if "map" in data else None,
        pois=_parse_pois(data.get("pois", [])),
        library=tuple(library),
        documents=_parse_documents(data.get("documents", [])),
        attribution=tuple(data.get("attribution", [])),
        osm_extract=osm_extract,
        places_ads=places_ads,
        places_osm=places_osm,
        guides=guides,
    )


def load_region(ref: str, repo: Path) -> Region:
    """Accepts a region id ("ee") or a path to a .toml file."""
    path = Path(ref)
    if not path.suffix:
        path = repo / "regions" / f"{ref}.toml"
    if not path.is_file():
        known = ", ".join(sorted(p.stem for p in (repo / "regions").glob("*.toml"))) or "none"
        raise ConfigError(f"region file not found: {path} (available: {known})")
    with path.open("rb") as handle:
        try:
            data = tomllib.load(handle)
        except tomllib.TOMLDecodeError as err:
            raise ConfigError(f"{path}: {err}") from err
    try:
        return parse_region(data, repo)
    except ConfigError as err:
        raise ConfigError(f"{path}: {err}") from err


def load_sources(repo: Path) -> dict:
    path = repo / "sources.toml"
    with path.open("rb") as handle:
        sources = tomllib.load(handle)
    for section in ("npm", "assets", "protomaps", "overpass", "kiwix_catalog", "launcher"):
        if section not in sources:
            raise ConfigError(f"sources.toml: missing [{section}]")
    return sources
