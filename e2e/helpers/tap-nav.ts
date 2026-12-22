import type { Locator } from '@playwright/test'
import { TAP_COOLDOWN_MS } from '../../src/hooks/useTapGuard'

/** The scorer's Anterior · Siguiente · Finalizar ignore a tap within `TAP_COOLDOWN_MS` of the previous one: a test taps faster than a person. */
export async function tapNav(button: Locator) {
  await button.page().waitForTimeout(TAP_COOLDOWN_MS)
  await button.click()
}
