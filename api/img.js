import handler from "../netlify/functions/img.mjs";
const run = (req) => handler(req);
export const GET = run, POST = run, PUT = run, PATCH = run, DELETE = run;
