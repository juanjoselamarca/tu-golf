import type { Browser, BrowserContext, Page } from '@playwright/test'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, login, nuevoContexto, type Evento } from './base'
import { ORGANIZADOR } from './datos'
import { irAPaso } from './comun'
import { RONDA_EN_CURSO } from '@/golf/ronda-libre/estado-ronda'

/** Lo que puede decir el estado de una salida en la torre de control (`textoDelEstadoDeLaSalida`). */
// «Falta finalizar»: jugada entera sin cerrar (`estadoDeLaSalida`, 08-dic): el comité la finaliza desde la torre.
const ESTADO_VALIDO = /^(Terminada|Falta finalizar|Sin partir|tras \d+|(Sin anotar|Sin partir) · \d+ (min|h)( \d+ min)?)$/
/** Minutos que se simulan sin anotar en la tarjeta elegida (el juego simulado dura pocos minutos: no llega a 20). */
const MINUTOS_SIMULADOS = 25
/**
 * Hoyos jugados en los que se elige la tarjeta a atrasar. En el Ryder (match a 9) un match no se puede decidir antes del
 * hoyo 5 (5&4): con 1-3 hoyos está en juego seguro, aunque la foto salga unos segundos después.
 */
const HOYOS_PARA_ELEGIR = { ryder: 3, ph: 6 } as const
/** Cuánto se espera a que alguna tarjeta llegue a ese tramo, y cada cuánto se mira (la ruta admite 60 lecturas en 10 min). */
const ESPERA_MAXIMA_MS = 4 * 60_000
const CADA_MS = 6_000
/** Minutos desde su hora de salida que se simulan en la tarjeta «Sin partir» (la alerta sale desde 35). */
const MINUTOS_SIN_PARTIR = 50
/** La torre relee cada 30 s: el aviso «Sin conexión» tiene que aparecer en la vuelta siguiente al corte. */
const ESPERA_SIN_CONEXION_MS = 45_000

interface TarjetaDeLaRuta { grupoId: string; hoyosJugados: number; totalHoyos: number; ultimaAnotacion: string | null }
interface Actividad { ahora: string; tarjetas: TarjetaDeLaRuta[] }

/**
 * La «torre de control» del organizador (pestaña En juego) con tarjetas REALMENTE en juego, claro y oscuro, en los dos
 * torneos. Corre en paralelo al juego: espera (leyendo la misma ruta que la torre) a que una tarjeta lleve pocos hoyos,
 * y le corre 25 min hacia atrás lo último guardado SOLO en la respuesta que ve este navegador (la base no se toca). Así
 * la foto muestra a la vez «tras N» en las salidas que siguen anotando y la alerta «Sin anotar» en la atrasada, con su
 * fila urgente («Cambiar anotador» / «Anotar»). Si la alerta no aparece, o ninguna tarjeta llegó a ese tramo antes de
 * que termine el juego, es hallazgo P1: este chequeo no puede pasar en silencio.
 */
export async function torreDeControl(browser: Browser, b: Bitacora, ev: Evento, hecho: { v: boolean }) {
  const contextos: Array<{ modo: 'claro' | 'oscuro'; ctx: BrowserContext; p: Page }> = []
  try {
    for (const oscuro of [false, true]) {
      const modo = oscuro ? 'oscuro' : 'claro'
      const ctx = await nuevoContexto(browser, b, `organizador-torre-${modo}`, { oscuro })
      const p = await ctx.newPage()
      if (oscuro) await p.addInitScript(() => localStorage.setItem('golfers-theme', 'dark'))
      await login(p, ORGANIZADOR.email)
      contextos.push({ modo, ctx, p })
    }
    for (const [k, slug, url] of [['ryder', ev.slugRyder, ev.ryder], ['ph', ev.slugPh, ev.ph]] as const) {
      const elegida = await esperarTarjetaEnJuego(contextos[0].p, b, slug, HOYOS_PARA_ELEGIR[k], hecho)
      if (!elegida) {
        b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k}: ninguna tarjeta llegó a 1-${HOYOS_PARA_ELEGIR[k]} hoyos mientras se miraba (no se pudo ver la torre con el juego en curso)` })
        continue
      }
      b.log(`torre ${k}: se atrasan ${MINUTOS_SIMULADOS} min lo último guardado del grupo ${elegida.grupoId} (${elegida.hoyosJugados} hoyos; solo en este navegador)`)
      for (const { modo, p } of contextos) {
        try {
          await atrasarTarjeta(p, slug, elegida.grupoId)
          await p.goto(url)
          await irAPaso(p, 'En juego')
          await revisar(p, b, k, modo)
        } catch (e) {
          b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No se pudo revisar la torre de control ${k} (${modo}): ${String(e).slice(0, 200)}` })
        }
      }
      // Una vez, en el Padre-Hijo (sin /neto de por medio) y solo en la página del organizador: «Sin partir · N min»
      // y el aviso «Sin conexión». El juego que corre en paralelo no se toca.
      if (k === 'ph') {
        const p = contextos[0].p
        try {
          await revisarSinPartirYSinConexion(p, b, slug, url, elegida.grupoId)
        } catch (e) {
          b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No se pudo revisar «Sin partir» / «Sin conexión» en la torre: ${String(e).slice(0, 200)}` })
        } finally {
          await p.unrouteAll({ behavior: 'ignoreErrors' })
        }
      }
    }
  } catch (e) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No se pudo abrir la torre de control: ${String(e).slice(0, 200)}` })
  } finally {
    for (const { ctx } of contextos) await ctx.close().catch(() => {})
  }
}

