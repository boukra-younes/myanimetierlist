// The one door to AniList. Requests run one at a time and stay inside the rate limit, whoever asks.
// Limits (docs.anilist.co/guide/rate-limiting): 90 a minute normally, 30 a minute while the API is degraded.
// We stay under the stricter one, and obey Retry-After when told to slow down.

export const ENDPOINT = "https://graphql.anilist.co";

export class ApiError extends Error {
  constructor(message, { status = 0, retryable = true } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.retryable = retryable;
  }
}

const sleepFor = (ms) => new Promise((r) => setTimeout(r, ms));

export function createClient({
  fetchImpl = (...a) => fetch(...a), sleep = sleepFor, now = () => Date.now(),
  perMinute = 30, minGap = 700, maxWaitSeconds = 90,
} = {}) {
  let queue = Promise.resolve();
  let sent = []; // times of the requests made in the last minute
  let blockedUntil = 0;

  async function waitForSlot(onWait) {
    for (;;) {
      const t = now();
      sent = sent.filter((x) => t - x < 60_000);
      let ms = Math.max(0, blockedUntil - t);
      if (sent.length >= perMinute) ms = Math.max(ms, sent[0] + 60_000 - t);
      if (sent.length) ms = Math.max(ms, sent[sent.length - 1] + minGap - t);
      if (ms <= 0) return;
      if (ms > 2000) onWait?.(Math.ceil(ms / 1000));
      await sleep(ms);
    }
  }

  async function send(query, variables, onWait) {
    let failures = 0;
    for (let slowed = 0; ; ) {
      await waitForSlot(onWait);
      sent.push(now());
      let r;
      try {
        r = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          body: JSON.stringify({ query, variables }),
        });
      } catch {
        // also how a rate-limited response looks when its CORS headers are missing
        if (failures++ < 1) { await sleep(1500); continue; }
        throw new ApiError("Couldn't reach AniList. Check your connection and try again.");
      }
      if (r.status === 429) {
        const secs = Math.max(1, +r.headers.get("Retry-After") || 60);
        blockedUntil = now() + secs * 1000;
        if (slowed++ >= 2 || secs > maxWaitSeconds) throw new ApiError(`AniList is rate limiting requests. Try again in ${secs} seconds.`, { status: 429 });
        onWait?.(secs);
        continue;
      }
      if (r.status >= 500 && failures++ < 1) { await sleep(1500); continue; }
      const body = await r.json().catch(() => null);
      if (!r.ok || body?.errors || !body?.data) {
        const detail = body?.errors?.[0]?.message || `HTTP ${r.status}`;
        throw new ApiError(`AniList returned an error: ${detail}`, { status: r.status, retryable: r.status >= 500 });
      }
      return body.data;
    }
  }

  /** Resolves with `data`. `onWait(seconds)` is called when the request has to sit out the rate limit. */
  function query(q, variables = {}, { onWait } = {}) {
    const job = queue.then(() => send(q, variables, onWait));
    queue = job.catch(() => {});
    return job;
  }

  return { query };
}

export const anilist = createClient();
