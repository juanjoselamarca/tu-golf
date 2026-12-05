import type { Browser, Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, nuevoContexto, type Evento } from '../base'
import { anotarGolpes, irAPaso } from '../comun'
import { PAR_LEONES } from '../oraculo'
import { CORRECCION_M3, esperadoDD, MATCHES_DD, matchDD, TARJETAS_DD } from './datos-dd'
import { filaDe, golpesEnBase, hoyoActual, zonaMatch, type ResultadoSalida1 } from './salidas-dd'

/**
 * Lo del comité y los espectadores en el día difícil: el match finalizado con el torneo en juego (caso 3a), la copa
 * empatada antes y después de cerrar (caso 1), reabrir y corregir (caso 3b) y el punto de golpe del match mixto contra
 * la API y el oráculo (caso 5).
 */

type ApiMatch = { grupo: string; a: { nombre: string; lado: 'A' | 'B' }; b: { nombre: string; lado: 'A' | 'B' }; estado: string; marcador: string; lider: 'a' | 'b' | null; jugados: number; hoyos: Array<{ numero: number; recibeA: number; recibeB: number }> }
type ApiCopa = { lados: Record<'A' | 'B', { nombre: string }>; marcador: { oficial: Record<'A' | 'B', number>; proyectado: Record<'A' | 'B', number>; decidida: 'A' | 'B' | 'empate' | null; virtual: 'A' | 'B' | 'empate' | null }; matches: ApiMatch[] }
const normMarcador = (x: string) => x.replace(/\s+/g, '').replace(/^A\/?S$|^All ?Square$|^Empatado$/i, 'AS').toUpperCase()

export async function leerCopa(page: Page, slug: string, etiqueta: string): Promise<ApiCopa | null> {
  const r = await page.request.get(`/api/torneo/${slug}/live`)
  const j = await r.json().catch(() => null)
  writeFileSync(join(evidenciaDir(), `api-${etiqueta}.json`), JSON.stringify(j, null, 2))
  return (j?.copa ?? null) as ApiCopa | null
}

/** Caso 3a: con el torneo en juego, ¿qué ofrece «Tarjetas» para un match ya finalizado? */
export async function matchFinalizadoEnJuego(org: Page, b: Bitacora, ev: Evento, grupo: string) {
  await org.goto(`/organizador/${ev.slugRyder}/scoring`)
  const fila = org.locator('li').filter({ hasText: grupo })
  await fila.first().waitFor({ timeout: 30_000 })
  await foto(org, 'dd-30-tarjetas-con-match-finalizado')
  const botones = await fila.first().locator('a, button').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || e.textContent || '').trim()))
  b.log(`organizador: con el torneo en juego, ${grupo} (finalizado) ofrece: ${JSON.stringify(botones)}`)
  const corrige = botones.some((t) => /Cambiar anotador|Anotar|Reabrir|Corregir|Editar/i.test(t))
  if (!corrige) {
    b.hallazgo({
      sev: 'P1', rol: 'organizador',
      que: `Con el torneo en juego no hay camino para corregir un match finalizado (${grupo}): «Tarjetas» solo ofrece ${JSON.stringify(botones)}. No hay «Reabrir match» ni «Corregir»; «Cambiar anotador» desaparece al cerrarse la tarjeta. El único camino es «Cerrar torneo» → «Reabrir torneo», que finaliza de golpe los matches que siguen en juego.`,
      evidencia: 'dd-30-tarjetas-con-match-finalizado.png',
      donde: 'src/app/organizador/[slug]/scoring/components/TarjetasDeGrupo.tsx:55-76 (cambiable exige admiteCambioDeAnotador → tarjetaEnCurso, src/lib/data/tournaments/tarjetas-de-grupo.ts:76); closeTournament finaliza todas las rondas_libres (src/lib/data/tournaments/lifecycle.ts:91)',
    })
  }
  // «Ver tarjeta»: lo que ve el comité de un match cerrado.
  const ver = fila.first().getByRole('link', { name: 'Ver tarjeta' })
  if (await ver.count()) {
    await ver.click()
    await org.waitForURL(/\/ronda-libre\//, { timeout: 30_000 })
    await foto(org, 'dd-31-ver-tarjeta-finalizada')
    const editables = await org.getByRole('button', { name: /^Anotar par \d|^\+$/ }).count()
    b.log(`organizador: «Ver tarjeta» de ${grupo} → ${org.url()} con ${editables} controles de golpe`)
  }
}

