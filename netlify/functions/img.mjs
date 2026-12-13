// Netlify Function: GET /api/img?u=<cover url>
// The PNG export draws covers on a canvas, which the browser only allows for same-origin (or CORS) images.
// This relays covers from the two artwork hosts the app uses, and nothing else.

const HOSTS = new Set(["cdn.myanimelist.net", "s4.anilist.co"]);
const TYPES = /^image\/(jpeg|png|webp|gif)\b/i;
const MAX_BYTES = 3 * 1024 * 1024;

const no = (status, msg) => new Response(msg, { status, headers: { "Cache-Control": "no-store" } });

export default async (req) => {
  if (req.method !== "GET") return no(405, "method not allowed");
  let target;
  try { target = new URL(new URL(req.url).searchParams.get("u") || ""); } catch { return no(400, "bad url"); }
  if (target.protocol !== "https:" || !HOSTS.has(target.hostname) || target.port || target.username || target.password) {
    return no(400, "host not allowed");
  }
  try {
    const r = await fetch(target, { redirect: "error", signal: AbortSignal.timeout(8000) });
    const type = r.headers.get("content-type") || "";
    if (!r.ok || !TYPES.test(type)) return no(404, "no image");
    if (+r.headers.get("content-length") > MAX_BYTES) return no(413, "too large");
    const body = await r.arrayBuffer();
    if (body.byteLength > MAX_BYTES) return no(413, "too large");
    return new Response(body, {
      headers: { "Content-Type": type, "Cache-Control": "public, max-age=86400", "X-Content-Type-Options": "nosniff" },
    });
  } catch {
    return no(502, "couldn't fetch image");
  }
};

export const config = { path: "/api/img" };
