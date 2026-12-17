import { anilistLogin } from '../server/accounts.js';
import { appLogin, callback } from '../server/auth.js';
import { storesFromEnv } from '../server/storage.js';
export const GET = (request) => callback(request, process.env, fetch, storesFromEnv(process.env));
// The phone app finishing a MyAnimeList login, or a token from AniList's browser login.
export async function POST(request) {
  const body = await request.clone().json().catch(() => null);
  const stores = storesFromEnv(process.env);
  return body?.anilist ? anilistLogin(request, process.env, stores, body) : appLogin(request, process.env, Date.now(), stores);
}
