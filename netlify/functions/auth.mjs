// Netlify Function: "Log in with MyAnimeList" (OAuth 2 with PKCE).
// Needs these environment variables in Netlify (Project configuration -> Environment variables):
//   MAL_CLIENT_ID      your MyAnimeList Client ID
//   MAL_CLIENT_SECRET  your MyAnimeList Client Secret
//   SESSION_SECRET     any long random text (used to sign the login cookie)
// In your MAL app settings (myanimelist.net/apiconfig -> Edit), the App Redirect URL must be:
//   https://YOUR-SITE.netlify.app/api/callback

import { randomBytes } from "node:crypto";
import { makeTokens, makeSession, readCookies, readSession, cookie } from "../lib/session.mjs";

const env = (k) => globalThis.Netlify?.env?.get?.(k) || process.env[k] || "";

function siteOrigin(req) {
  return new URL(req.url).origin;
}

function redirect(location, cookies = []) {
  const headers = new Headers({ Location: location, "Cache-Control": "no-store" });
  cookies.forEach((c) => headers.append("Set-Cookie", c));
  return new Response(null, { status: 302, headers });
}

const back = (req, reason, cookies) =>
  redirect(`${siteOrigin(req)}/?login=error&reason=${encodeURIComponent(reason)}`, cookies);

export default async (req) => {
  const url = new URL(req.url);
  const origin = siteOrigin(req);
  const redirectUri = `${origin}/api/callback`;
  const clientId = env("MAL_CLIENT_ID");

  // Who is logged in?
  if (url.pathname === "/api/me") {
    const s = readSession(req);
    return s
      ? Response.json({ id: s.id, name: s.name }, { headers: { "Cache-Control": "no-store" } })
      : Response.json({ error: "not logged in" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }

  if (url.pathname === "/api/logout") {
    return redirect(`${origin}/`, [cookie("session", "", 0), cookie("mal_tok", "", 0)]);
  }

  // Step 1: send the person to MyAnimeList to approve.
  if (url.pathname === "/api/login") {
    if (!clientId || !env("MAL_CLIENT_SECRET") || !env("SESSION_SECRET")) {
      return back(req, "the site is missing MAL_CLIENT_ID, MAL_CLIENT_SECRET or SESSION_SECRET in its Netlify settings");
    }
    const verifier = randomBytes(64).toString("base64url"); // MAL only supports the "plain" PKCE method
    const stateTok = randomBytes(16).toString("base64url");
    const auth = new URL("https://myanimelist.net/v1/oauth2/authorize");
    auth.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      code_challenge: verifier,
      code_challenge_method: "plain",
      state: stateTok,
      redirect_uri: redirectUri,
    });
    return redirect(auth.toString(), [cookie("mal_oauth", `${stateTok}.${verifier}`, 600)]);
  }

  // Step 2: MyAnimeList sends the person back here with a code.
  if (url.pathname === "/api/callback") {
    const clear = cookie("mal_oauth", "", 0);
    if (url.searchParams.get("error")) return back(req, url.searchParams.get("error_description") || url.searchParams.get("error"), [clear]);
    const [stateTok, verifier] = (readCookies(req).mal_oauth || "").split(".");
    if (!stateTok || stateTok !== url.searchParams.get("state")) return back(req, "the login took too long or was started in another tab, please try again", [clear]);

    const tokenRes = await fetch("https://myanimelist.net/v1/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: env("MAL_CLIENT_SECRET"),
        grant_type: "authorization_code",
        code: url.searchParams.get("code") || "",
        code_verifier: verifier,
        redirect_uri: redirectUri,
      }),
    });
    if (!tokenRes.ok) {
      const detail = await tokenRes.text().catch(() => "");
      console.log("MAL token error", tokenRes.status, detail);
      return back(req, `MyAnimeList refused the login (HTTP ${tokenRes.status}). Check the Client Secret and that the App Redirect URL is ${redirectUri}`, [clear]);
    }
    const { access_token, refresh_token, expires_in } = await tokenRes.json();

    const meRes = await fetch("https://api.myanimelist.net/v2/users/@me", {
      headers: { Authorization: `Bearer ${access_token}` },
    });
    if (!meRes.ok) return back(req, `couldn't read your MyAnimeList profile (HTTP ${meRes.status})`, [clear]);
    const profile = await meRes.json();

    return redirect(`${origin}/?login=ok`, [clear, makeTokens({ a: access_token, r: refresh_token, exp: Date.now() + (expires_in || 3600) * 1000 - 60000 }), makeSession({
      id: String(profile.id), name: profile.name,
      ...(/^https:\/\/[a-z-]*cdn\.myanimelist\.net\//.test(profile.picture || "") ? { picture: profile.picture } : {}),
    })]);
  }

  return new Response("Not found", { status: 404 });
};

export const config = { path: ["/api/login", "/api/callback", "/api/logout", "/api/me"] };