/** Caso 1: la copa empatada en la API, en el en vivo y en la ficha. `etiqueta`: momento (antes/despues-de-cerrar). */
export async function copaEmpatada(browser: Browser, b: Bitacora, ev: Evento, etiqueta: string, debeSer: 'empate' | 'Junior') {
  const ctx = await nuevoContexto(browser, b, `espectador-${etiqueta}`)
  const p = await ctx.newPage()
  try {
    const copa = await leerCopa(p, ev.slugRyder, `copa-${etiqueta}`)
    const ladoJ = copa?.lados.A.nombre === 'Junior' ? 'A' : 'B'
    const decidida = copa?.marcador.decidida == null ? null : copa.marcador.decidida === 'empate' ? 'empate' : copa.lados[copa.marcador.decidida].nombre
    const of = copa ? `J ${copa.marcador.oficial[ladoJ]} – S ${copa.marcador.oficial[ladoJ === 'A' ? 'B' : 'A']}` : '(sin copa)'
    const textos: Record<string, string> = {}
    for (const [k, url] of [['en-vivo', `/torneo/${ev.slugRyder}/en-vivo`], ['ficha', `/torneo/${ev.slugRyder}`]] as const) {
      await p.goto(url)
      const titular = debeSer === 'empate' ? p.getByText('Copa empatada', { exact: true }) : p.getByText(/Junior gana la copa/)
      const visto = await titular.first().waitFor({ timeout: 20_000 }).then(() => true, () => false)
      await foto(p, `dd-40-copa-${etiqueta}-${k}`)
      const body = (await p.locator('body').innerText()).replace(/\s+/g, ' ')
      writeFileSync(join(evidenciaDir(), `ui-copa-${etiqueta}-${k}.txt`), body)
      textos[k] = visto ? 'OK' : `NO (${(body.match(/Copa[^.]{0,60}|[A-Za-z]+ gana[^.]{0,40}/)?.[0] ?? body.slice(0, 120))})`
      if (!visto) b.hallazgo({ sev: debeSer === 'empate' ? 'P1' : 'P0', rol: 'espectador', que: `${etiqueta}: ${k} no dice «${debeSer === 'empate' ? 'Copa empatada' : 'Junior gana la copa'}» (API decidida=${decidida}, oficial ${of})`, evidencia: `dd-40-copa-${etiqueta}-${k}.png` })
    }
    b.log(`copa ${etiqueta}: API decidida=${decidida} oficial ${of} · en vivo ${textos['en-vivo']} · ficha ${textos.ficha}`)
    if (decidida !== debeSer) b.hallazgo({ sev: 'P0', rol: 'oráculo', que: `${etiqueta}: la API da la copa ${decidida} (oficial ${of}); se esperaba ${debeSer}`, evidencia: `api-copa-${etiqueta}.json` })
    return copa
  } finally {
    await ctx.close()
  }
}

/** «Cerrar torneo» (pestaña Cierre) con su confirmación; espera a que el panel ofrezca «Reabrir torneo». */
export async function cerrarTorneo(org: Page, b: Bitacora, ev: Evento, etiqueta: string): Promise<boolean> {
  await org.goto(ev.ryder)
  await irAPaso(org, 'Cierre')
  const cerrar = org.getByRole('button', { name: 'Cerrar torneo', exact: true })
  if (!(await cerrar.first().waitFor({ timeout: 20_000 }).then(() => true, () => false))) {
    await foto(org, `dd-50-sin-cerrar-${etiqueta}`)
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `${etiqueta}: el panel no ofrece «Cerrar torneo» con los 4 matches finalizados`, evidencia: `dd-50-sin-cerrar-${etiqueta}.png` })
    return false
  }
  await foto(org, `dd-50-antes-de-cerrar-${etiqueta}`)
  await cerrar.first().click()
  await org.getByRole('dialog').getByRole('button', { name: 'Cerrar torneo', exact: true }).click()
  const ok = await org.getByRole('button', { name: 'Reabrir torneo', exact: true }).first().waitFor({ timeout: 30_000 }).then(() => true, () => false)
  await foto(org, `dd-51-cerrado-${etiqueta}`)
  b.log(`organizador: cerrar torneo (${etiqueta}) → ${ok ? 'cerrado (ofrece Reabrir)' : 'sin «Reabrir torneo» a los 30 s'}`)
  if (!ok) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `${etiqueta}: tras «Cerrar torneo» el panel no muestra «Reabrir torneo» en 30 s`, evidencia: `dd-51-cerrado-${etiqueta}.png` })
  return ok
}

