"""Package a built drive as release assets for the installer.

    python3 -m builder --region ee --out drives/ee --skip library
    python3 -m builder.release --region ee --drive drives/ee --out dist

Writes to dist/:
  varu-<id>.zip    everything on the drive except the map and the library
  <id>.pmtiles     the map, downloaded on its own so it can resume
  <id>.graph       the road network for directions, likewise
  <id>.places      towns, streets and addresses for the map's search, likewise
  regions.json     what the installer offers; one entry per packaged region,
                   plus the desktop apps already in dist/ for USB sticks, and
                   when given: "release" (this release), "needs_app" (the oldest
                   app that can use its content) and "app" (the newest release
                   that changed the app itself)

Kiwix library files are not re-hosted: regions.json points at the Kiwix mirrors,
pinned to the edition that was newest when the release was made. The Varu
handbooks (a library entry with source = "varu") are the exception: the drive's
varu-books_<YYYY-MM>.zim and .search are copied to dist/ and listed with a
"release:<file>" url, which the installer resolves against the release.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import re
import shutil
import subprocess
import sys
import urllib.parse
import urllib.request
import zipfile
from pathlib import Path

from .books import SHELF_TITLE
from .cli import default_cache
from .config import ConfigError, Region, ZimSpec, load_region, load_sources
from .data import choose_zim, parse_catalog, remove_older_editions
from .fetch import CHUNK, USER_AGENT, FetchError, download, fetch_bytes

INDEX_SCHEMA = 1
VERSION = re.compile(r"v\d+\.\d+\.\d+")
# Not part of the bundle: shipped separately (maps, the Varu handbooks) or fetched from Kiwix (library).
LEFT_OUT = {"maps", "library", "build-info.json"}
# The Varu app a USB stick carries for each system (desktop/build.sh makes them).
DESKTOP = ("Varu-macOS.dmg", "Varu-Windows.exe", "Varu-Linux-x86_64.AppImage")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for block in iter(lambda: handle.read(CHUNK), b""):
            digest.update(block)
    return digest.hexdigest()


def asset(file: Path, **extra) -> dict:
    return {"asset": file.name, "size": file.stat().st_size, "sha256": sha256(file), **extra}


def write_bundle(drive: Path, target: Path) -> None:
    """Zip the drive, keeping file modes so the launchers stay executable."""
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(drive.rglob("*")):
            rel = path.relative_to(drive)
            if rel.parts[0] in LEFT_OUT or any(part.startswith(".") for part in rel.parts):
                continue
            if path.is_file() and not path.name.endswith(".part"):
                bundle.write(path, rel.as_posix())


def _head_size(url: str) -> int | None:
    request = urllib.request.Request(url, method="HEAD", headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=60) as response:
        length = response.headers.get("Content-Length")
        return int(length) if length else None


def resolve_zim(spec: ZimSpec, catalog: str) -> dict:
    """Pin a library entry to one downloadable file."""
    if spec.url:
        entry = {"url": spec.url, "name": spec.name, "title": spec.name}
    else:
        query = urllib.parse.urlencode({"name": spec.name, "count": -1})
        entry = choose_zim(parse_catalog(fetch_bytes(f"{catalog}?{query}")), spec)
        if entry is None:
            raise FetchError(f"{spec.name}: not found in the Kiwix catalogue")
    file = urllib.parse.unquote(entry["url"].rsplit("/", 1)[-1])
    if not file.endswith(".zim") or "/" in file or file.startswith("."):
        raise FetchError(f"{spec.name}: unexpected download link {entry['url']}")
    try:
        # Kiwix publishes "<hash>  <file>" next to every archive.
        checksum = fetch_bytes(entry["url"] + ".sha256").decode().split()[0].lower()
    except (FetchError, IndexError, UnicodeDecodeError):
        checksum = None  # the installer then checks the size only
    return {
        "name": spec.name,
        "title": entry.get("title") or spec.name,
        "language": entry.get("language", ""),
        "file": file,
        "url": entry["url"],
        # The catalogue rounds sizes up to whole KiB; the installer needs the exact byte count.
        "size": _head_size(entry["url"]) or entry.get("size"),
        "sha256": checksum,
    }


def index_book(zim: dict, out: Path, cache: Path, repo: Path, log=print) -> None:
    """Build a book's search index here, so phones and computers need not.

    The archive is downloaded to the cache (kept for the next release); the
    index goes into out and is listed with the book. An index belongs to one
    edition: the library rebuilds it on the device if they ever differ.
    """
    go = shutil.which("go")
    if go is None:
        raise FetchError("Go is needed to build the library's search indexes")
    books = cache.resolve() / "zim"
    integrity = "sha256-" + base64.b64encode(bytes.fromhex(zim["sha256"])).decode() if zim.get("sha256") else None
    archive = download(zim["url"], books / zim["file"], integrity=integrity, log=log)
    remove_older_editions(books, zim["file"])
    # Kept with the book: the next release with the same edition reuses it.
    built = archive.with_suffix(".search")
    if built.is_file() and built.stat().st_mtime >= archive.stat().st_mtime:
        log(f"have {built.name}")
    elif subprocess.run([go, "run", "./cmd/varu-index", "-zim", str(archive), "-out", str(built)],
                        cwd=repo / "zim").returncode != 0 or not built.is_file():
        raise FetchError(f"building the search index of {zim['file']} failed")
    index = out / built.name
    shutil.copyfile(built, index)
    zim["search"] = asset(index, path=f"library/{index.name}")
    log(f"wrote {index.name} ({index.stat().st_size / 1e6:.0f} MB)")


def varu_books(spec: ZimSpec, drive: Path, out: Path, cache: Path | None, log=print) -> dict:
    """The shelf the `books` step built on the drive, hosted with the release.

    Copied into out (uploaded as release assets) and, when a cache is given, into
    <cache>/zim/ where the launcher's tests look for it."""
    found = sorted(path for path in (drive / "library").glob(f"{spec.name}_*.zim") if not path.name.startswith("."))
    if not found:
        raise FetchError(f"{spec.name}: no library/{spec.name}_*.zim on {drive}; run `python3 -m builder --only books,manifest` first")
    archive = found[-1]  # dated names sort by edition
    index = archive.with_suffix(".search")
    if not index.is_file():
        raise FetchError(f"{spec.name}: {index.name} is missing beside {archive.name}; build the books again")
    known = next((book for book in json.loads((drive / "manifest.json").read_text(encoding="utf-8")).get("library", [])
                  if book.get("file") == f"library/{archive.name}"), {})
    copy, search = out / archive.name, out / index.name
    shutil.copyfile(archive, copy)
    shutil.copyfile(index, search)
    if cache:
        books = cache.resolve() / "zim"
        books.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(archive, books / archive.name)
        shutil.copyfile(index, books / index.name)
        remove_older_editions(books, archive.name)
    log(f"wrote {copy.name} and {search.name}")
    return {
        "name": spec.name,
        "title": SHELF_TITLE,
        "language": known.get("language", ""),
        "file": copy.name,
        "url": f"release:{copy.name}",
        "size": copy.stat().st_size,
        "sha256": sha256(copy),
        "default": True,
        "search": asset(search, path=f"library/{search.name}"),
    }


