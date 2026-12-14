import { logout } from '../server/auth.js';
export const POST = (request) => logout(request);
