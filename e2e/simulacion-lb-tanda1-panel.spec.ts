import { test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { adminDePruebas, EVIDENCIA, simulacionHabilitada, Bitacora, login, nuevoContexto } from './helpers/simulacion-lb/base'
import { ORGANIZADOR } from './helpers/simulacion-lb/datos'

/**
 * Fotos de la tanda 1 del panel del organizador (08-dic), sobre los torneos «SIM LB» que deja la simulación en la BASE
 * DE PRUEBAS (nunca prod). Para mostrar «Falta finalizar» y la hoja de inicio mueve estados en esa base y los devuelve
 * en `finally`.
 *
 * Correr:  node --env-file=.env.local scripts/test-db/e2e-local.mjs -- simulacion-lb-tanda1-panel.spec.ts --project=simulacion-lb
 * Fotos:   <repo>/.claude/evidencia/tanda1-panel/
 */

const DIR = join(EVIDENCIA, '..', 'tanda1-panel')

/** Lo que ve el teléfono (390×844), no la página completa: la barra fija queda donde está. */
async function foto(p: Page, nombre: string, aLaVista?: string) {
  mkdirSync(DIR, { recursive: true })
  await p.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
  await p.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {})
  if (aLaVista) {
    const el = p.locator(aLaVista).first()
    await el.waitFor({ timeout: 20_000 })
    // Centrada: la barra fija de abajo no la tapa.
    await el.evaluate((n) => n.scrollIntoView({ block: 'center' }))
  }
  await p.waitForTimeout(800)
  await p.screenshot({ path: join(DIR, `${nombre}.png`) })
}