def package(region: Region, drive: Path, out: Path, catalog: str, log=print,
            cache: Path | None = None, repo: Path | None = None, versions: dict[str, str] | None = None) -> dict:
    """cache and repo, when given, build the books' search indexes too.
    versions are top-level keys of regions.json: release, needs_app, app."""
    out.mkdir(parents=True, exist_ok=True)
    if not (drive / "manifest.json").is_file():
        raise FileNotFoundError(f"{drive} has no manifest.json; build the drive first")

    bundle = out / f"varu-{region.id}.zip"
    write_bundle(drive, bundle)
    with zipfile.ZipFile(bundle) as packed:
        unpacked = sum(info.file_size for info in packed.infolist())
    manifest = json.loads((drive / "manifest.json").read_text(encoding="utf-8"))
    entry = {
        "id": region.id, "name": region.name, "country_code": region.country_code,
        "languages": list(region.languages),
        "bounds": manifest.get("map", {}).get("bounds"), "center": manifest.get("map", {}).get("center"),
        # The installer offers these as categories and trims them to the family's radius.
        "pois": [{key: layer[key] for key in ("id", "label", "color", "default", "count")}
                 for layer in manifest.get("pois", [])],
        "bundle": asset(bundle, unpacked=unpacked),
    }
    log(f"wrote {bundle.name} ({bundle.stat().st_size / 1e6:.0f} MB)")

    for key, suffix in (("map", "pmtiles"), ("routing", "graph"), ("places", "places")):
        file = drive / "maps" / f"{region.id}.{suffix}"
        if file.is_file():
            copy = out / file.name
            shutil.copyfile(file, copy)
            entry[key] = asset(copy, path=f"maps/{file.name}")
            log(f"wrote {copy.name} ({copy.stat().st_size / 1e6:.0f} MB)")

    entry["library"] = []
    for spec in region.library:
        if spec.source == "varu":
            entry["library"].append(varu_books(spec, drive, out, cache, log))
            continue
        zim = resolve_zim(spec, catalog)
        entry["library"].append(zim)
        log(f"pinned {zim['file']}")
        if cache and repo:
            index_book(zim, out, cache, repo, log)

    index_path = out / "regions.json"
    index = json.loads(index_path.read_text(encoding="utf-8")) if index_path.is_file() else {"schema": INDEX_SCHEMA}
    index.update(versions or {})
    index["regions"] = [r for r in index.get("regions", []) if r["id"] != region.id] + [entry]
    index["desktop"] = [asset(out / name, path=name) for name in DESKTOP if (out / name).is_file()]
    index_path.write_text(json.dumps(index, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    return entry


def version_arg(text: str) -> str:
    if not VERSION.fullmatch(text):
        raise argparse.ArgumentTypeError(f"{text!r} must look like v1.2.3")
    return text


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python3 -m builder.release", description=__doc__.split("\n")[0])
    parser.add_argument("--region", required=True)
    parser.add_argument("--drive", required=True, type=Path, help="a built drive (the Kiwix books are left out; the Varu handbooks are taken from its library/)")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--cache", type=Path, default=default_cache(),
                        help="where books are kept between releases (default: %(default)s)")
    for key, what in (("release", "the release this index belongs to"),
                      ("needs-app", "the oldest app version that can use this release's content"),
                      ("app", "the newest release that changed the app itself")):
        parser.add_argument(f"--{key}", type=version_arg, help=f"{what}, like v1.2.3")
    args = parser.parse_args(argv)
    versions = {key: getattr(args, key) for key in ("release", "needs_app", "app") if getattr(args, key)}
    repo = Path(__file__).resolve().parent.parent
    try:
        region = load_region(args.region, repo)
        catalog = load_sources(repo)["kiwix_catalog"]["url"]
        package(region, args.drive.resolve(), args.out, catalog, cache=args.cache.resolve(), repo=repo, versions=versions)
    except (ConfigError, FetchError, OSError) as err:
        print(f"error: {err}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
