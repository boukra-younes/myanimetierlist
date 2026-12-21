import { episodes } from '../server/episodes.js';
// Jikan (MyAnimeList) can take several seconds to answer: give it room.
export const maxDuration = 60;
export const GET = (request) => episodes(request, process.env);