test('tanda 1 del panel: fotos a 390×844, claro y oscuro', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo corre local contra la base de pruebas (e2e-local.mjs)')
  test.setTimeout(300_000)
  const admin = adminDePruebas()
  const { data: torneos } = await admin.from('tournaments').select('id, slug, name, status').ilike('name', 'SIM LB%')
  const ryder = torneos?.find((t) => t.name === 'SIM LB Ryder Junior vs Senior')
  const ph = torneos?.find((t) => t.name === 'SIM LB Padre-Hijo')
  test.skip(!ryder || !ph, 'no están los torneos SIM LB: correr antes simulacion-lb-open.spec.ts')
  const panel = (slug: string, paso: string) => `/organizador/${slug}/jugadores?paso=${paso}`
  const { data: grupos } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', ryder!.id).not('ronda_libre_id', 'is', null)
  const ronda = grupos?.[0]?.ronda_libre_id as string
  const { data: rondaAntes } = await admin.from('rondas_libres').select('estado').eq('id', ronda).single()
  // Una tarjeta a media ronda para el Cierre: un grupo de 9 hoyos desde el 1, con sus golpes recortados a los hoyos 1-4
  // (el match queda en juego, «tras 4»). Se guardan los golpes para devolverlos.
  const { data: conRonda } = await admin.from('tournament_groups')
    .select('ronda_libre_id, rondas_libres(estado, hoyo_inicio, holes, ronda_libre_jugadores(id, scores))').eq('tournament_id', ryder!.id)
  type Fila = { ronda_libre_id: string; rondas_libres: { estado: string; hoyo_inicio: number; holes: number; ronda_libre_jugadores: Array<{ id: string; scores: Record<string, number> | null }> } | null }
  const media = (conRonda as unknown as Fila[] | null)?.find((g) => g.ronda_libre_id !== ronda && g.rondas_libres?.hoyo_inicio === 1 && g.rondas_libres.holes === 9
    && g.rondas_libres.ronda_libre_jugadores.every((j) => Object.keys(j.scores ?? {}).length === 9))
  const golpesAntes = media?.rondas_libres?.ronda_libre_jugadores.map((j) => ({ id: j.id, scores: j.scores })) ?? []
  const devolverMedia = async () => {
    if (!media) return
    for (const j of golpesAntes) await admin.from('ronda_libre_jugadores').update({ scores: j.scores }).eq('id', j.id)
    await admin.from('rondas_libres').update({ estado: media.rondas_libres!.estado }).eq('id', media.ronda_libre_id)
  }
  const b = new Bitacora()
  try {
    for (const tema of ['claro', 'oscuro'] as const) {
      const ctx = await nuevoContexto(browser, b, `organizador-${tema}`, { oscuro: tema === 'oscuro' })
      const org = await ctx.newPage()
      await login(org, ORGANIZADOR.email)

      // Cerrado: «Reabrir torneo», compartir el resultado y «Sigue: Padre-Hijo».
      await admin.from('tournaments').update({ status: 'closed' }).eq('id', ryder!.id)
      await org.goto(panel(ryder!.slug, 'cierre'))
      await foto(org, `01-reabrir-y-cierre-${tema}`)

      // En juego con todas las tarjetas cerradas: «Cerrar torneo».
      await admin.from('tournaments').update({ status: 'in_progress' }).eq('id', ryder!.id)
      await org.goto(panel(ryder!.slug, 'cierre'))
      await foto(org, `02-cerrar-torneo-${tema}`)

      // Un match decidido con su tarjeta abierta: la fila «Falta finalizar» (Finalizar, Cambiar y la línea de texto).
      await admin.from('rondas_libres').update({ estado: 'en_curso' }).eq('id', ronda)
      await org.goto(panel(ryder!.slug, 'en_juego'))
      await foto(org, `03-fila-falta-finalizar-${tema}`, '[data-falta-finalizar="true"]')
      await org.goto(panel(ryder!.slug, 'cierre'))
      await foto(org, `04-cierre-tarjetas-abiertas-${tema}`, '[data-testid="tarjetas-por-finalizar"]')
      await admin.from('rondas_libres').update({ estado: rondaAntes!.estado }).eq('id', ronda)

      if (tema === 'claro' && media) {
        // Cierre con una tarjeta que no es «Falta finalizar»: en juego, «tras 4».
        for (const j of golpesAntes) {
          const hasta4 = Object.fromEntries(Object.entries(j.scores ?? {}).filter(([h]) => Number(h) <= 4))
          await admin.from('ronda_libre_jugadores').update({ scores: hasta4 }).eq('id', j.id)
        }
        await admin.from('rondas_libres').update({ estado: 'en_curso' }).eq('id', media.ronda_libre_id)
        // `/neto` se arma en el servidor cada 10 s (`unstable_cache`, que sirve el viejo mientras rearma): se deja vencer
        // el armado anterior, una visita dispara el nuevo y la segunda ya lo trae.
        await org.waitForTimeout(11_000)
        await org.goto(panel(ryder!.slug, 'cierre'))
        await org.waitForTimeout(5_000)
        await org.reload()
        await foto(org, '07-cierre-tarjeta-en-juego-claro', '[data-estado="en_curso"]')
        await devolverMedia()
      }

      if (tema === 'claro') {
        // Hoja de inicio con las salidas (no se toca «Iniciar torneo») y el encabezado con compartir.
        await admin.from('tournaments').update({ status: 'open' }).eq('id', ph!.id)
        await org.goto(panel(ph!.slug, 'preparar'))
        await foto(org, '05-encabezado-compartir-claro')
        await org.getByRole('button', { name: 'Revisar e iniciar' }).click()
        await org.getByRole('dialog').waitFor({ timeout: 15_000 })
        await foto(org, '06-hoja-de-inicio-salidas-claro')
        await admin.from('tournaments').update({ status: ph!.status }).eq('id', ph!.id)
      }
      await ctx.close()
    }
  } finally {
    await admin.from('tournaments').update({ status: ryder!.status }).eq('id', ryder!.id)
    await admin.from('tournaments').update({ status: ph!.status }).eq('id', ph!.id)
    if (rondaAntes) await admin.from('rondas_libres').update({ estado: rondaAntes.estado }).eq('id', ronda)
    await devolverMedia()
  }
})