/**
 * El comité toma la tarjeta de un match en juego («Cambiar anotador» → «Tomar la tarjeta») y entra a anotarla.
 * Devuelve la zona del match en el scorer, o null (con hallazgo) si el panel no ofrece el camino.
 */
async function tomarTarjeta(org: Page, b: Bitacora, ev: Evento, grupo: string, rol: string, fotoBase: string) {
  await org.goto(`/organizador/${ev.slugRyder}/scoring`)
  const cambiar = org.getByRole('button', { name: `Cambiar anotador de ${grupo}`, exact: true })
  const anotar = org.locator('li').filter({ hasText: grupo }).getByRole('link', { name: 'Anotar', exact: true })
  const yaLaTiene = await cambiar.waitFor({ timeout: 30_000 }).then(() => anotar.count().then((n) => n > 0), () => false)
  // El comité ya la tomó antes (caso 3c): la hoja no deja elegir «Yo» (anota ahora); se entra directo a anotar.
  if (yaLaTiene) return entrarAAnotar(org, grupo)
  if (!(await cambiar.isVisible())) {
    await foto(org, `${fotoBase}-sin-cambiar-anotador`)
    b.hallazgo({ sev: 'P1', rol, que: `Con el torneo reabierto, «Tarjetas» no ofrece «Cambiar anotador» (ni otro camino) para ${grupo}`, evidencia: `${fotoBase}-sin-cambiar-anotador.png` })
    return null
  }
  await cambiar.click()
  const hoja = org.getByRole('dialog', { name: `Quién anota ${grupo}` })
  await hoja.getByRole('button', { name: /^Tomar la tarjeta/ }).first().click()
  await hoja.getByRole('button', { name: /^Tomar la tarjeta/ }).last().click()
  // La hoja confirma con «Listo…» o se cierra sola; en ambos casos la tarjeta queda «Anotas tú».
  const listo = hoja.getByRole('heading', { name: /^Listo/ })
  await Promise.race([listo.waitFor({ timeout: 20_000 }), hoja.waitFor({ state: 'hidden', timeout: 20_000 })]).catch(() => {})
  if (await listo.isVisible()) {
    await org.waitForTimeout(700) // «Cerrar» ignora los toques de los primeros 500 ms (anti toque fantasma)
    await hoja.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  } else if (await hoja.isVisible()) await org.keyboard.press('Escape')
  await hoja.waitFor({ state: 'hidden', timeout: 10_000 }).catch(() => {})
  return entrarAAnotar(org, grupo)
}

/** Desde «Tarjetas», «Anotar» de la tarjeta que el comité ya anota; devuelve la zona del match en el scorer. */
async function entrarAAnotar(org: Page, grupo: string) {
  const anotar = org.locator('li').filter({ hasText: grupo }).getByRole('link', { name: 'Anotar', exact: true })
  await anotar.waitFor({ timeout: 20_000 })
  await anotar.click()
  await org.waitForURL(/\/score-grupo/, { timeout: 30_000 })
  const zona = zonaMatch(org, grupo)
  await zona.waitFor({ timeout: 30_000 })
  await org.getByRole('status').filter({ hasText: 'Actualizando la tarjeta' }).waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {})
  return zona
}

/** Lleva el scorer al hoyo `h` y espera a que sea el actual. */
async function irAlHoyo(org: Page, h: number) {
  if ((await hoyoActual(org)) !== h) await org.getByRole('button', { name: new RegExp(`^Hoyo ${h}\\b`) }).first().click()
  await org.waitForFunction((n) => (document.querySelector('[aria-current="step"]')?.getAttribute('aria-label') ?? '').startsWith(`Hoyo ${n}`), h, { timeout: 15_000 })
}

/** Espera (≤20 s) a que el golpe del jugador en el hoyo llegue a la base; devuelve lo que hay. */
async function esperarGolpeEnBase(org: Page, admin: SupabaseClient, ids: Record<string, string>, ev: Evento, grupo: string, clave: string, h: number, valor: number) {
  const t0 = Date.now()
  let enBase: unknown
  do { enBase = (await golpesEnBase(admin, ids, ev.slugRyder, grupo, clave))[String(h)]; if (Number(enBase) === valor) break; await org.waitForTimeout(1000) } while (Date.now() - t0 < 20_000)
  return enBase
}

