import { me } from '../server/auth.js';
export const GET = (request) => me(request, process.env);
