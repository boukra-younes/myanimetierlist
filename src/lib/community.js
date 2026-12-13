export async function api(path, body) {
  let r;
  try {
    r = await fetch(path, body === undefined ? { credentials: "same-origin" }
      : { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw Object.assign(new Error("Couldn't reach the server. Check your connection."), { status: 0 });
  }
  const data = (r.headers.get("content-type") || "").includes("json") ? await r.json().catch(() => null) : null;
  if (!r.ok || !data) {
    const message = r.status === 401 ? "Log in with MyAnimeList to use this." : data?.error || "Community features aren't available right now.";
    throw Object.assign(new Error(message), { status: r.status });
  }
  return data;
}
