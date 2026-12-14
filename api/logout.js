import handler from "../netlify/functions/auth.mjs";
const run = (req) => handler(req);
export const GET = run, POST = run, PUT = run, PATCH = run, DELETE = run;
