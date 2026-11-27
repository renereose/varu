"""The `places` step: maps/<id>.places, what the map's search box finds.

Built from one of two sources, chosen in the region file. `ads` is the
Estonian address register of the Land and Spatial Development Board: open
data with no licence agreement, credited to the Board. Its monthly extract
17 holds every valid address with a postcode and a point in L-EST97.
Streets, settlements and municipalities are derived from the addresses.
`osm = true` reads the addresses and named places of the region's
OpenStreetMap extract (router/cmd/varu-addresses writes them as text).

The file is gzip-compressed UTF-8 text, one record per line, fields split
by tabs (the launcher reads it, launcher/places.go):

  varu-places  1
  c  <context>                         areas a name lies in; ids by order
  <kind>  <context id>  <lon>  <lat>  <addresses>  <name>
      kind: p area, s street, a address; addresses: how many it has (1 for
      an address), so a city outranks a far smaller village of its name
"""

from __future__ import annotations

import csv
import gzip
import io
import json
import math
import re
import subprocess
import urllib.parse
import zipfile
from pathlib import Path

from .binaries import go_command
from .context import Context, StepError
from .data import fetch_osm_extract
from .fetch import FetchError, download, fetch_bytes

FORMAT = 1
EXTRACT = 17  # "Kehtivad aadressid koos sihtnumbriga": valid addresses, with points
# "Kooli tn 2a-5" is flat 5 of Kooli tn 2a: the building is enough to find it.
_FLAT = re.compile(r"\d[^\s-]*-[^\s-]+$")
# "Rüütli tn 12" is number 12 on the street "Rüütli tn".
_NUMBERED = re.compile(r"^(.+?) (\d[^\s]*)$")


def lest97_to_wgs84(east: float, north: float) -> tuple[float, float]:
    """L-EST97 (EPSG:3301, Lambert conformal conic on GRS80) to lon, lat."""
    a, f = 6378137.0, 1 / 298.257222101
    e = math.sqrt(f * (2 - f))
    lat1, lat2, lat0, lon0 = (math.radians(d) for d in (59 + 1 / 3, 58.0, 57.51755393055556, 24.0))

    def m(phi):
        return math.cos(phi) / math.sqrt(1 - (e * math.sin(phi)) ** 2)

    def t(phi):
        s = e * math.sin(phi)
        return math.tan(math.pi / 4 - phi / 2) / ((1 - s) / (1 + s)) ** (e / 2)

    n = (math.log(m(lat1)) - math.log(m(lat2))) / (math.log(t(lat1)) - math.log(t(lat2)))
    big_f = m(lat1) / (n * t(lat1) ** n)
    r0 = a * big_f * t(lat0) ** n
    x, y = east - 500000, r0 - (north - 6375000)
    r = math.copysign(math.hypot(x, y), n)
    tt = (r / (a * big_f)) ** (1 / n)
    phi = math.pi / 2 - 2 * math.atan(tt)
    for _ in range(8):
        s = e * math.sin(phi)
        phi = math.pi / 2 - 2 * math.atan(tt * ((1 - s) / (1 + s)) ** (e / 2))
    return math.degrees(math.atan2(x, y) / n) + 24.0, math.degrees(phi)


def _context_id(contexts: dict[str, int], parts: list[str]) -> int:
    """Parts run from the largest area to the smallest; a context reads the other way."""
    return contexts.setdefault(", ".join(reversed(parts)), len(contexts))


def _group(groups: dict[tuple, list], key: tuple, lon: float, lat: float) -> None:
    g = groups.setdefault(key, [0.0, 0.0, 0, None, math.inf])  # sum lon, sum lat, count, best, best distance
    g[0] += lon
    g[1] += lat
    g[2] += 1


def _assemble(addresses: list[tuple], groups: dict[tuple, list], areas=(), replaced=()) -> list[tuple]:
    """Records from addresses (lon, lat, name, ctx, group keys) and their groups.

    A group is placed on its address nearest the middle of all its
    addresses, so it never lands in a lake the way a plain average can.
    `areas` are ready records added to the group ones, `replaced` the group
    keys they stand in for: areas, then streets, then addresses.
    """
    for lon, lat, _, _, keys in addresses:
        for key in keys:
            g = groups[key]
            d = (lon - g[0] / g[2]) ** 2 + (lat - g[1] / g[2]) ** 2
            if d < g[4]:
                g[3], g[4] = (lon, lat), d

    records = [(kind, ctx, *g[3], g[2], name) for (kind, name, ctx), g in groups.items()
               if (kind, name, ctx) not in replaced]
    records += areas
    records.sort(key=lambda r: r[0] != "p")  # areas, then streets
    records += [("a", ctx, lon, lat, 1, name) for lon, lat, name, ctx, _ in addresses]
    return records