const estadosDeLaCopa = (copa: ApiCopa | null) => new Map((copa?.matches ?? []).map((m) => [m.grupo, `${m.marcador} ${m.estado}`]))

/**
 * Caso 3c: con el torneo EN JUEGO (salida 2 sin jugar), el comité reabre SOLO el match ya finalizado desde «Tarjetas»
 * («Reabrir» → hoja → «Reabrir»), toma la tarjeta, corrige el hoyo 9 (un golpe de más; el
 * hoyo y el marcador del oráculo no cambian) y la vuelve a finalizar. Los OTROS matches no cambian de estado en ningún momento.
 */
export async function reabrirUnMatchEnJuego(org: Page, b: Bitacora, ev: Evento, admin: SupabaseClient, ids: Record<string, string>, id: string): Promise<boolean> {
  const m = matchDD(id)
  const rol = 'organizador (reabrir un match)'
  const antes = estadosDeLaCopa(await leerCopa(org, ev.slugRyder, `antes-de-reabrir-${id}`))
  await org.goto(`/organizador/${ev.slugRyder}/scoring`)
  const reabrir = org.getByRole('button', { name: `Reabrir la tarjeta de ${m.grupo}`, exact: true })
  if (!(await reabrir.waitFor({ timeout: 30_000 }).then(() => true, () => false))) {
    await foto(org, `dd-33-sin-reabrir-${id}`)
    b.hallazgo({ sev: 'P1', rol, que: `Con el torneo en juego, «Tarjetas» no ofrece «Reabrir» para ${m.grupo} finalizado`, evidencia: `dd-33-sin-reabrir-${id}.png` })
    return false
  }
  await reabrir.click()
  const hoja = org.getByRole('dialog', { name: `Reabrir ${m.grupo}` })
  await hoja.getByRole('heading', { name: `¿Reabrir ${m.grupo}?` }).waitFor({ timeout: 10_000 })
  await foto(org, `dd-33-hoja-reabrir-${id}`)
  await hoja.getByRole('button', { name: 'Reabrir', exact: true }).click()
  await hoja.waitFor({ state: 'hidden', timeout: 20_000 })
  const cambiar = await org.getByRole('button', { name: `Cambiar anotador de ${m.grupo}`, exact: true }).waitFor({ timeout: 20_000 }).then(() => true, () => false)
  await foto(org, `dd-34-reabierto-${id}`)
  if (!cambiar) {
    b.hallazgo({ sev: 'P1', rol, que: `Tras «Reabrir», ${m.grupo} no vuelve a ofrecer «Cambiar anotador»`, evidencia: `dd-34-reabierto-${id}.png` })
    return false
  }
  const reabierta = estadosDeLaCopa(await leerCopa(org, ev.slugRyder, `reabierto-${id}`))
  const otrosCambiaron = (copa: Map<string, string>) => [...antes].filter(([g, e]) => g !== m.grupo && copa.get(g) !== e).map(([g, e]) => `${g}: ${e} → ${copa.get(g)}`)
  b.log(`${rol}: ${m.grupo} reabierto → ${reabierta.get(m.grupo)} (antes ${antes.get(m.grupo)}); otros: ${[...reabierta].filter(([g]) => g !== m.grupo).map(([g, e]) => `${g} ${e}`).join(' | ')}`)
  if (reabierta.get(m.grupo)?.endsWith('cerrado')) b.hallazgo({ sev: 'P1', rol, que: `Tras «Reabrir», ${m.grupo} sigue «cerrado» en la copa`, evidencia: `api-reabierto-${id}.json` })
  const cambiaronAlReabrir = otrosCambiaron(reabierta)
  if (cambiaronAlReabrir.length) b.hallazgo({ sev: 'P0', rol, que: `Reabrir ${m.grupo} cambió OTROS matches: ${cambiaronAlReabrir.join('; ')}`, evidencia: `api-reabierto-${id}.json` })

  const zona = await tomarTarjeta(org, b, ev, m.grupo, rol, `dd-35-${id}`)
  if (!zona) return false
  const h = 9
  // Se tipeó un golpe de más: el bueno es uno menos. Gana el hoyo igual (el marcador del oráculo no cambia).
  const mal = TARJETAS_DD[id].junior[h - 1] as number
  const bien = mal - 1
  await irAlHoyo(org, h)
  await anotarGolpes(filaDe(org, m.junior, zona), bien, PAR_LEONES[h - 1], { n: 0 }, mal)
  const enBase = await esperarGolpeEnBase(org, admin, ids, ev, m.grupo, m.junior, h, bien)
  await foto(org, `dd-36-corregido-${id}`)
  b.log(`${rol}: hoyo ${h} de ${m.junior} corregido ${mal}→${bien}; base ${enBase}`)
  if (Number(enBase) !== bien) b.hallazgo({ sev: 'P0', rol, que: `La corrección del hoyo ${h} de ${m.grupo} (${mal}→${bien}) no llegó a la base en 20 s (base ${enBase})`, evidencia: `dd-36-corregido-${id}.png` })
  const ok = await finalizarZona(org, b, m.grupo, rol)
  await foto(org, `dd-37-refinalizado-${id}`)
  const despues = estadosDeLaCopa(await leerCopa(org, ev.slugRyder, `refinalizado-${id}`))
  b.log(`${rol}: ${m.grupo} re-finalizado ${ok} → ${despues.get(m.grupo)} (antes de reabrir ${antes.get(m.grupo)})`)
  if (!ok) b.hallazgo({ sev: 'P1', rol, que: `${m.grupo} reabierto no se pudo volver a finalizar`, evidencia: `dd-37-refinalizado-${id}.png` })
  else if (despues.get(m.grupo) !== antes.get(m.grupo)) b.hallazgo({ sev: 'P0', rol, que: `${m.grupo} re-finalizado quedó «${despues.get(m.grupo)}»; antes de reabrir era «${antes.get(m.grupo)}»`, evidencia: `api-refinalizado-${id}.json` })
  const cambiaronAlFinal = otrosCambiaron(despues)
  if (cambiaronAlFinal.length) b.hallazgo({ sev: 'P0', rol, que: `Reabrir y re-finalizar ${m.grupo} cambió OTROS matches: ${cambiaronAlFinal.join('; ')}`, evidencia: `api-refinalizado-${id}.json` })
  return ok
}