/** Lee la ruta de la torre (con la sesión del organizador) hasta que una tarjeta lleve entre 1 y `maxHoyos` hoyos. */
async function esperarTarjetaEnJuego(p: Page, b: Bitacora, slug: string, maxHoyos: number, hecho: { v: boolean }): Promise<TarjetaDeLaRuta | null> {
  const hasta = Date.now() + ESPERA_MAXIMA_MS
  while (Date.now() < hasta && !hecho.v) {
    const res = await p.request.get(`/api/torneos/${slug}/actividad-de-salidas`).catch(() => null)
    const json = res?.ok() ? await res.json().catch(() => null) as Actividad | null : null
    const t = json?.tarjetas?.find((x) => x.hoyosJugados >= 1 && x.hoyosJugados <= Math.min(maxHoyos, x.totalHoyos - 1))
    if (t) return t
    if (res && !res.ok()) b.log(`torre: la ruta de actividad respondió ${res.status()} (${slug})`)
    await new Promise((r) => setTimeout(r, CADA_MS))
  }
  return null
}

/** Solo en este navegador: la tarjeta elegida aparece sin un hoyo nuevo hace `MINUTOS_SIMULADOS` (mientras no termine). */
async function atrasarTarjeta(p: Page, slug: string, grupoId: string) {
  await p.unrouteAll({ behavior: 'ignoreErrors' })
  await p.route(`**/api/torneos/${slug}/actividad-de-salidas`, async (route) => {
    const res = await route.fetch()
    const json = await res.json().catch(() => null) as Actividad | null
    if (!json?.tarjetas) return route.fulfill({ response: res })
    const t = json.tarjetas.find((x) => x.grupoId === grupoId)
    if (t && t.hoyosJugados < t.totalHoyos) t.ultimaAnotacion = new Date(Date.parse(json.ahora) - MINUTOS_SIMULADOS * 60_000).toISOString()
    return route.fulfill({ response: res, json })
  })
}

async function revisar(p: Page, b: Bitacora, k: 'ryder' | 'ph', modo: string) {
  const nombre = `60-torre-${k}-${modo}`
  const salidas = p.getByTestId('torre-salida')
  await salidas.first().waitFor({ timeout: 30_000 })
  // La alerta llega con la primera lectura de la ruta (y, en el Ryder, de /live: sin ella un match no se alerta).
  const alerta = p.locator('[data-testid="torre-salida"][data-estado="sin_anotar"]')
  await alerta.first().waitFor({ timeout: 40_000 }).catch(() => {})
  await p.waitForTimeout(500)
  await foto(p, nombre)
  const estados = (await p.getByTestId('torre-estado').allInnerTexts()).map((e) => e.trim())
  // Desde c58eab17d cada salida dice quién juega cada match (`torre-jugador`), no una «bajada» de texto.
  const bajadas = await salidas.evaluateAll((lis) => lis.map((li) => [...li.querySelectorAll('[data-testid="torre-jugador"]')].map((j) => (j.textContent ?? '').trim()).join(' · ')))
  b.log(`torre ${k} ${modo}: ${estados.length} salidas → ${JSON.stringify(estados)} · bajadas ${JSON.stringify(bajadas)}`)
  const invalidos = estados.filter((e) => !ESTADO_VALIDO.test(e))
  if (invalidos.length) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k}: estados de salida inesperados ${JSON.stringify(invalidos)}`, evidencia: `${nombre}.png` })
  if (bajadas.length !== estados.length || bajadas.some((x) => !x.trim())) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k}: hay salidas sin bajada (${bajadas.length} de ${estados.length})`, evidencia: `${nombre}.png` })
  }
  if (k === 'ryder' && !(await p.getByTestId('torre-marcador-copa').count())) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'torre ryder: no aparece el marcador de la copa', evidencia: `${nombre}.png` })
  }
  if (!estados.some((e) => /^tras \d+$/.test(e))) b.log(`torre ${k} ${modo}: ninguna salida «tras N» al sacar la foto`)
  if (!(await alerta.count())) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k} (${modo}): la tarjeta atrasada ${MINUTOS_SIMULADOS} min no aparece «Sin anotar»`, evidencia: `${nombre}.png` })
    return
  }
  const fila = alerta.first().locator('[data-testid="torre-tarjeta"][data-alerta="true"]')
  if (!(await fila.count()) || !(await fila.first().getByRole('button', { name: /^Cambiar anotador de / }).count())) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ${k} (${modo}): la salida «Sin anotar» no trae la fila urgente con «Cambiar anotador»`, evidencia: `${nombre}.png` })
    return
  }
  await alerta.first().scrollIntoViewIfNeeded()
  await p.screenshot({ path: join(evidenciaDir(), `${nombre}-sin-anotar.png`) }).catch(() => {})
  b.log(`OK: torre ${k} ${modo} muestra «${(await alerta.first().getByTestId('torre-estado').innerText()).trim()}» con la fila urgente`)
}