def build_places(rows) -> tuple[list[str], list[tuple]]:
    """Rows of extract 17 (dicts) to (contexts, records).

    A record is (kind, context id, lon, lat, addresses, name).
    """
    contexts: dict[str, int] = {}
    addresses = []  # (lon, lat, name, ctx, groups)
    groups: dict[tuple, list] = {}  # (kind, name, ctx) -> [sum lon, sum lat, count, best, best distance]

    for row in rows:
        name = row["lahiaadress"].strip()
        if not name or _FLAT.search(name):
            continue
        try:
            x, y = float(row["viitepunkt_x"].replace(",", ".")), float(row["viitepunkt_y"].replace(",", "."))
        except ValueError:
            continue
        lon, lat = lest97_to_wgs84(min(x, y), max(x, y))  # the 7-digit one is the northing
        # The full address ends with the short one, which may hold commas itself.
        full = row["taisaadress"].strip()
        within = full[:-len(name) - 2] if full.endswith(", " + name) else full.rpartition(", ")[0]
        areas = []
        for part in within.split(", "):
            if part and (not areas or areas[-1] != part):  # "Tartu linn, Tartu linn"
                areas.append(part)
        ctx = _context_id(contexts, areas)
        # Municipalities and settlements; a county is too big to fly to.
        keys = [("p", areas[i], _context_id(contexts, areas[:i])) for i in range(1, len(areas))]
        numbered = _NUMBERED.match(name)
        if numbered:
            keys.append(("s", numbered.group(1), ctx))
        for key in keys:
            _group(groups, key, lon, lat)
        addresses.append((lon, lat, name, ctx, keys))

    return list(contexts), _assemble(addresses, groups)


