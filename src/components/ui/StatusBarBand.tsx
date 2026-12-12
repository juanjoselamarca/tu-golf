/**
 * For pages without the top nav: iOS 27 blurs the top of the installed app unless a sticky or fixed bar with a
 * background sits there. Takes no space, so the page keeps its layout.
 */
export function StatusBarBand() {
  return (
    <div aria-hidden style={{ position: 'sticky', top: 0, zIndex: 20, height: 12, marginBottom: -12, background: 'var(--bg)' }} />
  )
}