/** Finaliza el match de la zona (botón «Finalizar match N» → hoja «Finalizar»). true si se vio «Match finalizado.». */
async function finalizarZona(org: Page, b: Bitacora, grupo: string, rol: string) {
  const zona = zonaMatch(org, grupo)
  const fin = zona.getByRole('button', { name: `Finalizar ${grupo.toLowerCase()}`, exact: true })
  if (!(await fin.waitFor({ timeout: 15_000 }).then(() => true, () => false))) { b.log(`${rol}: ${grupo} no ofrece «Finalizar»`); return false }
  await fin.click()
  await org.getByRole('button', { name: 'Finalizar', exact: true }).click()
  // Con una sola tarjeta en la pantalla, al finalizar el scorer salta al en vivo del match; con más, muestra el aviso.
  return Promise.any([
    zona.getByText('Match finalizado.').waitFor({ timeout: 20_000 }),
    org.waitForURL(/\/en-vivo\?match=/, { timeout: 20_000 }),
  ]).then(() => true, () => false)
}

/**
 * Caso 3b: el comité corrige un hoyo de un match ya finalizado por el único camino que existe: Cerrar torneo →
 * Reabrir torneo → Tarjetas → «Cambiar anotador» → «Tomar la tarjeta» → anotar el hoyo bueno → Finalizar match →
 * (volver a finalizar los demás si el reabrir los dejó en juego) → Cerrar torneo.
 */
