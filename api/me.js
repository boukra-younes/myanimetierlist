import { unlink } from '../server/accounts.js';
import { me } from '../server/auth.js';
import { storesFromEnv } from '../server/storage.js';
export const GET = (request) => me(request, process.env, fetch, storesFromEnv(process.env));
export const POST = (request) => unlink(request, process.env, storesFromEnv(process.env));
