import { storesFromEnv } from '../../server/storage.js';
import { backups } from '../../server/tierlist.js';
const handle = (request) => backups(request, process.env, storesFromEnv(process.env));
export const GET = handle;
export const POST = handle;
