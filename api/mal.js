import { mal } from '../server/mal.js';
import { storesFromEnv } from '../server/storage.js';
import { widgets } from '../server/widgets.js';
// The phone widgets ask here too: the hosting plan has room for no more functions.
export const GET = (request) => (new URL(request.url).searchParams.has('widgets')
  ? widgets(request, process.env, storesFromEnv(process.env)) : mal(request, process.env));
