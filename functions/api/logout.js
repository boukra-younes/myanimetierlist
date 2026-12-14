import handler from "../../netlify/functions/auth.mjs";
import { wrap } from "../../cf/adapter.mjs";
export const onRequest = wrap(handler);
