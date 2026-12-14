import handler from "../../netlify/functions/mallist.mjs";
import { wrap } from "../../cf/adapter.mjs";
export const onRequest = wrap(handler);