export async function corregirTrasFinalizar(org: Page, b: Bitacora, ev: Evento, admin: SupabaseClient, ids: Record<string, string>): Promise<boolean> {
  const m3 = matchDD('M3')
  const rol = 'organizador (corrección)'
  await org.goto(ev.ryder)
  await irAPaso(org, 'Cierre')
  const reabrir = org.getByRole('button', { name: 'Reabrir torneo', exact: true }).first()
  if (!(await reabrir.waitFor({ timeout: 20_000 }).then(() => true, () => false))) {
    await foto(org, 'dd-60-sin-reabrir')
    b.hallazgo({ sev: 'P1', rol, que: 'El torneo cerrado no ofrece «Reabrir torneo» en la pestaña Cierre', evidencia: 'dd-60-sin-reabrir.png' })
    return false
  }
  await reabrir.click()
  await org.getByRole('dialog').getByRole('button', { name: 'Reabrir torneo', exact: true }).click()
  await reabrir.waitFor({ state: 'hidden', timeout: 30_000 })
  await foto(org, 'dd-60-reabierto')
  // ¿Qué le queda al espectador con el torneo reabierto? (reopenTournament deja TODAS las tarjetas en curso)
  const copaReabierta = await leerCopa(org, ev.slugRyder, 'reabierto')
  const estados = (copaReabierta?.matches ?? []).map((m) => `${m.grupo} ${m.marcador} ${m.estado}`).join(' | ')
  b.log(`${rol}: torneo reabierto; copa decidida=${copaReabierta?.marcador.decidida} oficial J ${copaReabierta?.marcador.oficial.A} – S ${copaReabierta?.marcador.oficial.B}; ${estados}`)
  const reabiertos = (copaReabierta?.matches ?? []).filter((m) => m.estado !== 'cerrado' && m.grupo !== m3.grupo)
  if (reabiertos.length) {
    b.hallazgo({
      sev: 'P1', rol,
      que: `Reabrir el torneo para corregir UN match deja en juego los ${reabiertos.length + 1} matches (${estados}); la copa deja de estar decidida (decidida=${copaReabierta?.marcador.decidida}) para el espectador y «Cerrar torneo» desaparece hasta volver a finalizar cada tarjeta a mano`,
      evidencia: 'dd-60-reabierto.png · api-reabierto.json',
      donde: 'src/lib/data/tournaments/lifecycle.ts:153-157 (reabre todas las rondas_libres) · TournamentActionsBar.tsx:160 (Cerrar solo con allRoundsClosed)',
    })
  }

  const zona = await tomarTarjeta(org, b, ev, m3.grupo, rol, 'dd-61')
  if (!zona) return false
  await foto(org, 'dd-62-org-tomo-la-tarjeta')
  const h = CORRECCION_M3.hoyo
  await irAlHoyo(org, h)
  await foto(org, 'dd-63-org-en-el-hoyo-a-corregir')
  await anotarGolpes(filaDe(org, m3.junior, zona), CORRECCION_M3.bien, PAR_LEONES[h - 1], { n: 0 }, CORRECCION_M3.mal)
  const t0 = Date.now()
  let enBase: unknown
  do { enBase = (await golpesEnBase(admin, ids, ev.slugRyder, m3.grupo, m3.junior))[String(h)]; if (Number(enBase) === CORRECCION_M3.bien) break; await org.waitForTimeout(1000) } while (Date.now() - t0 < 20_000)
  await foto(org, 'dd-64-org-corregido')
  b.log(`${rol}: hoyo ${h} de ${m3.junior} corregido ${CORRECCION_M3.mal}→${CORRECCION_M3.bien}; base ${enBase}`)
  if (Number(enBase) !== CORRECCION_M3.bien) b.hallazgo({ sev: 'P0', rol, que: `La corrección del hoyo ${h} (${CORRECCION_M3.mal}→${CORRECCION_M3.bien}) no llegó a la base en 20 s (base ${enBase})`, evidencia: 'dd-64-org-corregido.png' })
  const ok3 = await finalizarZona(org, b, m3.grupo, rol)
  await foto(org, 'dd-65-org-refinalizado')
  b.log(`${rol}: ${m3.grupo} re-finalizado ${ok3}`)

  // Los demás matches que el reabrir dejó en juego: el comité los vuelve a finalizar uno por uno para poder cerrar.
  for (const m of MATCHES_DD.filter((x) => reabiertos.some((r) => r.grupo === x.grupo))) {
    const z = await tomarTarjeta(org, b, ev, m.grupo, rol, `dd-66-${m.id}`)
    const ok = z ? await finalizarZona(org, b, m.grupo, rol) : false
    b.log(`${rol}: ${m.grupo} vuelto a finalizar tras reabrir: ${ok}`)
    if (!ok) { await foto(org, `dd-66-${m.id}-no-refinaliza`); b.hallazgo({ sev: 'P1', rol, que: `Tras reabrir, ${m.grupo} no se pudo volver a finalizar`, evidencia: `dd-66-${m.id}-no-refinaliza.png` }) }
  }
  return true
}


