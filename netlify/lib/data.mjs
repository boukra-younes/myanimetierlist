// Reading a saved tier-list document (current or legacy shape). Shared by the tierlist and share functions.
import { migrateAny } from "../../shared/schema.js";

const legacyUpdatedAt = (doc) => Date.parse(doc?.savedAt) || 1;
export const revOf = (doc) => (doc?.version === 2 ? doc.rev || 0 : 0);
export const workspaceOf = (doc) => (doc.version === 2 ? doc.workspace : migrateAny(doc, { updatedAt: legacyUpdatedAt(doc) }).ws);
export const accountKey = (userId) => `mal-${userId}`;
