import { appLogin, callback } from '../server/auth.js';
export const GET = (request) => callback(request, process.env);
export const POST = (request) => appLogin(request, process.env);
