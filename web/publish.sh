#!/bin/sh
# Publishes a built web app site (web/build.sh) on GitHub Pages:
#
#   sh web/publish.sh build/web-site v0.1.12
#
# The country data beside it (build/web-site-r2) goes first, to the R2
# bucket that web/data-worker.js serves (wrangler, logged in to that
# Cloudflare account), so the site never names a part that is not up yet.
# Then the site: its gh-pages branch is replaced by a single commit holding
# just the site. Pages is turned on for that branch the first time.
set -eu
site=${1:?usage: sh web/publish.sh <site> <version>}
version=${2:?usage: sh web/publish.sh <site> <version>}
repo=$(cd "$(dirname "$0")/.." && pwd)
[ -f "$site/index.html" ] && [ -f "$site/sw.js" ] || { echo "publish: $site is not a built site" >&2; exit 1; }
origin=$(git -C "$repo" remote get-url origin)
name=$(git -C "$repo" config user.name)
email=$(git -C "$repo" config user.email)
slug=$(cd "$repo" && gh repo view --json nameWithOwner -q .nameWithOwner)

# push <folder> <owner/repo> <remote>: one commit on gh-pages, then Pages on.
push() {
  tmp=$(mktemp -d)
  cp -R "$1"/. "$tmp"/
  (cd "$tmp" && git init -q -b gh-pages && git add -A)
  # Already published as it is (the same files make the same tree): nothing to upload.
  live=$(gh api "repos/$2/commits/gh-pages" -q .commit.tree.sha 2>/dev/null || true)
  if [ "$live" = "$(git -C "$tmp" write-tree)" ]; then
    rm -rf "$tmp"
    echo "Unchanged: $2"
    return
  fi
  (cd "$tmp" && git -c user.name="$name" -c user.email="$email" commit -q -m "Web app $version" &&
    git push -q -f "$3" gh-pages)
  rm -rf "$tmp"
  # Pushing gh-pages may turn Pages on by itself; otherwise ask for it.
  gh api "repos/$2/pages" >/dev/null 2>&1 ||
    gh api -X POST "repos/$2/pages" -f "source[branch]=gh-pages" -f "source[path]=/" >/dev/null 2>&1 ||
    gh api "repos/$2/pages" >/dev/null
}

# The country data: the Worker, then each part not in the bucket as it is
# (the bucket keeps each country's files.json as last uploaded), then the
# parts no longer listed are removed.
if [ -d "$site-r2" ]; then
  (cd "$repo/web" && wrangler deploy >/dev/null 2>&1) || { echo "publish: wrangler deploy failed (cd web && wrangler deploy)" >&2; exit 1; }
  python3 - "$site" "$site-r2" <<'EOF'
import json, os, subprocess, sys, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor

site, r2 = sys.argv[1:]
BUCKET = "varu-data"

def wrangler(*args):
    for tries in range(3):
        run = subprocess.run(["wrangler", "r2", "object", *args], capture_output=True, text=True)
        if run.returncode == 0:
            return
    sys.exit(f"publish: wrangler r2 object {' '.join(args)}: {run.stderr.strip()[-500:]}")

def parts(listed):
    return {f"{listed['region']}/{f['path']}.{i}": f["hash"] for f in listed.get("files", []) for i in range(f.get("parts", 0))}

for region in sorted(os.listdir(r2)):
    new = json.load(open(os.path.join(site, "data", region, "files.json")))
    try:
        # Cloudflare turns away Python's own User-Agent.
        old = json.load(urllib.request.urlopen(urllib.request.Request(f"{new['sites'][1]}{region}/files.json", headers={"User-Agent": "varu-publish"})))
    except urllib.error.HTTPError as err:
        if err.code != 404:
            raise
        old = {}
    want, have = parts(new), parts(old)
    send = [key for key, hash in want.items() if have.get(key) != hash]
    with ThreadPoolExecutor(4) as pool:
        list(pool.map(lambda key: wrangler("put", f"{BUCKET}/{key}", "--file", os.path.join(r2, key), "--ct", "application/octet-stream"), send))
        list(pool.map(lambda key: wrangler("delete", f"{BUCKET}/{key}"), [key for key in have if key not in want]))
    wrangler("put", f"{BUCKET}/{region}/files.json", "--file", os.path.join(site, "data", region, "files.json"), "--ct", "application/json")
    print(f"Data for {region}: {len(send)} of {len(want)} parts uploaded" if send else f"Unchanged: data for {region}")
EOF
fi

push "$site" "$slug" "$origin"
echo "Published the web app: $(gh api "repos/$slug/pages" -q .html_url)"

# Tell Bing and the other IndexNow search engines about the pages in the
# sitemap (the key file is in the site, web/build.sh). Only a warning when it
# fails: the release is out either way.
python3 - "$site" <<'EOF' || echo "publish: warning: IndexNow was not told (the search engines will find the pages themselves)" >&2
import glob, json, os, re, sys, urllib.request

site = sys.argv[1]
host = open(os.path.join(site, "CNAME")).read().strip()
key = next(re.fullmatch(r"([0-9a-f]{32})\.txt", os.path.basename(p)).group(1)
           for p in glob.glob(os.path.join(site, "*.txt")) if re.fullmatch(r"[0-9a-f]{32}\.txt", os.path.basename(p)))
urls = re.findall(r"<loc>([^<]+)</loc>", open(os.path.join(site, "sitemap.xml")).read())
body = json.dumps({"host": host, "key": key, "keyLocation": f"https://{host}/{key}.txt", "urlList": urls}).encode()
request = urllib.request.Request(os.environ.get("VARU_INDEXNOW", "https://api.indexnow.org/indexnow"), body,
                                 {"Content-Type": "application/json; charset=utf-8", "User-Agent": "varu-publish"})
print(f"IndexNow: {urllib.request.urlopen(request, timeout=30).status}, {len(urls)} pages")
EOF