/** Caso 5 + oráculo: cada match contra la API (marcador, golpes por hoyo) y el punto de golpe de la pantalla del mixto. */
export function compararDD(b: Bitacora, copa: ApiCopa | null, corregido: boolean, s1: ResultadoSalida1 | null) {
  const e = esperadoDD(corregido)
  const varones = esperadoDD(corregido, false)
  writeFileSync(join(evidenciaDir(), `oraculo-${corregido ? 'corregido' : 'inicial'}.json`), JSON.stringify(e, (_, v) => (v instanceof Map ? Object.fromEntries(v) : v), 2))
  if (!copa) { b.hallazgo({ sev: 'P0', rol: 'oráculo', que: 'La API en vivo no trae la copa' }); return }
  const ok: string[] = []
  for (const [k, m] of MATCHES_DD.entries()) {
    const esp = e.matches[k]
    const am = copa.matches.find((x) => x.grupo === m.grupo)
    if (!am) { b.hallazgo({ sev: 'P0', rol: 'oráculo', que: `${m.id}: el match no está en la copa` }); continue }
    const ganadorApi = am.lider ? copa.lados[am[am.lider].lado].nombre : null
    const linea = `${m.id} oráculo ${esp.ganadorLado ?? 'AS'} ${esp.r.texto} · API ${ganadorApi ?? 'AS'} ${am.marcador} (${am.estado}, ${am.jugados} hoyos)`
    if (normMarcador(am.marcador) !== normMarcador(esp.r.texto) || ganadorApi !== esp.ganadorLado) {
      const conVarones = varones.matches[k]
      const pista = m.id === 'M1' && normMarcador(am.marcador) === normMarcador(conVarones.r.texto) ? ' — coincide con la tabla de SI de VARONES: no usó la del que recibe (LB-22)' : ''
      b.hallazgo({ sev: 'P0', rol: 'oráculo', que: `${m.id}: resultado distinto. ${linea}${pista}`, evidencia: 'api-*.json', donde: 'src/golf/' })
    } else ok.push(linea)
    if (am.estado !== 'cerrado') b.hallazgo({ sev: 'P1', rol: 'oráculo', que: `${m.id}: terminado pero «${am.estado}» en la copa`, evidencia: 'api-*.json' })
  }
  // Caso 5: hoyo a hoyo, golpes que recibe Carla (senior) en la API, en la pantalla del anotador y en el oráculo.
  const m1 = MATCHES_DD[0], esp1 = e.matches[0]
  const am1 = copa.matches.find((x) => x.grupo === m1.grupo)
  if (am1) {
    const ladoSenior = am1.a.nombre.startsWith('Carla') ? 'A' : 'B'
    const filas: string[] = []
    let difiere = false
    for (let h = 1; h <= 9; h++) {
      const hoyoApi = am1.hoyos.find((x) => x.numero === h)
      const api = hoyoApi ? (ladoSenior === 'A' ? hoyoApi.recibeA : hoyoApi.recibeB) : null
      const ora = esp1.golpesEn.get(h) ?? 0
      const ui = s1?.golpesUi[h]?.senior ?? null
      const uiJ = s1?.golpesUi[h]?.junior ?? 0
      const bien = api === ora && (ui == null || ui === ora) && uiJ === 0
      if (!bien) difiere = true
      filas.push(`h${h}: oráculo ${ora} · API ${api} · pantalla ${ui}${uiJ ? ` (¡Tomás ${uiJ}!)` : ''}${bien ? '' : '  ✗'}`)
    }
    writeFileSync(join(evidenciaDir(), 'caso5-golpes-por-hoyo.txt'), filas.join('\n'))
    b.log(`caso 5 (mixto, CH ${esp1.ch.join(' vs ')}, recibe ${esp1.recibe}): ${filas.join(' | ')}`)
    if (difiere) b.hallazgo({ sev: 'P0', rol: 'oráculo', que: `Match mixto: el punto de golpe no coincide hoyo a hoyo entre pantalla, API y oráculo (tabla DAMAS del que recibe): ${filas.filter((f) => f.endsWith('✗')).join('; ')}`, evidencia: 'caso5-golpes-por-hoyo.txt, dd-s1-h*.png', donde: 'src/golf/ronda-libre/tabla-si-del-match.ts' })
  }
  b.log(`oráculo DD (${corregido ? 'corregido' : 'inicial'}): ${ok.join(' | ')}`)
}
