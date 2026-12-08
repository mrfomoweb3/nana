import type { App } from "@modelcontextprotocol/ext-apps";

/**
 * Tell the host our height right after a redraw. autoResize also does this, but it waits for a
 * ResizeObserver + animation frame, which some hosts throttle in background iframes; without this the
 * card can stay at its old height and cut off what was just added (e.g. the sync code steps).
 */
let ready = false;
let last = 0;
export function fit(app: App) {
  if (!ready) return;
  // Same measurement as ext-apps' autoResize: the root otherwise stretches to the frame and never shrinks.
  const root = document.documentElement;
  const prev = root.style.height;
  root.style.height = "max-content";
  const h = Math.ceil(root.getBoundingClientRect().height);
  root.style.height = prev;
  if (h === last) return;
  last = h;
  void app.sendSizeChanged({ width: Math.ceil(window.innerWidth), height: h }).catch(() => undefined);
}
export const fitReady = (app: App) => {
  ready = true;
  fit(app);
};
