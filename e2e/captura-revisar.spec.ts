import { test, expect } from '@playwright/test'
import { adminClient, DEFAULT_COURSE_ID, getTestUserId, sinError } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto } from './helpers/torneo-por-grupos'
import { ponerTema } from './helpers/crear-torneo-toques'

/**
 * Capturas de «Revisar» (diseño v4, pantalla 9) a 390 px, claro y oscuro, con la escena del mockup: un jugador sin tee
 * en un match play neto WHS («Falta 1 · Sin tee no hay HCP para su match»). Solo corre con `TOQUES_CAPTURAS` (la
 * carpeta); no inicia el torneo.
 */
let testUserId = ''
const torneos: string[] = []
test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

test('captura: Revisar con «Falta 1»: un jugador sin tee en neto WHS', async ({ page }) => {
  const carpeta = process.env.TOQUES_CAPTURAS
  test.skip(!carpeta, 'solo con TOQUES_CAPTURAS')
  test.setTimeout(180_000)
  const s = await sembrarTorneoAbierto({
    organizerId: testUserId, registro: torneos, slugPrefijo: 'e2e-revisar', nombre: 'E2E Revisar', formato: 'match_play',
    lados: ['Team Jr.', 'Team Sr.'],
    grupos: [
      { nombre: 'Match 1', jugadores: [{ nombre: 'Jugador 1', indice: 10, lado: 0 }, { nombre: 'Jugador 2', indice: 12, lado: 1 }] },
      { nombre: 'Match 2', jugadores: [{ nombre: 'Jugador 3', indice: 8, lado: 0 }, { nombre: 'Jugador 4', indice: 15, lado: 1 }] },
    ],
  })
  const admin = adminClient()
  // Sin tee del torneo; Jugador 1 a 3 con su tee elegido, Jugador 4 sin ninguno: lo único que falta.
  await sinError('sin tee', admin.from('tournaments').update({ tees: null }).eq('id', s.tournamentId).select('id'))
  const { data: tee } = await admin.from('course_tees').select('id').eq('course_id', DEFAULT_COURSE_ID).ilike('nombre', 'blanco%').limit(1).single()
  await sinError('tee de 1 a 3', admin.from('players').update({ tee_id: tee!.id }).eq('tournament_id', s.tournamentId).neq('player_name', 'Jugador 4').select('id'))
  await sinError('sin tee el 4', admin.from('players').update({ tee_id: null }).eq('tournament_id', s.tournamentId).eq('player_name', 'Jugador 4').select('id'))

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/organizador/${s.slug}/jugadores`)
  await page.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const hoja = page.getByRole('dialog', { name: 'Revisar' })
  await expect(hoja.getByRole('heading', { name: 'Falta 1' })).toBeVisible({ timeout: 30_000 })
  await expect(hoja.getByTestId('revisar-falta').getByText('Falta el tee de Jugador 4 · Sin tee no hay HCP para su match')).toBeVisible()
  await expect(hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })).toBeDisabled()
  for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
    await ponerTema(page, t)
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${carpeta}/revisar-falta-${sufijo}.png` })
  }
})
