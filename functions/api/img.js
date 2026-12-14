import handler from "../../netlify/functions/img.mjs";
import { wrap } from "../../cf/adapter.mjs";
export const onRequest = wrap(handler);
