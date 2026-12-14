import handler from "../../netlify/functions/mal.mjs";
import { wrap } from "../../cf/adapter.mjs";
export const onRequest = wrap(handler);
