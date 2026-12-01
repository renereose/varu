#!/bin/sh
# Publishes a built web app site (web/build.sh) on GitHub Pages:
#
#   sh web/publish.sh build/web-site v0.1.12
#
# The data sites beside it (build/web-site-lv, build/web-site-fi-2, …) go
# first, each to its own repository (varu-lv, varu-fi-2, …, created when
# missing), so the main site never names a part that is not
# up yet. Each gh-pages branch is
# replaced by a single commit holding just its site, so old maps do not
# pile up. Pages is turned on for that branch the first time; GitHub then
# serves a repository's site at https://<owner>.github.io/<repo>/.
set -eu
site=${1:?usage: sh web/publish.sh <site> <version>}
version=${2:?usage: sh web/publish.sh <site> <version>}
repo=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$site/index.html" ] && [ -f "$site/sw.js" ] || { echo "publish: $site is not a built site" >&2; exit 1; }
origin=$(git -C "$repo" remote get-url origin)
name=$(git -C "$repo" config user.name)
email=$(git -C "$repo" config user.email)
slug=$(cd "$repo" && gh repo view --json nameWithOwner -q .nameWithOwner)
owner=${slug%%/*}

# push <folder> <owner/repo> <remote>: one commit on gh-pages (its id in
# $sha), then Pages on.
push() {
  tmp=$(mktemp -d)
  cp -R "$1"/. "$tmp"/
  (cd "$tmp" && git init -q -b gh-pages && git add -A)
  # Already published as it is (the same files make the same tree): nothing to upload.
  live=$(gh api "repos/$2/commits/gh-pages" -q '.commit.tree.sha + " " + .sha' 2>/dev/null || true)
  if [ -n "$live" ] && [ "${live% *}" = "$(git -C "$tmp" write-tree)" ]; then
    sha=${live#* }
    rm -rf "$tmp"
    echo "Unchanged: $2"
    return
  fi
  sha=$(cd "$tmp" && git -c user.name="$name" -c user.email="$email" commit -q -m "Web app $version" &&
    git push -q -f "$3" gh-pages && git rev-parse HEAD)
  rm -rf "$tmp"
  # Pushing gh-pages may turn Pages on by itself; otherwise ask for it.
  gh api "repos/$2/pages" >/dev/null 2>&1 ||
    gh api -X POST "repos/$2/pages" -f "source[branch]=gh-pages" -f "source[path]=/" >/dev/null 2>&1 ||
    gh api "repos/$2/pages" >/dev/null
}

# built <owner/repo>: waits until Pages has published commit $sha.
built() {
  for _ in $(seq 120); do
    [ "$(gh api "repos/$1/pages/builds/latest" -q '.commit + " " + .status' 2>/dev/null)" = "$sha built" ] && return
    sleep 10
  done
  echo "publish: Pages has not finished building $1" >&2
  exit 1
}

for dir in "$site"-*; do
  # A data site: no page of its own (build.sh).
  [ -f "$dir/.nojekyll" ] && [ ! -f "$dir/index.html" ] || continue
  name=varu-${dir#"$site"-}
  data="$owner/$name"
  gh repo view "$data" >/dev/null 2>&1 ||
    gh repo create "$data" --public -d "Map and road data for Varu's web app (https://github.com/$slug)" >/dev/null
  push "$dir" "$data" "$(printf '%s' "$origin" | sed "s|/[^/]*\$|/$name.git|")"
  built "$data"
  echo "Published data site: https://$owner.github.io/$name/"
done

push "$site" "$slug" "$origin"
echo "Published the web app: $(gh api "repos/$slug/pages" -q .html_url)"
