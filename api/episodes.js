import { episodes } from '../server/episodes.js';
export const GET = (request) => episodes(request, process.env);
