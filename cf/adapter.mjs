// Cloudflare Pages Functions adapter: runs the same request handlers as the Netlify functions.
// Secrets come from the Pages project's environment variables; tier lists are stored in the R2 bucket bound as TIERLISTS.
import { useBucket } from "../netlify/lib/storage.mjs";

export const wrap = (handler, { needsBucket = false } = {}) => async ({ request, env }) => {
  globalThis.Netlify = { env: { get: (k) => env[k] } }; // the handlers read their settings through this
  if (env.TIERLISTS) useBucket(env.TIERLISTS);
  else if (needsBucket) {
    return Response.json({ error: "Storage isn't set up: bind an R2 bucket named TIERLISTS to this Pages project." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
  return handler(request);
};
