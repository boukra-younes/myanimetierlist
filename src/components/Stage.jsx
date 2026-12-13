import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cardKey } from "../lib/keyboard.js";

/** Wraps the board and pool: compact mode, fullscreen and keyboard control. */
export default function Stage({ compact, comfy, onDensity, list, onMove, counts, children }) {
  const ref = useRef(null);
  const focusNext = useRef(null);
  const [native, setNative] = useState(false);
  const [fallback, setFallback] = useState(false); // for browsers without element fullscreen (iPhone)
  const full = native || fallback;

  useEffect(() => {
    const onChange = () => setNative(document.fullscreenElement === ref.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);
  useEffect(() => {
    if (!fallback) return;
    const onKey = (e) => { if (e.key === "Escape" && !document.querySelector("dialog[open]")) setFallback(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fallback]);

  // a moved card is re-created in its new row, so give it the focus back
  useLayoutEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    focusNext.current = null;
    ref.current?.querySelector(`.card[data-id="${CSS.escape(id)}"]`)?.focus();
  });

  async function toggleFull() {
    if (native) return document.exitFullscreen();
    if (fallback) return setFallback(false);
    try {
      if (!ref.current.requestFullscreen) throw new Error("unsupported");
      await ref.current.requestFullscreen();
    } catch { setFallback(true); }
  }

  function onKeyDown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || !e.target.classList?.contains("card")) return;
    // read the order from the screen, so a searched pool behaves the way it looks
    const zones = [...ref.current.querySelectorAll(".zone")].map((z) => ({
      id: z.dataset.zone,
      locked: !!list.tiers.find((t) => t.id === z.dataset.zone)?.locked,
      ids: [...z.querySelectorAll(".card")].map((c) => c.dataset.id),
    }));
    const result = cardKey(zones, e.target.dataset.id, e.key, e.shiftKey);
    if (!result) return;
    e.preventDefault();
    if (result.focus) ref.current.querySelector(`.card[data-id="${CSS.escape(result.focus)}"]`)?.focus();
    else {
      focusNext.current = result.move.id;
      onMove(result.move);
    }
  }

  return (
    <div ref={ref} className={`stage${compact ? " compact" : ""}${comfy ? " comfy" : ""}${full ? " full" : ""}${fallback ? " full-fallback" : ""}`} onKeyDown={onKeyDown}>
      <div className="row spread">
        <span className="hint">{counts}</span>
        <div className="row">
          <label className="field">Cards
            <select value={compact ? "compact" : comfy ? "comfy" : "normal"} onChange={(e) => onDensity(e.target.value)}>
              <option value="compact">Compact</option><option value="normal">Normal</option><option value="comfy">Comfortable</option>
            </select>
          </label>
          <button type="button" onClick={toggleFull}>{full ? "Exit fullscreen" : "Fullscreen"}</button>
        </div>
      </div>
      {children}
    </div>
  );
}
