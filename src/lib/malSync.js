// Which lists are kept filled from MyAnimeList, and with which statuses.
export const DEFAULT_STATUSES = ['completed', 'watching', 'on_hold', 'dropped'];

export const isSynced = (ws, list) =>
  list.settings.sync ?? list.id === Object.values(ws.lists).reduce((a, b) => (b.createdAt < a.createdAt ? b : a)).id;

export const syncTargets = (ws) => Object.fromEntries(Object.values(ws.lists)
  .filter((l) => isSynced(ws, l)).map((l) => [l.id, l.settings.statuses ?? DEFAULT_STATUSES]));
