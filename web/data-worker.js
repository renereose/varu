// Serves the web app's country data from the R2 bucket that web/publish.sh
// fills: GET and HEAD, whole or a byte range, readable by the web app's
// pages (and a local test server). Deployed by web/publish.sh.
const allowed = (origin) => ["https://varuapp.eu", "https://www.varuapp.eu", "https://renereose.github.io"].includes(origin) || /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(origin ?? "");

export default {
  async fetch(request, env) {
    const headers = new Headers({ Vary: "Origin" });
    const origin = request.headers.get("Origin");
    if (allowed(origin)) {
      headers.set("Access-Control-Allow-Origin", origin);
      headers.set("Access-Control-Allow-Headers", "Range");
      headers.set("Access-Control-Allow-Methods", "GET, HEAD");
      headers.set("Access-Control-Expose-Headers", "Content-Range, Content-Length, ETag");
      headers.set("Access-Control-Max-Age", "86400");
    }
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers });

    const key = decodeURIComponent(new URL(request.url).pathname.slice(1));
    let object;
    try {
      object = request.method === "HEAD" ? await env.DATA.head(key) : await env.DATA.get(key, { range: request.headers });
    } catch {
      return new Response("Range not satisfiable", { status: 416, headers });
    }
    if (!object) return new Response("Not found", { status: 404, headers });

    object.writeHttpMetadata(headers);
    headers.set("ETag", object.httpEtag);
    headers.set("Accept-Ranges", "bytes");
    headers.set("Cache-Control", "public, max-age=600"); // as GitHub Pages: a new release shows within minutes
    const range = object.range;
    if (!range || !object.body) {
      headers.set("Content-Length", String(object.size));
      return new Response(object.body ?? null, { status: 200, headers });
    }
    const offset = "suffix" in range ? object.size - range.suffix : range.offset ?? 0;
    const length = "suffix" in range ? range.suffix : range.length ?? object.size - offset;
    headers.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${object.size}`);
    headers.set("Content-Length", String(length));
    return new Response(object.body, { status: 206, headers });
  },
};
