import { test, expect, type Browser, type Page } from '@playwright/test'
import { copyFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_COURSE_ID, adminClient, getTestUserId, sinError } from './helpers/ronda-fixture'
import { limpiarTorneos, sembrarTorneoAbierto, type Jugador } from './helpers/torneo-por-grupos'

/**
 * Pantalla 7 del diseño v4 (17-dic): al cerrar la inscripción de una copa, la fila «Matches y anotadores» dice cuántos
 * matches propone la app, abre la propuesta (salida, HCP, quién recibe golpes, quién anota) y «Usar estos matches» los
 * arma de un toque. Deja las capturas a 390 px, claro y oscuro, al lado del mockup. Solo contra la app local y la base
 * de pruebas (`scripts/test-db/e2e-local.mjs`).
 */
const DIR = join(process.cwd(), '.claude', 'capturas-matches-propuestos')
const MOCKUP = join(process.cwd(), 'docs', 'design-decisions', 'img', '2026-12-17-crear-torneo-v4')
const torneos: string[] = []
test.afterAll(async () => { await limpiarTorneos(torneos) })

const TEMAS = ['claro', 'oscuro'] as const

async function telefono(browser: Browser, baseURL: string | undefined, tema: typeof TEMAS[number]): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light', storageState: 'e2e/.auth/user.json',
  })
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

/** Los 12 del mockup: impares en Team Jr., pares en Team Sr., con índices que dan golpes distintos en cada match. */
const INDICES = [9, 5, 11, 9, 6, 15, 13, 14, 2, 13, 6, 6]
const inscritos = (): Jugador[] => INDICES.map((indice, i) => ({ nombre: `Jugador ${i + 1}`, indice, lado: (i % 2) as 0 | 1 }))

test('pantalla 7: la fila propone los matches, la propuesta los muestra y «Usar estos matches» los arma', async ({ browser, baseURL }) => {
  test.setTimeout(240_000)
  mkdirSync(DIR, { recursive: true })
  copyFileSync(join(MOCKUP, 'v4-07.png'), join(DIR, '07-mockup.png'))
  const org = await getTestUserId()
  const admin = adminClient()
  // Se siembra en un match y se deshace: quedan los 12 inscritos con su equipo y sin match (inscripción cerrada: cupo 12).
  const s = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-matches-propuestos', nombre: 'LB Ryder Cup 2026', formato: 'match_play',
    lados: ['Team Jr.', 'Team Sr.'], grupos: [{ nombre: 'Match 1', jugadores: inscritos() }],
  })
  await sinError('sin matches', admin.from('tournament_groups').delete().eq('tournament_id', s.tournamentId).select('id'))
  await sinError('cupo', admin.from('tournaments').update({ max_players: 12, tees: null }).eq('id', s.tournamentId).select('id'))
  // Todos con el blanco menos Jugador 9: su match dice «Falta el tee de Jugador 9».
  const blanco = await sinError('tee blanco', admin.from('course_tees').select('id').eq('course_id', DEFAULT_COURSE_ID).eq('nombre', 'blanco').eq('genero', 'M').limit(1).single()) as { id: string }
  await sinError('tees', admin.from('players').update({ tee_id: blanco.id }).eq('tournament_id', s.tournamentId).neq('player_name', 'Jugador 9').select('id'))

  for (const tema of TEMAS) {
    const p = await telefono(browser, baseURL, tema)
    await p.goto(`/organizador/${s.slug}/jugadores`)
    const fila = p.getByTestId('panel-para-jugar').getByRole('button', { name: /Matches y anotadores/ })
    await expect(fila).toContainText('6 matches propuestos por confirmar', { timeout: 30_000 })
    await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await p.screenshot({ path: join(DIR, `08-fila-${tema}.png`) })
    await fila.click()
    const pantalla = p.getByRole('dialog', { name: 'Matches' })
    await expect(pantalla.getByTestId('match-propuesto')).toHaveCount(6)
    await expect(pantalla).toContainText('Cerró la inscripción: 12 de 12.')
    await expect(pantalla.getByTestId('match-propuesto').filter({ hasText: 'Jugador 9' })).toContainText('Falta el tee de Jugador 9')
    await expect(pantalla.getByText(/recibe \d+/).first()).toBeVisible({ timeout: 15_000 })
    await p.waitForTimeout(600)
    await p.screenshot({ path: join(DIR, `07-${tema}.png`) })
    if (tema === 'oscuro') {
      // Lo que el comité vio: por match, su hora y su pareja. «Usar estos matches» tiene que escribir exactamente eso.
      const vistos: string[] = []
      for (const li of await pantalla.getByTestId('match-propuesto').all()) {
        const [, nombre, hora] = /^(.+), sale a las (\d\d:\d\d)$/.exec((await li.getAttribute('aria-label')) ?? '') ?? []
        const pareja = (await li.getByText(/^Jugador \d+$/).allInnerTexts()).sort()
        // «Anota: tú» = el organizador; «Sin anotador» = nadie (los sembrados no tienen cuenta: así queda la base).
        const anota = (await li.getByText(/^(Anota: .+|Sin anotador)$/).innerText()).trim()
        const anotador = anota === 'Sin anotador' ? 'nadie' : anota === 'Anota: tú' ? org : `otra cuenta (${anota})`
        vistos.push(`${nombre} ${hora} ${pareja.join(' y ')} · ${anotador}`)
      }
      expect(vistos).toHaveLength(6)
      await pantalla.getByRole('button', { name: 'Usar estos matches' }).click()
      await expect(pantalla).toBeHidden({ timeout: 60_000 })
      await expect(fila).not.toContainText('propuestos', { timeout: 30_000 })
      const grupos = await sinError('matches armados', admin.from('tournament_groups')
        .select('name, tee_time, anotador_user_id, tournament_group_players(players(player_name))').eq('tournament_id', s.tournamentId)) as unknown as Array<{
        name: string; tee_time: string | null; anotador_user_id: string | null; tournament_group_players: Array<{ players: { player_name: string | null } | null }>
      }>
      const horaChile = (t: string) => new Date(t).toLocaleTimeString('es-CL', { timeZone: 'America/Santiago', hour: '2-digit', minute: '2-digit', hour12: false })
      const escritos = grupos.map((g) => `${g.name} ${g.tee_time ? horaChile(g.tee_time) : 'sin hora'} ${g.tournament_group_players.map((x) => x.players?.player_name ?? '?').sort().join(' y ')} · ${g.anotador_user_id ?? 'nadie'}`)
      expect(escritos.sort()).toEqual([...vistos].sort())
      await p.screenshot({ path: join(DIR, `08-despues-${tema}.png`) })
    }
    await p.context().close()
  }
})
