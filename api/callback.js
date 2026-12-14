import { callback } from '../server/auth.js';
export const GET = (request) => callback(request, process.env);
