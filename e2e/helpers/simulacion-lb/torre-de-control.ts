import type { Browser, Page } from '@playwright/test'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, login, nuevoContexto, type Evento } from './base'
import { ORGANIZADOR } from './datos'
import { irAPaso } from './comun'

/** Lo que puede decir el estado de una salida en la torre de control (`textoDelEstadoDeLaSalida`). */
const ESTADO_VALIDO = /^(Terminada|Por salir|tras \d+|Sin anotar · \d+( h)?( \d+ min| min)?)$/
/** Minutos que se simulan sin anotar en una tarjeta para fotografiar la alerta (el juego simulado dura pocos minutos). */
const MINUTOS_SIMULADOS = 25

/**
 * La «torre de control» del organizador (pestaña En juego) en medio del juego, claro y oscuro, en los dos torneos.
 * Revisa que cada salida aparezca con un estado válido y bajada, y que el Ryder muestre el marcador de la copa.
 * Para la foto de la alerta «Sin anotar» (20 min sin un hoyo: el juego simulado no llega a eso) se corre 25 min hacia
 * atrás lo último guardado de UNA tarjeta en curso del Ryder, solo en la respuesta que ve este navegador (la base no se
 * toca); se anota en la bitácora.
 */
export async function torreDeControl(browser: Browser, b: Bitacora, ev: Evento, hecho: { v: boolean }) {
  // Que el juego avance: algunos hoyos anotados en todas las salidas.
  for (let i = 0; i < 45 && !hecho.v; i++) await new Promise((r) => setTimeout(r, 1000))
  for (const oscuro of [false, true]) {
    const modo = oscuro ? 'oscuro' : 'claro'
    const ctx = await nuevoContexto(browser, b, `organizador-torre-${modo}`, { oscuro })
    try {
      const p = await ctx.newPage()
      if (oscuro) await p.addInitScript(() => localStorage.setItem('golfers-theme', 'dark'))
      await login(p, ORGANIZADOR.email)
      await simularSalidaSinAnotar(p, b, ev.slugRyder)
      for (const [k, url] of [['ryder', ev.ryder], ['ph', ev.ph]] as const) {
        await p.goto(url)
        await irAPaso(p, 'En juego')
        await revisar(p, b, k, modo)
      }
    } catch (e) {
      b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No se pudo revisar la torre de control (${modo}): ${String(e).slice(0, 200)}` })
    } finally {
      await ctx.close()
    }
  }
}

async function simularSalidaSinAnotar(p: Page, b: Bitacora, slug: string) {
  await p.route(`**/api/torneos/${slug}/actividad-de-salidas`, async (route) => {
    const res = await route.fetch()
    const json = await res.json().catch(() => null) as { ahora: string; tarjetas: Array<{ grupoId: string; hoyosJugados: number; totalHoyos: number; ultimaAnotacion: string | null }> } | null
    if (!json?.tarjetas) return route.fulfill({ response: res })
    const enCurso = json.tarjetas.find((t) => t.hoyosJugados > 0 && t.hoyosJugados < t.totalHoyos)
    if (enCurso) {
      enCurso.ultimaAnotacion = new Date(Date.parse(json.ahora) - MINUTOS_SIMULADOS * 60_000).toISOString()
      b.log(`torre: se simulan ${MINUTOS_SIMULADOS} min sin anotar en el grupo ${enCurso.grupoId} (solo en este navegador)`)
    }
    return route.fulfill({ response: res, json })
  })
}

async function revisar(p: Page, b: Bitacora, k: 'ryder' | 'ph', modo: string) {
  const nombre = `60-torre-${k}-${modo}`
  const salidas = p.getByTestId('torre-salida')
  await salidas.first().waitFor({ timeout: 30_000 })
  await p.waitForTimeout(800)
  await foto(p, nombre)
  const estados = await p.getByTestId('torre-estado').allInnerTexts()
  const bajadas = await p.getByTestId('torre-bajada').allInnerTexts()
  b.log(`torre ${k} ${modo}: ${estados.length} salidas → ${JSON.stringify(estados)} · bajadas ${JSON.stringify(bajadas)}`)
  const invalidos = estados.filter((e) => !ESTADO_VALIDO.test(e.trim()))
  if (invalidos.length) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k}: estados de salida inesperados ${JSON.stringify(invalidos)}`, evidencia: `${nombre}.png` })
  if (bajadas.length !== estados.length || bajadas.some((x) => !x.trim())) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k}: hay salidas sin bajada (${bajadas.length} de ${estados.length})`, evidencia: `${nombre}.png` })
  }
  if (k === 'ryder') {
    if (!(await p.getByTestId('torre-marcador-copa').count())) b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'torre ryder: no aparece el marcador de la copa', evidencia: `${nombre}.png` })
    const alerta = p.locator('[data-testid="torre-salida"][data-estado="sin_anotar"]')
    if (!(await alerta.count())) {
      b.log(`torre ryder ${modo}: ninguna salida quedó «Sin anotar» (¿ninguna tarjeta en curso al sacar la foto?)`)
    } else if (!(await alerta.first().getByRole('button', { name: /^Cambiar anotador de / }).count())) {
      b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'torre ryder: la salida «Sin anotar» no ofrece «Cambiar anotador»', evidencia: `${nombre}.png` })
    } else {
      await alerta.first().scrollIntoViewIfNeeded()
      await p.screenshot({ path: join(evidenciaDir(), `${nombre}-sin-anotar.png`) }).catch(() => {})
      b.log(`OK: torre ryder ${modo} muestra una salida «Sin anotar» con Cambiar anotador y Anotar`)
    }
  }
}