/**
 * Solo en este navegador: la tarjeta elegida aparece sin ningún hoyo y con su hora de salida `MINUTOS_SIN_PARTIR` min
 * atrás → tiene que salir «Sin partir · N min». Después se corta la ruta de la actividad → tiene que salir «Sin
 * conexión» (foto `60-torre-sin-conexion`); «Reintentar» sin red lo mantiene; con la ruta de vuelta, se quita.
 */
async function revisarSinPartirYSinConexion(p: Page, b: Bitacora, slug: string, url: string, grupoId: string) {
  await p.unrouteAll({ behavior: 'ignoreErrors' })
  // La lista de tarjetas del panel (`fetchTarjetasDeGrupo`, la única lectura de grupos que pide `tee_time`).
  await p.route((u) => u.pathname.endsWith('/rest/v1/tournament_groups'), async (route) => {
    if (route.request().method() !== 'GET' || !route.request().url().includes('tee_time')) return route.fallback()
    const res = await route.fetch()
    const filas = await res.json().catch(() => null) as Array<{ id: string; tee_time: string | null; rondas_libres: { estado: string | null } | null }> | null
    if (!Array.isArray(filas)) return route.fulfill({ response: res })
    for (const g of filas) {
      if (g.id !== grupoId) continue
      g.tee_time = new Date(Date.now() - MINUTOS_SIN_PARTIR * 60_000).toISOString()
      if (g.rondas_libres) g.rondas_libres.estado = RONDA_EN_CURSO
    }
    return route.fulfill({ response: res, json: filas })
  })
  const rutaActividad = `**/api/torneos/${slug}/actividad-de-salidas`
  let cortada = false
  await p.route(rutaActividad, async (route) => {
    if (cortada) return route.abort('internetdisconnected')
    const res = await route.fetch()
    const json = await res.json().catch(() => null) as Actividad | null
    const t = json?.tarjetas?.find((x) => x.grupoId === grupoId)
    if (!json || !t) return route.fulfill({ response: res })
    Object.assign(t, { hoyosJugados: 0, partio: false, ultimaAnotacion: null })
    return route.fulfill({ response: res, json })
  })
  await p.goto(url)
  await irAPaso(p, 'En juego')
  const sinPartir = p.locator('[data-testid="torre-salida"][data-estado="sin_partir"]').filter({ has: p.getByTestId('torre-estado').filter({ hasText: /^Sin partir · \d+/ }) })
  await sinPartir.first().waitFor({ timeout: 40_000 }).catch(() => {})
  if (!(await sinPartir.count())) {
    await foto(p, '60-torre-sin-partir')
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `torre ph: la tarjeta sin hoyos ${MINUTOS_SIN_PARTIR} min después de su hora de salida no aparece «Sin partir · N min»`, evidencia: '60-torre-sin-partir.png' })
  } else {
    await sinPartir.first().scrollIntoViewIfNeeded()
    await foto(p, '60-torre-sin-partir')
    b.log(`OK: torre ph muestra «${(await sinPartir.first().getByTestId('torre-estado').innerText()).trim()}»`)
  }

  cortada = true
  const aviso = p.getByTestId('torre-desactualizada')
  await aviso.waitFor({ timeout: ESPERA_SIN_CONEXION_MS }).catch(() => {})
  await p.evaluate(() => window.scrollTo(0, 0)).catch(() => {})
  await foto(p, '60-torre-sin-conexion')
  if (!(await aviso.count()) || !/Sin conexión/.test(await aviso.innerText())) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'torre ph: con la ruta de la actividad cortada no aparece el aviso «Sin conexión»', evidencia: '60-torre-sin-conexion.png' })
    return
  }
  b.log(`OK: torre ph con la red cortada: «${(await aviso.innerText()).replace(/\s+/g, ' ').trim()}»`)
  await aviso.getByRole('button', { name: 'Reintentar' }).click()
  await p.waitForTimeout(3_000)
  if (!(await aviso.count())) b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'torre ph: «Reintentar» sin red quitó el aviso «Sin conexión»', evidencia: '60-torre-sin-conexion.png' })
  cortada = false
  await aviso.getByRole('button', { name: 'Reintentar' }).click().catch(() => {})
  await aviso.waitFor({ state: 'detached', timeout: 20_000 }).catch(() => {})
  if (await aviso.count()) b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'torre ph: con la red de vuelta, «Reintentar» no quita el aviso «Sin conexión»', evidencia: '60-torre-sin-conexion.png' })
  else b.log('OK: torre ph con la red de vuelta quita el aviso')
}
