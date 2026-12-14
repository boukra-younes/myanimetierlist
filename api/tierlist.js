import { storesFromEnv } from '../server/storage.js';
import { tierlist } from '../server/tierlist.js';
const handle = (request) => tierlist(request, process.env, storesFromEnv(process.env));
export const GET = handle;
export const PUT = handle;
