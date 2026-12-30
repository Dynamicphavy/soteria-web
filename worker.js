// Worker entry point (wrangler.jsonc "main").
//
// It wraps the worker that OpenNext generates in .open-next/worker.js and
// adds one thing: partial downloads (HTTP Range requests) for the adverts
// in /public/videos.
//
// Why: Cloudflare's static-asset serving answers a Range request with the
// whole file (200) instead of the requested slice (206). Chrome copes, but
// Safari on iPhone and Mac refuses to play a video unless the server honours
// Range, so the home page adverts would not play there. wrangler.jsonc sends
// /videos/* here first ("run_worker_first"); everything else is untouched.
//
// Plain .js on purpose: tsconfig only includes .ts/.tsx, so the type checker
// never tries to resolve the generated .open-next files, which do not exist
// until `opennextjs-cloudflare build` has run.

import openNext from "./.open-next/worker.js";

export {
  DOQueueHandler,
  DOShardedTagCache,
  BucketCachePurge,
} from "./.open-next/worker.js";

const worker = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/videos/")) {
      return serveVideo(request, url, env);
    }
    return openNext.fetch(request, env, ctx);
  },
};

export default worker;

async function serveVideo(request, url, env) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response("Method not allowed", {
      status: 405,
      headers: { Allow: "GET, HEAD" },
    });
  }

  // Ask the asset store for the whole file, without the Range header.
  const asset = await env.ASSETS.fetch(new Request(url.toString()));
  if (!asset.ok) return asset;

  const headers = new Headers(asset.headers);
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=86400");
  headers.delete("Content-Encoding");

  const range = request.headers.get("Range");
  if (!range) {
    return new Response(request.method === "HEAD" ? null : asset.body, {
      status: 200,
      headers,
    });
  }

  const body = await asset.arrayBuffer();
  const size = body.byteLength;
  const slice = parseRange(range, size);

  if (!slice) {
    headers.set("Content-Range", `bytes */${size}`);
    headers.delete("Content-Length");
    return new Response(null, { status: 416, headers });
  }

  const [start, end] = slice;
  headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
  headers.set("Content-Length", String(end - start + 1));
  return new Response(
    request.method === "HEAD" ? null : body.slice(start, end + 1),
    { status: 206, headers },
  );
}

// Supports a single range: "bytes=START-", "bytes=START-END", "bytes=-SUFFIX".
// Returns [start, end] inclusive, or null if it cannot be satisfied.
function parseRange(header, size) {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match || size === 0) return null;
  const [, a, b] = match;
  let start;
  let end;
  if (a === "") {
    if (b === "") return null;
    const suffix = Number(b);
    if (suffix === 0) return null;
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (start > end || start >= size) return null;
  return [start, end];
}
