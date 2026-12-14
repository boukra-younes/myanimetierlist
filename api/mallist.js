import { mallist } from '../server/mallist.js';
export const POST = (request) => mallist(request, process.env);
