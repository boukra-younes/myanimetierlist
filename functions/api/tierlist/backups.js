import handler from "../../../netlify/functions/tierlist.mjs";
import { wrap } from "../../../cf/adapter.mjs";
export const onRequest = wrap(handler, { needsBucket: true });
