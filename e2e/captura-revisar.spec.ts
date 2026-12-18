import { test, expect } from '@playwright/test'
import { adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto } from './helpers/torneo-por-grupos'
import { ponerTema } from './helpers/crear-torneo-toques'

/**
 * Capturas de «Revisar» (diseño v4, pantalla 9) a 390 px, claro y oscuro, con algo que falta (un jugador sin match) y
 * algo por confirmar (sin tee). Solo corre con `TOQUES_CAPTURAS` (la carpeta); no inicia el torneo.
 */
let testUserId = ''
const torneos: string[] = []
test.beforeAll(async () => { testUserId = await getTestUserId() })
test.afterAll(async () => { await limpiarTorneos(torneos) })

test('captura: Revisar con «Falta 1» y «Por confirmar»', async ({ page }) => {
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
  // Sin tee del torneo: nadie tiene tee (por confirmar). Jugador 4 fuera de su match (falta).
  await sinError('sin tee', admin.from('tournaments').update({ tees: null }).eq('id', s.tournamentId).select('id'))
  await sinError('sin tee de jugador', admin.from('players').update({ tees: null }).eq('tournament_id', s.tournamentId).select('id'))
  const { data: j4 } = await admin.from('players').select('id').eq('tournament_id', s.tournamentId).eq('player_name', 'Jugador 4').single()
  await sinError('fuera del match', admin.from('tournament_group_players').delete().eq('player_id', j4!.id).select('id'))

  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/organizador/${s.slug}/jugadores`)
  await page.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const hoja = page.getByRole('dialog', { name: 'Revisar' })
  await expect(hoja.getByRole('heading', { name: 'Falta 1' })).toBeVisible({ timeout: 30_000 })
  await expect(hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })).toBeDisabled()
  for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
    await ponerTema(page, t)
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${carpeta}/revisar-falta-${sufijo}.png` })
  }
})
