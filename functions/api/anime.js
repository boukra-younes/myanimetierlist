import handler from "../../netlify/functions/anime.mjs";
import { wrap } from "../../cf/adapter.mjs";
export const onRequest = wrap(handler);
