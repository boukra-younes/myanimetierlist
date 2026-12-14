import { login } from '../server/auth.js';
export const GET = (request) => login(request, process.env);
