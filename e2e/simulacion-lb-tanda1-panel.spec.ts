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
  const ryder = torneos?.find((t) => t.name.includes('Ryder'))
  const ph = torneos?.find((t) => t.name.includes('Padre'))
  test.skip(!ryder || !ph, 'no están los torneos SIM LB: correr antes simulacion-lb-open.spec.ts')
  const panel = (slug: string, paso: string) => `/organizador/${slug}/jugadores?paso=${paso}`
  const { data: grupos } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', ryder!.id).not('ronda_libre_id', 'is', null)
  const ronda = grupos?.[0]?.ronda_libre_id as string
  const { data: rondaAntes } = await admin.from('rondas_libres').select('estado').eq('id', ronda).single()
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
  }
})
