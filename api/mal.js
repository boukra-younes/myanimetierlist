import { mal } from '../server/mal.js';
export const GET = (request) => mal(request, process.env);
