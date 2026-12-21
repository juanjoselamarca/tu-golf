import { expect, type BrowserContext, type Locator, type Page } from '@playwright/test'
import { Bitacora, foto, type Evento } from './base'
import { jugador, MATCHES, PAREJAS } from './datos'
import { TAP_COOLDOWN_MS } from '../../../src/hooks/useTapGuard'

/** Piezas que comparten las etapas del LB Open: nombres, toques contados y los gestos del organizador y del anotador. */

export const nombreMatch = (k: number) => (MATCHES[k].valor === 2 ? 'Capitanes' : `Match ${k + 1}`)
/**
 * El botón de la portada para una salida que se anota en una pantalla (oráculo del caso LB Open, a mano a propósito):
 * «Match 3 y 4» (lo común una vez) o «P1 Lamarca y P2 Undurraga» (sin palabra común).
 */
export function nombresDeLaSalida(nombres: string[]): string {
  if (nombres.length === 1) return nombres[0]
  const [a, b] = nombres.map((n) => n.split(' '))
  if (nombres.length === 2 && a.length > 1 && b.length > 1 && a[0] === b[0]) return `${a[0]} ${a.slice(1).join(' ')} y ${b.slice(1).join(' ')}`
  return `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

export const nombrePareja = (id: string) => {
  const p = PAREJAS.find((x) => x.id === id)!
  return `${id} ${jugador(p.hijo).nombre.split(' ').pop()}`
}
export const primerNombre = (clave: string) => jugador(clave).nombre.split(' ')[0]
export const slugDe = (u: string) => u.split('/organizador/')[1].split('/')[0]

/**
 * Une dos torneos ya creados en un evento (el Padre-Hijo junto al Ryder, el Ryder arriba) por la misma API que usa la
 * app, con la sesión del organizador. Desde el 9-dic la UI ya no tiene «Vincular» (el evento nace desde Nuevo torneo →
 * «Evento de dos torneos»): estas simulaciones crean los torneos sueltos para medir el día de juego, no la creación,
 * que la mide `simulacion-lb-perfiles`. Devuelve el link limpio de la portada.
 */
export async function unirEnEvento(p: Page, urlDelSegundo: string, nombreDelPrimero: string, nombreDelEvento: string): Promise<string> {
  const slug = slugDe(urlDelSegundo)
  const leido = await p.request.get(`/api/torneos/${slug}/dos-formatos`)
  expect(leido.ok(), `leer candidatos de ${slug}`).toBe(true)
  const { candidatos } = (await leido.json()) as { candidatos: Array<{ id: string; name: string }> }
  const primero = candidatos.find((c) => c.name === nombreDelPrimero)
  expect(primero, `«${nombreDelPrimero}» entre los torneos libres`).toBeTruthy()
  const r = await p.request.post(`/api/torneos/${slug}/dos-formatos`, { data: { otroTorneoId: primero!.id, nombre: nombreDelEvento, esteArriba: false } })
  expect(r.ok(), `unir en evento: ${r.status()}`).toBe(true)
  const { vinculo } = (await r.json()) as { vinculo: { slug: string } | null }
  expect(vinculo?.slug).toBeTruthy()
  return `/evento/${vinculo!.slug}`
}

/** Toques contados por tarea (cada click de un dedo). */
export const toques: Array<{ rol: string; tarea: string; n: number }> = []
export async function tocar(l: Locator, cont: { n: number }) {
  await l.click()
  cont.n++
}

const CLAVE_DEL_PASO = { Preparar: 'preparar', Inscritos: 'inscritos', Grupos: 'grupos', 'En juego': 'en_juego', Cierre: 'cierre' } as const

/** El panel del organizador va por pestañas (`?paso=`, diseño v26): cada sección vive en la suya. */
export async function irAPaso(p: Page, etiqueta: 'Preparar' | 'Inscritos' | 'Grupos' | 'En juego' | 'Cierre') {
  const tab = p.getByRole('tab', { name: etiqueta, exact: true })
  // Antes de iniciar, Preparar es el panel v4 (sin pestañas a la vista): se entra a la pestaña por la URL.
  if (!(await tab.count())) {
    const url = new URL(p.url())
    url.searchParams.set('paso', CLAVE_DEL_PASO[etiqueta])
    await p.goto(url.toString())
  } else {
    await tab.click()
  }
  // Esperar ESA pestaña (no cualquier `paso=`: la URL ya traía el de la anterior y el conteo de filas corría antes
  // del render, sin esperar). Después, su panel visible.
  await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 })
  await p.getByRole('tabpanel').waitFor({ timeout: 10_000 })
}

/** v26: el equipo, el grupo y WD/DQ viven al abrir la fila del inscrito («Opciones de X»). */
export async function abrirFila(p: Page, nombre: string) {
  const boton = p.getByRole('button', { name: `Opciones de ${nombre}`, exact: true })
  if (!(await boton.count())) return
  if ((await boton.getAttribute('aria-expanded')) !== 'true') await boton.click()
}

export async function crearGrupos(p: Page, b: Bitacora, nombres: string[], horas: Array<string | null> = []) {
  // Agregar es un toque: la app lo nombra («Match 3», «Equipo 3») y queda al final. El nombre propio («Capitanes»,
  // «P1 Lamarca») se escribe tocando el nombre en su card; la hora, en el campo de la card.
  const nombresEnCards = p.getByRole('button', { name: /^Cambiar el nombre de / })
  for (const [k, n] of nombres.entries()) {
    const antes = await nombresEnCards.count()
    await p.getByRole('button', { name: /^Agregar (grupo|equipo|pareja|match)$/ }).click()
    await expect(nombresEnCards).toHaveCount(antes + 1, { timeout: 10_000 }).catch(() => b.log(`grupo ${n}: no apareció la card`))
    await nombresEnCards.last().click()
    const campo = p.getByRole('textbox', { name: /^Nombre de / })
    await campo.fill(n)
    await campo.press('Enter')
    await p.getByRole('button', { name: `Cambiar el nombre de ${n}`, exact: true }).waitFor({ timeout: 10_000 })
      .catch(() => b.log(`grupo ${n}: no quedó con su nombre`))
    // Con la misma hora, dos parejas son una salida y el organizador puede darle las dos tarjetas a un mismo anotador.
    if (horas[k]) {
      const hora = p.getByLabel(`Hora de salida de ${n}`, { exact: true })
      await hora.fill(horas[k]!)
      await hora.blur()
      await p.waitForTimeout(700)
    }
    await p.getByRole('option', { name: n }).first().waitFor({ state: 'attached', timeout: 10_000 }).catch(() => b.log(`grupo ${n}: no apareció en los selects`))
  }
}

export async function asignarGrupo(p: Page, b: Bitacora, clave: string, grupo: string) {
  await abrirFila(p, jugador(clave).nombre)
  const sel = p.getByRole('combobox', { name: `Grupo de ${jugador(clave).nombre}`, exact: true })
  if (!(await sel.count())) { b.hallazgo({ sev: 'P1', rol: 'organizador', que: `sin selector de grupo para ${jugador(clave).nombre}` }); return }
  await sel.selectOption({ label: grupo }).catch((e) => b.log(`asignar ${clave}: ${e}`))
  await p.waitForTimeout(700)
}

/** Torneo con tees por jugador: el organizador asigna el tee de cada inscrito en el panel (la inscripción no lo pide). */
export async function asignarTees(p: Page, b: Bitacora, claves: string[], torneo: string) {
  const sinAsignar: string[] = []
  for (const clave of claves) {
    const jj = jugador(clave)
    const sel = p.getByRole('combobox', { name: `Tee de ${jj.nombre}` })
    if (!(await sel.count())) { sinAsignar.push(jj.nombre); continue }
    const opciones = await sel.locator('option').evaluateAll((os) => os.map((o) => ({ v: (o as HTMLOptionElement).value, t: (o.textContent ?? '').trim().toLowerCase() })))
    const nombreTee = jj.tee === 'negras' ? 'negr' : jj.tee
    const delTee = opciones.filter((o) => o.v && o.t.startsWith(nombreTee))
    const op = (jj.genero === 'F' ? delTee.find((o) => o.t.includes('damas')) : delTee.find((o) => !o.t.includes('damas'))) ?? delTee[0]
    if (!op) { b.log(`${torneo}: sin tee «${jj.tee}» para ${jj.nombre}; opciones ${JSON.stringify(opciones.map((o) => o.t))}`); sinAsignar.push(jj.nombre); continue }
    await sel.selectOption(op.v)
    await p.waitForTimeout(500)
  }
  if (sinAsignar.length) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `${torneo}: no se pudo asignar el tee a ${sinAsignar.join(', ')}` })
  else b.log(`${torneo}: tee asignado a los ${claves.length} en el panel`)
}

export async function iniciar(p: Page, b: Bitacora, nombre: string): Promise<string> {
  // «Revisar e iniciar» abre la hoja que revisa qué falta (v26); su botón «Iniciar torneo» es la confirmación.
  await p.getByRole('button', { name: 'Revisar e iniciar' }).click()
  const hoja = p.getByRole('dialog', { name: 'Revisar' })
  await hoja.getByRole('heading', { name: 'Listo' }).waitFor({ timeout: 20_000 }).catch(() => {})
  const confirmar = hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })
  const habilitado = await confirmar.isEnabled()
  const motivo = habilitado ? '' : (await hoja.innerText()).replace(/\s+/g, ' ')
  b.log(`${nombre}: iniciar habilitado=${habilitado} hoja=${motivo}`)
  if (habilitado) {
    await confirmar.click()
    // Si el servidor ve un sin índice que la hoja no mostró, vuelve a preguntar con el modal de siempre.
    await p.getByRole('button', { name: 'Iniciar torneo', exact: true }).click({ timeout: 3000 }).catch(() => {})
    // Esperar a que el inicio TERMINE (la pestaña «En juego» existe siempre: no sirve de señal). Irse antes corta
    // el inicio a medio camino y el torneo queda sin partir.
    // En un torneo del evento el chip dice «Armando lista»; suelto, «Inscripciones abiertas».
    await p.getByText(/^(Inscripciones abiertas|Armando lista)$/).first().waitFor({ state: 'hidden', timeout: 90_000 })
      .catch(() => b.log(`${nombre}: a los 90 s sigue sin iniciar (chip de inscripción a la vista)`))
    await p.waitForTimeout(2000)
  } else {
    await hoja.getByRole('button', { name: 'Cerrar', exact: true }).click()
  }
  return motivo
}

/** Cierra cualquier hoja que tape la tarjeta al entrar (cuenta el toque). */
async function despejarDialogo(p: Page, cont: { n: number }, b: Bitacora, rol: string) {
  const dlg = p.getByRole('dialog')
  if (await dlg.first().isVisible().catch(() => false)) {
    const txt = (await dlg.first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)
    b.log(`${rol}: diálogo al entrar «${txt}»`)
    await dlg.first().getByRole('button').last().click({ timeout: 3000 }).catch(() => {})
    cont.n++
    await p.waitForTimeout(400)
  }
}

/** El anotador abre el link del evento (/evento/<slug>) y llega a su tarjeta: directo si anota una sola pantalla. */
export async function entrarATarjeta(ctx: BrowserContext, b: Bitacora, ev: Evento, rol: string, grupo: string, fotoNombre?: string, sinSesion?: { email: string; clave: string }): Promise<{ p: Page; n: number }> {
  const p = await ctx.newPage()
  const cont = { n: 0 }
  await p.goto(ev.portada)
  const enTarjeta = /\/ronda-libre\//
  if (sinSesion) {
    // El anotador que llega sin sesión: un botón («¿Anotas? Ingresa») → entra → cae en su tarjeta, sin volver a buscar el link.
    if (fotoNombre) await foto(p, `${fotoNombre}-sin-sesion`)
    await tocar(p.getByRole('link', { name: '¿Anotas? Ingresa', exact: true }), cont)
    await p.locator('input[type="email"]').first().fill(sinSesion.email)
    await p.locator('input[placeholder="Tu contraseña"]').first().fill(sinSesion.clave)
    await tocar(p.locator('button[type="submit"]').first(), cont)
    await p.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 45_000 })
  }
  // Con UNA pantalla en curso el link lo deja directo en su tarjeta (cero toques); con más, la portada da un botón por
  // pantalla («Anotar <grupo>»).
  const link = p.getByRole('link', { name: `Anotar ${grupo}`, exact: true })
  await Promise.race([p.waitForURL(enTarjeta, { timeout: 30_000 }), link.waitFor({ timeout: 30_000 })]).catch(() => {})
  if (enTarjeta.test(p.url())) b.log(`${rol}: el link del evento lo dejó directo en su tarjeta (${cont.n} toques)`)
  else {
    if (fotoNombre) await foto(p, `${fotoNombre}-portada`)
    const botones = await p.getByRole('link', { name: /^Anotar / }).count()
    // Una sola pantalla que anotar y aun así quedó en la portada: la entrada directa falló (decisión de Juanjo: 0 toques).
    if (botones === 1) b.hallazgo({ sev: 'P0', rol, que: `Con una sola pantalla en curso, el link del evento lo dejó en la portada en vez de su tarjeta (${grupo})`, evidencia: `${fotoNombre}-portada.png` })
    else b.log(`${rol}: ${botones} pantallas en curso → la portada le da un botón por pantalla`)
    if (!(await link.count())) {
      b.hallazgo({ sev: 'P0', rol, que: `El link del evento no lleva a su anotador a la tarjeta de ${grupo}`, evidencia: `${fotoNombre}-portada.png` })
      throw new Error(`sin Anotar ${grupo}`)
    }
    await tocar(link, cont)
    await p.waitForURL(enTarjeta, { timeout: 30_000 })
  }
  await p.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
  await p.waitForTimeout(1500)
  await despejarDialogo(p, cont, b, rol)
  if (fotoNombre) await foto(p, `${fotoNombre}-tarjeta`)
  return { p, n: cont.n }
}

/** Tarjeta de un jugador (o la del equipo) dentro de la pantalla de anotar; `dentro`: solo en esa tarjeta de match. */
export function tarjetaDe(p: Page, nombre: string | null, dentro?: Locator): Locator {
  const conControles = p.getByRole('button', { name: '+', exact: true })
  if (!nombre) return dentro ?? p.locator('main')
  return (dentro ?? p).locator('div').filter({ has: p.getByText(new RegExp(`\\b${nombre}\\b`)) }).filter({ has: conControles }).last()
}

/**
 * El organizador, en «Tarjetas» del panel, le pasa la tarjeta de `grupo` a `anotador` (#945): «Cambiar anotador de …»
 * → el jugador → «Pasarle la tarjeta a …» → «Listo» → Cerrar. `fotos`: [al elegir, al quedar elegido].
 */
export async function pasarTarjeta(p: Page, grupo: string, anotador: string, cont: { n: number }, fotos?: [string, string]) {
  await tocar(p.getByRole('button', { name: `Cambiar anotador de ${grupo}`, exact: true }), cont)
  const quien = p.getByRole('group', { name: 'Quién anota' })
  await tocar(quien.getByRole('button', { name: new RegExp(`^${jugador(anotador).nombre}`) }), cont)
  if (fotos) await foto(p, fotos[0])
  await tocar(p.getByRole('button', { name: /^Pasarle la tarjeta a / }), cont)
  const hoja = p.getByRole('dialog', { name: `Quién anota ${grupo}` })
  await hoja.getByRole('heading', { name: /^Listo: ahora anota/ }).waitFor({ timeout: 20_000 })
  if (fotos) await foto(p, fotos[1])
  await p.waitForTimeout(700) // «Cerrar» ignora los toques de los primeros 500 ms (GRACIA_CIERRE_HECHO_MS, anti toque fantasma)
  await tocar(hoja.getByRole('button', { name: 'Cerrar', exact: true }).last(), cont)
  await hoja.waitFor({ state: 'hidden', timeout: 10_000 })
}

/**
 * Lleva el número de la tarjeta a `gross`. Sin anotar parte en el par gris («Par N, sin anotar» para el lector) y +/−
 * parten de él. El par se guarda explícito con «+» y «−», sin depender de que
 * «Siguiente» lo confirme: el último hoyo de un match decidido no tiene «Siguiente». `desde`: lo que ya tenía.
 */
export async function anotarGolpes(card: Locator, gross: number, par: number, cont: { n: number }, desde?: number) {
  let actual = desde
  if (actual == null) {
    await card.getByText(`Par ${par}, sin anotar`, { exact: true }).waitFor({ state: 'attached', timeout: 20_000 })
    if (gross === par) {
      await tocar(card.getByRole('button', { name: '+', exact: true }), cont)
      await tocar(card.getByRole('button', { name: '−', exact: true }), cont)
      return
    }
    actual = par
  }
  const dif = gross - actual
  for (let k = 0; k < Math.abs(dif); k++) await tocar(card.getByRole('button', { name: dif > 0 ? '+' : '−', exact: true }), cont)
}

export async function siguiente(p: Page, cont: { n: number }) {
  await tocar(p.getByRole('button', { name: /^Siguiente/ }), cont)
  await p.waitForTimeout(500)
}

export async function finalizar(p: Page, b: Bitacora, rol: string, cont: { n: number }, fotoNombre: string) {
  // Match decidido antes del 9: «Finalizar match» (02-dic); en la copa, «Finalizar match N» al pie de su tarjeta.
  const fin = p.getByRole('button', { name: /^Finalizar (ronda|match)( \d+)?$/ })
  if (!(await fin.isVisible().catch(() => false))) {
    await foto(p, `${fotoNombre}-sin-finalizar`)
    // Como en la cancha: avanza con «Siguiente» por los hoyos que no se juegan hasta encontrar cómo terminar.
    let saltos = 0
    while (saltos < 9 && !(await fin.isVisible().catch(() => false))) {
      const sig = p.getByRole('button', { name: /^Siguiente/ })
      if (!(await sig.isVisible().catch(() => false))) break
      await tocar(sig, cont); saltos++
      await p.waitForTimeout(TAP_COOLDOWN_MS)
    }
    const aparece = await fin.isVisible().catch(() => false)
    b.hallazgo({ sev: 'P1', rol, que: `Match decidido antes del 9 y el anotador no ve «Finalizar ronda» ni el resultado del match en la tarjeta; ${aparece ? `aparece recién tras ${saltos} «Siguiente» por hoyos que no se juegan` : 'tampoco avanzando hasta el último hoyo'}. Mientras no finaliza, la copa lo deja «por cerrar» y el marcador oficial no lo suma.`, evidencia: `${fotoNombre}-sin-finalizar.png` })
    if (!aparece) return
  }
  await tocar(fin, cont)
  await p.waitForTimeout(600)
  await foto(p, `${fotoNombre}-hoja-finalizar`)
  await tocar(p.getByRole('button', { name: /^(Finalizar|Terminar)/ }).last(), cont)
  await p.waitForURL((u) => !u.pathname.endsWith('/score-grupo') && !u.pathname.endsWith('/score'), { timeout: 30_000 }).catch(() => {})
  await p.waitForTimeout(2500)
  await foto(p, `${fotoNombre}-tras-finalizar`)
  b.log(`${rol}: tras finalizar → ${p.url()}`)
}
