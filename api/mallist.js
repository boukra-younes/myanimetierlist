import { mallist } from '../server/mallist.js';
import { storesFromEnv } from '../server/storage.js';
export const POST = (request) => mallist(request, process.env, fetch, storesFromEnv(process.env));
