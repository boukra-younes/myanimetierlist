import { anime } from '../server/anime.js';
export const GET = (request) => anime(request, process.env);
