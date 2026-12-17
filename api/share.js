import { share } from '../server/share.js';
import { storesFromEnv } from '../server/storage.js';
const handle = (request) => share(request, process.env, storesFromEnv(process.env));
export const GET = handle;
export const PUT = handle;
export const DELETE = handle;
