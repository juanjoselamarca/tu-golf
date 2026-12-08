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

async function foto(p: Page, nombre: string) {
  mkdirSync(DIR, { recursive: true })
  await p.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
  await p.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 12_000 }).catch(() => {})
  await p.waitForTimeout(800)
  await p.screenshot({ path: join(DIR, `${nombre}.png`), fullPage: true })
}

test('tanda 1 del panel: fotos a 390 px', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo corre local contra la base de pruebas (e2e-local.mjs)')
  test.setTimeout(240_000)
  const admin = adminDePruebas()
  const { data: torneos } = await admin.from('tournaments').select('id, slug, name, status').ilike('name', 'SIM LB%')
  const ryder = torneos?.find((t) => t.name.includes('Ryder'))
  const ph = torneos?.find((t) => t.name.includes('Padre'))
  test.skip(!ryder || !ph, 'no están los torneos SIM LB: correr antes simulacion-lb-open.spec.ts')
  const panel = (slug: string, paso: string) => `/organizador/${slug}/jugadores?paso=${paso}`

  const b = new Bitacora()
  const ctx = await nuevoContexto(browser, b, 'organizador')
  const org = await ctx.newPage()
  const { data: grupos } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', ryder!.id).not('ronda_libre_id', 'is', null)
  const ronda = grupos?.[0]?.ronda_libre_id as string | undefined
  const { data: rondaAntes } = ronda ? await admin.from('rondas_libres').select('estado').eq('id', ronda).single() : { data: null }
  try {
    await login(org, ORGANIZADOR.email)

    // Cerrado: encabezado con compartir, «Reabrir» con tokens de error, cierre con compartir y «Sigue: Padre-Hijo».
    await org.goto(panel(ryder!.slug, 'cierre'))
    await foto(org, '01-ryder-cerrado-cierre-claro')
    await org.getByRole('button', { name: 'Compartir resultado' }).click()
    await foto(org, '02-ryder-cerrado-hoja-compartir')

    // Falta finalizar: el Ryder en juego con un match decidido cuya tarjeta sigue abierta.
    if (ronda) {
      await admin.from('tournaments').update({ status: 'in_progress' }).eq('id', ryder!.id)
      await admin.from('rondas_libres').update({ estado: 'en_curso' }).eq('id', ronda)
      await org.goto(panel(ryder!.slug, 'en_juego'))
      await foto(org, '03-ryder-torre-falta-finalizar-claro')
      await org.goto(panel(ryder!.slug, 'cierre'))
      await foto(org, '04-ryder-cierre-tarjetas-por-finalizar-claro')
    }

    // Hoja de inicio con las salidas: el Padre-Hijo con inscripciones abiertas (no se toca «Iniciar torneo»).
    await admin.from('tournaments').update({ status: 'open' }).eq('id', ph!.id)
    await org.goto(panel(ph!.slug, 'preparar'))
    await foto(org, '05-ph-abierto-encabezado-compartir')
    await org.getByRole('button', { name: 'Revisar e iniciar' }).click()
    await org.getByRole('dialog').waitFor({ timeout: 15_000 })
    await foto(org, '06-ph-hoja-de-inicio-salidas')
  } finally {
    await admin.from('tournaments').update({ status: ryder!.status }).eq('id', ryder!.id)
    await admin.from('tournaments').update({ status: ph!.status }).eq('id', ph!.id)
    if (ronda && rondaAntes) await admin.from('rondas_libres').update({ estado: rondaAntes.estado }).eq('id', ronda)
    await ctx.close()
  }
})
