// Small things kept only in this browser (tournament progress, skipped suggestions). Never throws.
export const readDevice = (key, fallback = null) => {
  try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; }
};
export const writeDevice = (key, value) => {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
};
export const clearDevice = (key) => { try { localStorage.removeItem(key); } catch { /* ignore */ } };
