#!/bin/sh
# Builds every release file on this Mac and publishes them as a GitHub
# release, and the web app on GitHub Pages with its map data on Cloudflare
# R2 (web/publish.sh, which needs wrangler logged in); no workflows of our
# own.
#
#   sh release.sh v0.1.2              build, tag and publish
#   sh release.sh v0.1.2 --dry-run    build only; the files end up in dist/
#   sh release.sh v0.1.2 --keep-data  reuse the last build's map, roads,
#                                     addresses and places instead of
#                                     downloading them again (an app-only
#                                     release; the files are still uploaded,
#                                     as the installer takes them from here)
#   sh release.sh v0.1.2 --needs-app v0.1.0
#                                     the oldest app that can use this
#                                     release's content (see below)
#
# regions.json carries three versions: release (this one), needs_app (the
# oldest app that can install this release's content) and app (the newest
# release that changed the app). They are carried over from the last published
# regions.json while android, desktop, installer, launcher, router, zim and
# pmtiles are unchanged since the last tag. When any changed, --needs-app is
# required: the last needs_app if older apps still run this release's pages and
# data, or this version if they cannot (people then must update the app first).
#
# Needs macOS (for the Mac app), Go, Node, Python 3.11+, the pmtiles command, a JDK,
# an Android SDK, gh logged in, and the Android release key: the keystore
# at ~/.android/varu-release.keystore and its password in the login
# Keychain under "Varu Android release keystore".
set -eu
fail() { echo "release: $*" >&2; exit 1; }
version=${1:?usage: sh release.sh vX.Y.Z [--dry-run] [--keep-data] [--needs-app vX.Y.Z]}
shift
dry="" keep="" needs=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) dry=1 ;;
    --keep-data) keep=1 ;;
    --needs-app) [ $# -gt 1 ] || fail "--needs-app needs a version"; needs=$2; shift ;;
    *) fail "unknown option $1" ;;
  esac
  shift
done
regions="ee lv lt fi" # one id per country offered in the installers
cd "$(dirname "$0")"

is_version() { printf '%s\n' "$1" | grep -Eq '^v[0-9]+\.[0-9]+\.[0-9]+$'; }
# The newer of two versions.
newer() { printf '%s\n%s\n' "${1#v}" "${2#v}" | sort -t. -k1,1n -k2,2n -k3,3n | tail -n 1; }
is_version "$version" || fail "version must look like v1.2.3"
if [ -n "$needs" ]; then
  is_version "$needs" || fail "--needs-app must look like v1.2.3"
  [ "$(newer "$needs" "$version")" = "${version#v}" ] || fail "--needs-app $needs is newer than $version"
fi

if [ -z "$dry" ]; then
  # Publish exactly what is on GitHub's main, so the release matches the code.
  git fetch -q --tags origin
  [ -z "$(git status --porcelain)" ] || fail "commit or stash your changes first"
  [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || fail "check out an up-to-date main first"
  if git ls-remote --exit-code --tags origin "refs/tags/$version" >/dev/null; then
    fail "$version already exists on GitHub"
  fi
fi

# What the apps need from this release. App code is everything that runs in an
# installed app, except tests.
last=$(git describe --tags --abbrev=0 2>/dev/null) || last=""
changed=""
if [ -n "$last" ]; then
  changed=$(git diff --name-only "$last" HEAD -- android desktop installer launcher router zim pmtiles ':!*_test.go' |
    cut -d/ -f1 | sort -u | tr '\n' ' ')
else
  changed="(no earlier release tag)"
fi
published=$(curl -fsSL https://github.com/renereose/varu/releases/latest/download/regions.json 2>/dev/null |
  python3 -c '
import json, re, sys
try:
    index = json.load(sys.stdin)
except ValueError:
    sys.exit()
for key in ("needs_app", "app"):
    value = index.get(key) if isinstance(index, dict) else None
    print(value if isinstance(value, str) and re.fullmatch(r"v\d+\.\d+\.\d+", value) else "")
') || published=""
known_needs=$(printf '%s\n' "$published" | sed -n 1p)
known_app=$(printf '%s\n' "$published" | sed -n 2p)
if [ -z "$changed" ] && [ -n "$known_needs" ] && [ -n "$known_app" ]; then
  [ -n "$needs" ] || needs=$known_needs
  app=$known_app
else
  app=$version
  if [ -z "$needs" ]; then
    if [ -z "$dry" ]; then
      [ -n "$changed" ] || fail "the last published regions.json has no needs_app and app: pass --needs-app vX.Y.Z"
      fail "app code changed since ${last:-the start} in: $changed
pass --needs-app vX.Y.Z: ${known_needs:-the last needs_app} if older installed apps can still run this release's pages and data, or $version if they cannot (people then must update the app to get new content)"
    fi
    needs=$version
  fi
fi
echo "release: $version needs app $needs, app $app"

keystore=$HOME/.android/varu-release.keystore
[ -f "$keystore" ] || fail "missing $keystore"
pass=$(security find-generic-password -a "$USER" -s "Varu Android release keystore" -w) ||
  fail "the release key's password is not in the Keychain"
command -v pmtiles >/dev/null || fail "install pmtiles first: brew install pmtiles"
command -v lipo >/dev/null || fail "run this on a Mac (the macOS app needs lipo)"
# The web app's map data goes to Cloudflare R2 (web/publish.sh): check now, not after the GitHub release.
[ -n "$dry" ] || wrangler r2 bucket list 2>/dev/null | grep -q '"varu-data"' ||
  fail "wrangler cannot reach the R2 bucket varu-data: wrangler login (the Cloudflare account with it)"

make test

rm -rf dist
# The desktop apps first: regions.json lists them for USB sticks.
make desktop VERSION="$version"
for region in $regions; do
  # Fresh map and places every release, unless --keep-data keeps the last
  # build's (what is missing is still built); the app is always rebuilt.
  [ -n "$keep" ] || rm -rf "build/$region/maps" "build/$region/pois"
  make release-content REGION="$region" RELEASE_ARGS="--release $version --needs-app $needs --app $app"
done
# The library's hand-picked articles (viewer/topics.json) must exist in the
# books just indexed, which sit in the release's download cache: the Kiwix books
# downloaded there, and the Varu handbooks (built by the builder's books step,
# which release-content runs) copied there.
(cd launcher && VARU_ZIM_DIR="${XDG_CACHE_HOME:-$HOME/.cache}/varu/zim" go test -count=1 -run TestTopics .)
ANDROID_KEYSTORE=$keystore ANDROID_KEYSTORE_PASS=$pass make android VERSION="$version"
# The web app (for iPhones and browsers), with every country; the first is the default.
sh web/build.sh build/web-site "$version" $(printf "build/%s " $regions)

if [ -n "$dry" ]; then
  echo
  echo "Dry run done. Release files in dist/:"
  ls -l dist
  exit 0
fi

git tag -a "$version" -m "Varu ${version#v}"
git push -q origin "$version"
gh release create "$version" dist/* --verify-tag --title "Varu $version" --notes \
"Download Varu for your system:
- macOS: Varu-macOS.dmg. The first time, macOS may say it cannot check Varu: open System Settings → Privacy & Security and click Open Anyway.
- Windows: Varu-Setup-Windows.exe. If Windows protects your PC: More info → Run anyway.
- Linux: varu_${version#v}_amd64.deb (Debian, Ubuntu), or Varu-Linux-x86_64.AppImage. The arm64 files are for a Raspberry Pi 4 or 5.
- Android: Varu.apk.

The other files are what the app downloads."
echo "Published $version"
sh web/publish.sh build/web-site "$version"
