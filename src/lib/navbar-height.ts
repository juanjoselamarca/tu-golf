/**
 * Rendered height of the global top bar (notch included), or 0 on routes that hide it. For `window.scrollTo` offsets;
 * CSS uses `var(--navbar-height)` (globals.css).
 */
export function navbarHeight(): number {
  return document.querySelector<HTMLElement>('[data-navbar="top"]')?.offsetHeight ?? 0
}