class _Grid:
    """Points on a coarse grid, to find the one nearest a place without comparing them all."""

    CELL = 0.2  # degrees
    RINGS = 4   # how many cells away to look, about 90 km

    def __init__(self, points):
        self.cells: dict[tuple[int, int], list] = {}
        for lon, lat, item in points:
            self.cells.setdefault((int(lon // self.CELL), int(lat // self.CELL)), []).append((lon, lat, item))

    def nearest(self, lon: float, lat: float):
        cx, cy = int(lon // self.CELL), int(lat // self.CELL)
        scale = math.cos(math.radians(lat))
        best, best_d = None, math.inf
        for ring in range(self.RINGS + 1):
            for x in range(cx - ring, cx + ring + 1):
                for y in range(cy - ring, cy + ring + 1):
                    if max(abs(x - cx), abs(y - cy)) != ring:
                        continue
                    for plon, plat, item in self.cells.get((x, y), ()):
                        d = ((plon - lon) * scale) ** 2 + (plat - lat) ** 2
                        if d < best_d:
                            best, best_d = item, d
            # Anything in a farther ring is at least `ring` cells away.
            if best is not None and best_d <= (ring * self.CELL * min(scale, 1)) ** 2:
                break
        return best


_SETTLEMENTS = ("city", "town", "village", "hamlet")
_QUARTERS = ("suburb", "quarter", "neighbourhood")


def _field(text: str) -> str:
    return " ".join(text.split())  # no tab or line break may reach the file


def build_osm_places(lines) -> tuple[list[str], list[tuple]]:
    """Text lines from router/cmd/varu-addresses to (contexts, records).

    "a" lines are addresses, "p" lines named places, each tab separated:
      a  lon lat housenumber housename street place city municipality
      p  lon lat place-value name population
    """
    contexts: dict[str, int] = {}
    nodes = []  # (lon, lat, value, name, population)
    raw = []  # (lon, lat, name, street, city, municipality)
    for line in lines:
        f = line.rstrip("\r\n").split("\t")
        try:
            lon, lat = float(f[1]), float(f[2])
            if f[0] == "a" and len(f) >= 9:
                number, house, street, place, city, municipality = (_field(v) for v in f[3:9])
                base = street or place
                name = f"{base} {number}" if base and number else house
                if name:
                    raw.append((lon, lat, name, street, city, municipality))
            elif f[0] == "p" and len(f) >= 5 and _field(f[4]):
                population = int(re.sub(r"\D", "", f[5]) or 0) if len(f) > 5 else 0
                nodes.append((lon, lat, f[3], _field(f[4]), population))
        except (ValueError, IndexError):
            continue

    settlements = _Grid((n[0], n[1], n[3]) for n in nodes if n[2] in _SETTLEMENTS)
    towns = _Grid((n[0], n[1], n[3]) for n in nodes if n[2] in ("city", "town"))

    addresses = []
    groups: dict[tuple, list] = {}
    mentions: dict[str, int] = {}  # area name -> addresses that name it
    seen = set()  # OpenStreetMap often has one address on a building and its entrance too
    for lon, lat, name, street, city, municipality in raw:
        if len(name.encode()) > 255:
            continue  # the launcher drops it
        parts = [p for p in dict.fromkeys((municipality, city)) if p]
        keys = []
        if parts:
            if municipality:
                keys.append(("p", municipality, _context_id(contexts, [])))
            if city and city != municipality:
                keys.append(("p", city, _context_id(contexts, [municipality] if municipality else [])))
        else:
            near = settlements.nearest(lon, lat)
            parts = [near] if near else []
        ctx = _context_id(contexts, parts)
        if (name, ctx) in seen:
            continue
        seen.add((name, ctx))
        if street:
            keys.append(("s", street, ctx))
        for key in keys:
            _group(groups, key, lon, lat)
        for part in parts:
            mentions[part] = mentions.get(part, 0) + 1
        addresses.append((lon, lat, name, ctx, keys))

    # A place node that names an area the addresses already give takes its
    # place: the node knows where the middle is and how many live there. It
    # keeps the area's context ("Sigulda, Siguldas novads"); the nearest one
    # of its name within about 20 km is the same place.
    derived: dict[str, list[tuple]] = {}
    for key in groups:
        if key[0] == "p":
            derived.setdefault(key[1], []).append(key)
    areas, replaced = [], set()
    for lon, lat, value, name, population in nodes:
        def gap(key):
            g = groups[key]
            return (g[0] / g[2] - lon) ** 2 + (g[1] / g[2] - lat) ** 2
        same = min(derived.get(name, ()), key=gap, default=None)
        if same is not None and gap(same) < 0.2 ** 2:
            if same in replaced:
                continue  # two nodes for one place
            replaced.add(same)
            ctx = same[2]
        else:
            near = towns.nearest(lon, lat) if value in _QUARTERS else None
            ctx = _context_id(contexts, [near] if near else [])
        areas.append(("p", ctx, lon, lat, max(population, mentions.get(name, 0), 1), name))

    return list(contexts), _assemble(addresses, groups, areas, replaced)


def write_places(contexts: list[str], records: list[tuple], path: Path) -> None:
    with gzip.open(path, "wt", encoding="utf-8", newline="\n") as out:
        out.write(f"varu-places\t{FORMAT}\n")
        for c in contexts:
            out.write(f"c\t{c}\n")
        for kind, ctx, lon, lat, count, name in records:
            out.write(f"{kind}\t{ctx}\t{lon:.5f}\t{lat:.5f}\t{count}\t{name}\n")


def read_extract(path: Path):
    with zipfile.ZipFile(path) as z:
        member = next(n for n in z.namelist() if n.lower().endswith(".csv"))
        with z.open(member) as raw:
            yield from csv.DictReader(io.TextIOWrapper(raw, encoding="utf-8-sig"), delimiter=";")


def step_places(ctx: Context, *, refresh: bool = False) -> None:
    listing, osm = ctx.region.places_ads, ctx.region.places_osm
    if listing is None and not osm:
        ctx.log("region has no [places]; skipping")
        return
    target = ctx.out / "maps" / f"{ctx.region.id}.places"
    if target.exists() and not refresh and not ctx.dry_run:
        ctx.log(f"have {target.name}; use --refresh to build a newer one")
        return
    if ctx.dry_run:
        if osm:
            ctx.log(f"would read addresses and place names from {ctx.region.osm_extract} and build {target.name}")
        else:
            ctx.log(f"would download address extract {EXTRACT} from {listing} and build {target.name}")
        return
    if osm:
        contexts, records, name = _from_osm(ctx)
    else:
        contexts, records, name = _from_ads(ctx, listing)

    partial = target.with_name(f"{ctx.region.id}.partial.places")
    target.parent.mkdir(parents=True, exist_ok=True)
    write_places(contexts, records, partial)
    partial.replace(target)
    ctx.update_info(places_source=name)
    ctx.log(f"wrote {target.name}: {len(records):,} places and addresses ({target.stat().st_size / 1e6:.0f} MB)")


def _from_ads(ctx: Context, listing: str):
    try:
        # The list answers HTTP 500 to a request that names no language.
        extracts = json.loads(fetch_bytes(listing, headers={"Accept-Language": "et"}))
        latest = next(x for x in extracts if x.get("vvnr") == EXTRACT and not x.get("kov"))
        name = latest["fail"]
        if not re.fullmatch(r"[A-Za-z0-9._-]+\.zip", name):
            raise StepError(f"unexpected extract name {name!r}")
        cache = ctx.cache / "ads"
        extract = download(f"{listing}/{urllib.parse.quote(name)}", cache / name, log=ctx.log)
    except (FetchError, ValueError, StopIteration, KeyError) as err:
        raise StepError(f"the address register's extract list at {listing}: {err!r}") from err
    for old in cache.glob(f"vv{EXTRACT}_*.zip"):
        if old != extract:
            old.unlink()
    return (*build_places(read_extract(extract)), name)


def _from_osm(ctx: Context):
    go = go_command()
    extract, url = fetch_osm_extract(ctx)
    tsv = extract.with_name(f"{ctx.region.id}.addresses.tsv")
    try:
        result = subprocess.run([go, "run", "./cmd/varu-addresses", "-in", str(extract), "-out", str(tsv)],
                                cwd=ctx.repo / "router")
        if result.returncode != 0 or not tsv.exists():
            raise StepError(f"listing the addresses failed (exit code {result.returncode})")
        with tsv.open(encoding="utf-8") as lines:
            built = build_osm_places(lines)
    finally:
        tsv.unlink(missing_ok=True)
    return (*built, url)
