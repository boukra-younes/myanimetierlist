// Small browser helpers for downloading and reading files.
export const slug = (s) => (s || "tier-list").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 50) || "tier-list";

export const downloadJson = (filename, data) =>
  downloadBlob(filename, new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));

export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { return false; }
}

export function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const readText = (file) => file.text();
