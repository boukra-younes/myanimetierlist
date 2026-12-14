import handler from "../netlify/functions/tierlist.mjs";
const run = (req) => handler(req);
export const GET = run, POST = run, PUT = run, PATCH = run, DELETE = run;
