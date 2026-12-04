import { expect, type Browser, type BrowserContext, type Locator, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, login, nuevoContexto, type Evento } from './base'
import { email, jugador, limpiar, MATCHES, PAREJAS, TARJETAS_PH, TARJETAS_RYDER } from './datos'
import { esperado } from './esperado'
import { PAR_LEONES } from './oraculo'

/**
 * Etapas del LB Open después de la inscripción: armado (Ryder y Padre-Hijo), anotadores, juego en paralelo con
 * espectadores, comparación con el oráculo y cierre. Todo por la UI, como en la cancha, salvo el HCP del comité
 * (por SQL: su UI está en un PR sin mergear) y las lecturas de control.
 */

const nombreMatch = (k: number) => (MATCHES[k].valor === 2 ? 'Capitanes' : `Match ${k + 1}`)
const nombrePareja = (id: string) => {
  const p = PAREJAS.find((x) => x.id === id)!
  return `${id} ${jugador(p.hijo).nombre.split(' ').pop()}`
}
const primerNombre = (clave: string) => jugador(clave).nombre.split(' ')[0]
const slugDe = (u: string) => u.split('/organizador/')[1].split('/')[0]

/** Toques contados por tarea (cada click de un dedo). */
export const toques: Array<{ rol: string; tarea: string; n: number }> = []
async function tocar(l: Locator, cont: { n: number }) {
  await l.click()
  cont.n++
}

/** El panel del organizador va por pestañas (`?paso=`, diseño v26): cada sección vive en la suya. */
async function irAPaso(p: Page, etiqueta: 'Preparar' | 'Inscritos' | 'Grupos' | 'En juego' | 'Cierre') {
  const tab = p.getByRole('tab', { name: etiqueta, exact: true })
  await tab.click()
  // Esperar ESA pestaña (no cualquier `paso=`: la URL ya traía el de la anterior y el conteo de filas corría antes
  // del render, sin esperar). Después, su panel visible.
  await expect(tab).toHaveAttribute('aria-selected', 'true', { timeout: 10_000 })
  await p.getByRole('tabpanel').waitFor({ timeout: 10_000 })
  await p.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
}

async function crearGrupos(p: Page, b: Bitacora, nombres: string[], horas: Array<string | null> = []) {
  for (const [k, n] of nombres.entries()) {
    // «Hora de salida (opc.)»: el input no tiene nombre accesible (hallazgo a11y); va justo después del nombre. Con la
    // misma hora, dos parejas son una salida y el organizador puede darle las dos tarjetas a un mismo anotador.
    if (horas[k]) await p.getByRole('textbox', { name: /^Ej: (Grupo|Equipo) 1$/ }).locator('xpath=following::input[1]').fill(horas[k]!)
    // Ryder: «Ej: Grupo 1» / «Crear grupo»; scramble: «Ej: Equipo 1» / «Crear equipo».
    await p.getByRole('textbox', { name: /^Ej: (Grupo|Equipo) 1$/ }).fill(n)
    await p.getByRole('button', { name: /^Crear (grupo|equipo)$/ }).click()
    await p.getByRole('option', { name: n }).first().waitFor({ state: 'attached', timeout: 10_000 }).catch(() => b.log(`grupo ${n}: no apareció en los selects`))
  }
}

/** v26: el equipo, el grupo y WD/DQ viven al abrir la fila del inscrito («Opciones de X»). */
async function abrirFila(p: Page, nombre: string) {
  const boton = p.getByRole('button', { name: `Opciones de ${nombre}`, exact: true })
  if (!(await boton.count())) return
  if ((await boton.getAttribute('aria-expanded')) !== 'true') await boton.click()
}

async function asignarGrupo(p: Page, b: Bitacora, clave: string, grupo: string) {
  await abrirFila(p, jugador(clave).nombre)
  const sel = p.getByRole('combobox', { name: `Grupo de ${jugador(clave).nombre}`, exact: true })
  if (!(await sel.count())) { b.hallazgo({ sev: 'P1', rol: 'organizador', que: `sin selector de grupo para ${jugador(clave).nombre}` }); return }
  await sel.selectOption({ label: grupo }).catch((e) => b.log(`asignar ${clave}: ${e}`))
  await p.waitForTimeout(700)
}

/** Torneo con tees por jugador: el organizador asigna el tee de cada inscrito en el panel (la inscripción no lo pide). */
async function asignarTees(p: Page, b: Bitacora, claves: string[], torneo: string) {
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

async function iniciar(p: Page, b: Bitacora, nombre: string): Promise<string> {
  // «Iniciar torneo (N jugadores)» abre la hoja que revisa qué falta (v26); su botón «Iniciar torneo» es la confirmación.
  await p.getByRole('button', { name: /^Iniciar torneo \(/ }).click()
  const hoja = p.getByRole('dialog', { name: 'Iniciar torneo' })
  await hoja.getByText(/jugador/).first().waitFor({ timeout: 20_000 }).catch(() => {})
  const confirmar = hoja.getByRole('button', { name: 'Iniciar torneo', exact: true })
  const habilitado = await confirmar.isEnabled()
  const motivo = habilitado ? '' : (await hoja.innerText()).replace(/\s+/g, ' ')
  b.log(`${nombre}: iniciar habilitado=${habilitado} hoja=${motivo}`)
  if (habilitado) {
    await confirmar.click()
    // Si el servidor ve un sin índice que la hoja no mostró, vuelve a preguntar con el modal de siempre.
    await p.getByRole('button', { name: 'Iniciar torneo', exact: true }).click({ timeout: 3000 }).catch(() => {})
    await p.getByText(/en curso|En juego/i).first().waitFor({ timeout: 30_000 }).catch(() => {})
    await p.waitForTimeout(2000)
  } else {
    await hoja.getByRole('button', { name: 'Cerrar', exact: true }).click()
  }
  return motivo
}

/** Ryder: 6 matches de 2, lado Junior/Senior en el panel (#962), Capitanes vale 2, iniciar. */
/**
 * El comité corrige un índice en la tabla de jugadores (teléfono): lo cambia con Enter y lo deja como estaba, para que
 * el oráculo siga valiendo. Con fotos de la celda en reposo y en edición, claro y oscuro.
 */
async function corregirIndiceEnLaTabla(p: Page, b: Bitacora, clave: string, momento: string) {
  const { nombre } = jugador(clave)
  const boton = () => p.getByRole('button', { name: new RegExp(`^Editar índice de ${nombre}: `) })
  const campo = p.getByRole('textbox', { name: 'Índice de inscripción' })
  if (!(await boton().count())) return b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No se puede corregir el índice de ${nombre} en la tabla (${momento})` })
  const original = ((await boton().textContent()) ?? '').trim()
  const tema = (t: string) => p.evaluate((v) => document.documentElement.setAttribute('data-theme', v), t)
  const antes = (await p.evaluate(() => document.documentElement.getAttribute('data-theme'))) ?? 'light'
  const guardar = async (texto: string) => {
    await boton().click()
    await campo.fill(texto)
    const put = p.waitForResponse((res) => res.url().includes('/handicap') && res.request().method() === 'PUT')
    await campo.press('Enter')
    const res = await put
    if (!res.ok()) b.hallazgo({ sev: 'P0', rol: 'organizador', que: `Corregir el índice de ${nombre} (${momento}) respondió ${res.status()}` })
    await boton().waitFor()
  }
  for (const t of ['light', 'dark']) {
    await tema(t)
    await boton().evaluate((el) => el.scrollIntoView({ block: 'center' }))
    await p.screenshot({ path: join(evidenciaDir(), `34-indice-${momento}-${t}-reposo.png`) })
    await boton().click()
    await p.screenshot({ path: join(evidenciaDir(), `34-indice-${momento}-${t}-edicion.png`) })
    await campo.press('Escape')
  }
  await tema(antes)
  await guardar('30.5')
  const visto = ((await boton().textContent()) ?? '').trim()
  if (visto !== '30.5') b.hallazgo({ sev: 'P1', rol: 'organizador', que: `Índice de ${nombre} corregido a 30.5 y la tabla muestra ${visto}` })
  await guardar(original)
  const final = ((await boton().textContent()) ?? '').trim()
  if (final !== original) b.hallazgo({ sev: 'P0', rol: 'organizador', que: `Índice de ${nombre} devuelto a ${original} y la tabla muestra ${final}` })
}

export async function armarRyder(p: Page, b: Bitacora, ev: Evento) {
  await p.goto(ev.ryder)
  await irAPaso(p, 'Grupos')
  await crearGrupos(p, b, MATCHES.map((_, k) => nombreMatch(k)))
  await foto(p, '32-ryder-grupos-creados')
  await irAPaso(p, 'Inscritos')
  for (const [k, m] of MATCHES.entries()) {
    for (const [clave, lado] of [[m.junior, 'Junior'], [m.senior, 'Senior']] as const) {
      await abrirFila(p, jugador(clave).nombre)
      const cat = p.getByRole('combobox', { name: new RegExp(`^(Categoría|Equipo) de ${jugador(clave).nombre}$`) })
      if (await cat.count()) { await cat.selectOption({ label: lado }); await p.waitForTimeout(600) }
      else b.hallazgo({ sev: 'P0', rol: 'organizador', que: `No aparece el selector de lado (Junior/Senior) para ${jugador(clave).nombre} (#962)` })
      await asignarGrupo(p, b, clave, nombreMatch(k))
    }
  }
  await asignarTees(p, b, MATCHES.flatMap((m) => [m.junior, m.senior]), 'ryder')
  await foto(p, '33-ryder-matches-armados')
  await corregirIndiceEnLaTabla(p, b, MATCHES[0].junior, 'antes')
  await irAPaso(p, 'Grupos')
  await p.getByRole('switch', { name: 'Puntaje personalizado' }).click()
  await p.waitForTimeout(1500)
  await p.getByRole('button', { name: 'Capitanes vale 2 puntos' }).click()
  await p.getByRole('button', { name: 'Capitanes: match de capitanes' }).click()
  await p.waitForTimeout(1500)
  await foto(p, '35-ryder-capitanes-vale-2')
  await iniciar(p, b, 'ryder')
  await foto(p, '36-ryder-iniciado')
  // Iniciado, el panel salta a Tarjetas: la tabla de inscritos queda en «Jugadores».
  await p.goto(`/organizador/${slugDe(p.url())}/jugadores?paso=inscritos`)
  await p.getByRole('button', { name: /^Editar índice de / }).first().waitFor({ timeout: 20_000 }).catch(() => {})
  await corregirIndiceEnLaTabla(p, b, MATCHES[0].junior, 'en-juego')
}

/**
 * Padre-Hijo: 8 parejas (un grupo por pareja; la salida es de 2 parejas con el mismo anotador). El comité escribe el HCP
 * de algunas parejas en el panel. Devuelve el HCP del comité
 * que quedó escrito por pareja.
 */
export async function armarPadreHijo(p: Page, b: Bitacora, admin: SupabaseClient, ev: Evento): Promise<Record<string, number | null>> {
  await p.goto(ev.ph)
  await irAPaso(p, 'Grupos')
  await crearGrupos(p, b, PAREJAS.map((x) => nombrePareja(x.id)), PAREJAS.map((x) => `08:${String(x.salida * 10).padStart(2, '0')}`))
  await irAPaso(p, 'Inscritos')
  for (const pa of PAREJAS) for (const k of [pa.hijo, pa.padre]) await asignarGrupo(p, b, k, nombrePareja(pa.id))
  await asignarTees(p, b, PAREJAS.flatMap((x) => [x.hijo, x.padre]), 'padre-hijo')
  await foto(p, '37-ph-parejas-armadas')
  await irAPaso(p, 'Grupos')
  const { data: t } = await admin.from('tournaments').select('id').eq('slug', ev.slugPh).single()
  const comites: Record<string, number | null> = {}
  // El comité escribe el HCP de la pareja en su campo del panel (#968), no por SQL; al recargar tiene que seguir ahí.
  const campoHcp = (id: string) => p.getByRole('textbox', { name: `Hándicap de ${nombrePareja(id)} (18 hoyos)` })
  for (const pa of PAREJAS) {
    comites[pa.id] = pa.comite
    if (pa.comite == null) continue
    // Si el campo ya muestra ese número es el calculado: la app no guarda nada (es volver al calculado) y no se probaría el campo.
    if ((await campoHcp(pa.id).inputValue()) === String(pa.comite)) {
      b.hallazgo({ sev: 'P2', rol: 'organizador', que: `Datos de la simulación: el comité de ${pa.id} (${pa.comite}) es igual a su calculado; elegir otro número para probar el campo` })
      comites[pa.id] = null
      continue
    }
    const guardado = p.waitForResponse((r) => r.request().method() !== 'GET' && r.url().includes(`/api/torneos/${ev.slugPh}/`), { timeout: 15_000 }).catch(() => null)
    await campoHcp(pa.id).fill(String(pa.comite))
    await campoHcp(pa.id).press('Enter')
    const res = await guardado
    if (!res?.ok()) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `El HCP de la pareja ${pa.id} no se guardó desde el panel (${res?.status() ?? 'sin respuesta'})` })
  }
  await p.reload()
  await campoHcp(PAREJAS[0].id).waitFor({ timeout: 20_000 }).catch(() => {})
  await p.waitForTimeout(1500)
  await foto(p, '38-ph-antes-de-iniciar')
  const { data: enBase } = await admin.from('tournament_groups').select('name, handicap_comite').eq('tournament_id', t!.id)
  for (const pa of PAREJAS) {
    const fila = (enBase ?? []).find((g) => g.name === nombrePareja(pa.id))
    if ((fila?.handicap_comite ?? null) !== comites[pa.id]) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `HCP de comité de ${pa.id}: se escribió ${pa.comite} en el panel y quedó ${fila?.handicap_comite ?? null}` })
  }
  b.log(`HCP del comité escrito en el panel: ${JSON.stringify(comites)}`)
  const motivo = await iniciar(p, b, 'padre-hijo')
  if (/hándicap del comité/i.test(motivo)) {
    b.hallazgo({ sev: 'P1', rol: 'organizador', que: `Con HCP del comité en 4 de 8 parejas, main NO deja iniciar: «${motivo}». La decisión del 02-dic es POR PAREJA (el resto calculado 35/15). Resuelto en el PR fix/lb-hcp-pareja-panel-claude, sin mergear. Para seguir, la simulación escribe el calculado de 18 en las otras 4.`, evidencia: '38-ph-antes-de-iniciar.png', donde: 'src/lib/data/tournaments/motivo-para-no-iniciar.ts:196-203' })
    const e = esperado()
    for (const pa of e.parejas) if (pa.comite == null) {
      comites[pa.id] = pa.calculado18
      await admin.from('tournament_groups').update({ handicap_comite: pa.calculado18 }).eq('tournament_id', t!.id).eq('name', nombrePareja(pa.id))
    }
    b.log(`comité completado por SQL: ${JSON.stringify(comites)}`)
    await p.reload()
    await iniciar(p, b, 'padre-hijo (2º intento)')
  }
  await foto(p, '39-ph-iniciado')
  return comites
}

/** El organizador elige el anotador de cada tarjeta en «Tarjetas» → «Cambiar anotador» (#945). */
export async function asignarAnotadores(p: Page, b: Bitacora, ev: Evento) {
  const tareas: Array<{ slug: string; grupo: string; anotador: string }> = [
    ...MATCHES.map((m, k) => ({ slug: ev.slugRyder, grupo: nombreMatch(k), anotador: m.anotador })),
    ...PAREJAS.map((pa) => ({ slug: ev.slugPh, grupo: nombrePareja(pa.id), anotador: pa.anotador })),
  ]
  let primera = true
  for (const t of tareas) {
    const cont = { n: 0 }
    if (!p.url().includes(`/organizador/${t.slug}/scoring`)) {
      await p.goto(`/organizador/${t.slug}/scoring`)
      await p.getByRole('button', { name: /^Cambiar anotador de / }).first().waitFor({ timeout: 30_000 }).catch(() => {})
    }
    try {
      await tocar(p.getByRole('button', { name: `Cambiar anotador de ${t.grupo}`, exact: true }), cont)
      const grupo = p.getByRole('group', { name: 'Quién anota' })
      await tocar(grupo.getByRole('button', { name: new RegExp(`^${jugador(t.anotador).nombre}`) }), cont)
      if (primera) await foto(p, '45-org-elegir-anotador')
      await tocar(p.getByRole('button', { name: /^Pasarle la tarjeta a / }), cont)
      const hoja = p.getByRole('dialog', { name: `Quién anota ${t.grupo}` })
      await hoja.getByRole('heading', { name: /^Listo: ahora anota/ }).waitFor({ timeout: 20_000 })
      if (primera) await foto(p, '46-org-anotador-elegido')
      await p.waitForTimeout(700) // «Cerrar» ignora los toques de los primeros 500 ms (GRACIA_CIERRE_HECHO_MS, anti toque fantasma)
      await tocar(hoja.getByRole('button', { name: 'Cerrar', exact: true }).last(), cont)
      await hoja.waitFor({ state: 'hidden', timeout: 10_000 })
      primera = false
    } catch (e) {
      await foto(p, `45-error-anotador-${t.grupo.replace(/\s+/g, '-')}`)
      b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No pudo pasarle la tarjeta de ${t.grupo} a ${jugador(t.anotador).nombre}: ${String(e).slice(0, 160)}` })
    }
    toques.push({ rol: 'organizador', tarea: `elegir anotador de ${t.grupo}`, n: cont.n })
  }
  await foto(p, '47-org-tarjetas-con-anotador')
}

/** Cierra el diálogo «Activa No molestar» u otra hoja que tape la tarjeta al entrar (cuenta el toque). */
async function despejarDialogo(p: Page, cont: { n: number }, b: Bitacora, rol: string) {
  const dlg = p.getByRole('dialog')
  if (await dlg.first().isVisible().catch(() => false)) {
    const txt = (await dlg.first().innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)
    b.log(`${rol}: diálogo al entrar «${txt}»`)
    // Puede cerrarlo antes el manejador de «Ahora no» (entrarATarjeta): el toque se cuenta igual.
    await dlg.first().getByRole('button').last().click({ timeout: 3000 }).catch(() => {})
    cont.n++
    await p.waitForTimeout(400)
  }
}

/** El anotador abre la portada /evento/<slug> y toca «Anotar <grupo>». Devuelve la página de la tarjeta. */
async function entrarATarjeta(ctx: BrowserContext, b: Bitacora, ev: Evento, rol: string, grupo: string, fotoNombre?: string): Promise<{ p: Page; n: number }> {
  const p = await ctx.newPage()
  const cont = { n: 0 }
  // «Activa No molestar» puede abrirse tarde (después del primer vistazo): se despeja cuando tape un toque, y se cuenta.
  let tarde = 0
  await p.addLocatorHandler(p.getByRole('button', { name: 'Ahora no', exact: true }), async (l) => {
    tarde++
    if (tarde > 1) b.log(`${rol}: «Activa No molestar» se volvió a abrir encima de la tarjeta (vez ${tarde})`)
    await l.click({ timeout: 3000 }).catch(() => {})
  })
  await p.goto(ev.portada)
  const link = p.getByRole('link', { name: `Anotar ${grupo}`, exact: true })
  await link.waitFor({ timeout: 30_000 }).catch(() => {})
  if (fotoNombre) await foto(p, `${fotoNombre}-portada`)
  if (!(await link.count())) {
    b.hallazgo({ sev: 'P0', rol, que: `En la portada no aparece «Anotar ${grupo}» para su anotador`, evidencia: `${fotoNombre}-portada.png` })
    throw new Error(`sin Anotar ${grupo}`)
  }
  await tocar(link, cont)
  await p.waitForURL(/\/ronda-libre\//, { timeout: 30_000 })
  await p.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
  await p.waitForTimeout(1500)
  await despejarDialogo(p, cont, b, rol)
  if (fotoNombre) await foto(p, `${fotoNombre}-tarjeta`)
  return { p, n: cont.n }
}

/** Tarjeta de un jugador (o la del equipo) dentro de la pantalla de anotar. */
function tarjetaDe(p: Page, nombre: string | null): Locator {
  const conControles = p.getByRole('button', { name: /^Anotar par \d|^\+$/ })
  if (!nombre) return p.locator('main')
  return p.locator('div').filter({ has: p.getByText(new RegExp(`\\b${nombre}\\b`)) }).filter({ has: conControles }).last()
}

/** Lleva el número de la tarjeta a `gross`: «Anotar par N» y después +/−. `desde`: lo que ya tenía (corrección). */
async function anotarGolpes(card: Locator, gross: number, par: number, cont: { n: number }, desde?: number) {
  let actual = desde
  if (actual == null) {
    await tocar(card.getByRole('button', { name: `Anotar par ${par}` }), cont)
    actual = par
  }
  const dif = gross - actual
  // Cambiar un número ya anotado pide 2 toques (anti-toque A1, useAntiToque.ts): el 1º solo arma «toca otra vez».
  if (desde != null && dif !== 0) await tocar(card.getByRole('button', { name: dif > 0 ? '+' : '−', exact: true }), cont)
  for (let k = 0; k < Math.abs(dif); k++) await tocar(card.getByRole('button', { name: dif > 0 ? '+' : '−', exact: true }), cont)
}

async function siguiente(p: Page, cont: { n: number }) {
  await tocar(p.getByRole('button', { name: /^Siguiente/ }), cont)
  await p.waitForTimeout(500)
}

async function finalizar(p: Page, b: Bitacora, rol: string, cont: { n: number }, fotoNombre: string) {
  // Match decidido antes del 9: el botón dice «Finalizar match» (PR del match decidido, 02-dic).
  const fin = p.getByRole('button', { name: /^Finalizar (ronda|match)$/ })
  if (!(await fin.isVisible().catch(() => false))) {
    await foto(p, `${fotoNombre}-sin-finalizar`)
    // Como en la cancha: avanza con «Siguiente» por los hoyos que no se juegan hasta encontrar cómo terminar.
    let saltos = 0
    while (saltos < 9 && !(await fin.isVisible().catch(() => false))) {
      const sig = p.getByRole('button', { name: /^Siguiente/ })
      if (!(await sig.isVisible().catch(() => false))) break
      await tocar(sig, cont); saltos++
      await p.waitForTimeout(400)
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

/** Un anotador del Ryder juega su match de punta a punta, como en la cancha. */
async function jugarMatch(browser: Browser, b: Bitacora, ev: Evento, k: number) {
  const m = MATCHES[k]
  const rol = `anotador ${m.anotador} (${nombreMatch(k)})`
  const ctx = await nuevoContexto(browser, b, `anotador-${m.anotador}-ryder`)
  const fotoBase = `5${k}-ryder-${m.id}`
  try {
    const pag = await ctx.newPage(); await login(pag, email(m.anotador)); await pag.close()
    const { p, n } = await entrarATarjeta(ctx, b, ev, rol, nombreMatch(k), fotoBase)
    toques.push({ rol, tarea: 'portada → tarjeta (con sesión)', n })
    const t = TARJETAS_RYDER[m.id]
    const fin = esperado().matches[k].r.hoyosJugados
    const nJ = primerNombre(m.junior), nS = primerNombre(m.senior)
    for (let h = 0; h < 9; h++) {
      const cont = { n: 0 }
      if (m.id === 'M6' && h === 3) { await ctx.setOffline(true); b.log(`${rol}: sin señal desde el hoyo 4`) }
      if (m.id === 'M6' && h === 6) { await ctx.setOffline(false); b.log(`${rol}: vuelve la señal en el hoyo 7`); await p.waitForTimeout(3000) }
      if (h > 0 && (await p.getByText('No se juega').first().isVisible().catch(() => false))) {
        b.log(`${rol}: la app dio el match por terminado tras el hoyo ${h} (el oráculo lo termina en el ${fin}): hoyo ${h + 1} «No se juega»`)
        await foto(p, `${fotoBase}-h${h + 1}-no-se-juega`)
        break
      }
      const par = PAR_LEONES[h]
      const gj = t.junior[h], gs = t.senior[h]
      if (gj === 'gana-a' || gj === 'gana-b' || gs === 'gana-a' || gs === 'gana-b') {
        const ganador = (gj === 'gana-b' || gs === 'gana-b') ? nS : nJ
        const chip = tarjetaDe(p, ganador).getByRole('button', { name: /Gana el hoyo/ })
        await tocar(chip, cont)
        // Unas veces pide confirmar («Toca otra vez»), otras queda marcado al primer toque («✓ Ganó el hoyo»).
        await p.waitForTimeout(300)
        const confirmar = tarjetaDe(p, ganador).getByRole('button', { name: /toca otra vez/i })
        if (await confirmar.count()) await tocar(confirmar, cont)
        else b.log(`${rol}: hoyo ${h + 1}: «Gana el hoyo» quedó marcado con un solo toque`)
        await foto(p, `${fotoBase}-h${h + 1}-gana-el-hoyo`)
      } else {
        const mal = t.correccion?.hoyo === h + 1 ? t.correccion.mal : null
        await anotarGolpes(tarjetaDe(p, nJ), mal ?? (gj as number), par, cont)
        await anotarGolpes(tarjetaDe(p, nS), gs as number, par, cont)
      }
      if (t.correccion && h + 1 === t.correccion.hoyo + 1) {
        // Se da cuenta en el hoyo siguiente: vuelve, corrige y sigue.
        await tocar(p.getByRole('button', { name: /Anterior/ }).first(), cont)
        await p.waitForTimeout(500)
        await anotarGolpes(tarjetaDe(p, nJ), t.junior[t.correccion.hoyo - 1] as number, PAR_LEONES[t.correccion.hoyo - 1], cont, t.correccion.mal)
        await foto(p, `${fotoBase}-correccion-h${t.correccion.hoyo}`)
        await siguiente(p, cont)
        toques.push({ rol, tarea: `corregir el hoyo ${t.correccion.hoyo} desde el ${h + 1}`, n: cont.n })
      }
      if (h === 0 || h + 1 === fin) await foto(p, `${fotoBase}-h${h + 1}`)
      toques.push({ rol, tarea: `anotar hoyo ${h + 1} (match)`, n: cont.n })
      if (h + 1 === fin) {
        b.log(`${rol}: match decidido en el hoyo ${fin} según el oráculo (${esperado().matches[k].r.texto})`)
        if (fin < 9) {
          const txt = (await p.locator('main').innerText().catch(() => '')).replace(/\s+/g, ' ').slice(0, 300)
          b.log(`${rol}: pantalla tras el hoyo decisivo: ${txt}`)
        }
        break
      }
      await siguiente(p, { n: 0 }).catch(async (e) => { await foto(p, `${fotoBase}-h${h + 1}-sin-siguiente`); throw e })
      toques[toques.length - 1].n++
    }
    const cf = { n: 0 }
    await finalizar(p, b, rol, cf, `${fotoBase}-fin`)
    toques.push({ rol, tarea: 'finalizar la tarjeta', n: cf.n })
  } catch (e) {
    b.hallazgo({ sev: 'P0', rol, que: `El anotador no pudo terminar su match: ${String(e).slice(0, 220)}`, evidencia: `${fotoBase}-error.png` })
    for (const pg of ctx.pages()) await foto(pg, `${fotoBase}-error`).catch(() => {})
  } finally {
    await ctx.close()
  }
}

/** Un anotador del Padre-Hijo anota las 2 parejas de su salida (una pestaña por tarjeta), hoyo a hoyo del 10 al 18. */
async function jugarSalida(browser: Browser, b: Bitacora, ev: Evento, salida: number) {
  const parejas = PAREJAS.filter((x) => x.salida === salida)
  const anotador = parejas[0].anotador
  const rol = `anotador ${anotador} (salida ${salida} del Padre-Hijo)`
  const ctx = await nuevoContexto(browser, b, `anotador-${anotador}-ph`)
  const fotoBase = `6${salida}-ph-salida${salida}`
  try {
    const pag = await ctx.newPage(); await login(pag, email(anotador)); await pag.close()
    const paginas: Page[] = []
    for (const [i, pa] of parejas.entries()) {
      const { p, n } = await entrarATarjeta(ctx, b, ev, rol, nombrePareja(pa.id), i === 0 ? fotoBase : undefined)
      toques.push({ rol, tarea: `portada → tarjeta de ${pa.id}`, n })
      paginas.push(p)
    }
    for (let h = 0; h < 9; h++) {
      const cont = { n: 0 }
      for (const [i, pa] of parejas.entries()) {
        const p = paginas[i]
        await p.bringToFront()
        if (i > 0) cont.n++ // cambiar de tarjeta = un toque (volver a la otra pestaña/tarjeta)
        await anotarGolpes(tarjetaDe(p, null), TARJETAS_PH[pa.id][h], PAR_LEONES[9 + h], cont)
        if (h === 0) await foto(p, `${fotoBase}-${pa.id}-h10`)
        if (h < 8) await siguiente(p, cont)
      }
      toques.push({ rol, tarea: `anotar hoyo ${10 + h} (2 parejas)`, n: cont.n })
    }
    for (const [i, pa] of parejas.entries()) {
      const cf = { n: 0 }
      await finalizar(paginas[i], b, rol, cf, `${fotoBase}-${pa.id}-fin`)
      toques.push({ rol, tarea: `finalizar la tarjeta de ${pa.id}`, n: cf.n })
    }
  } catch (e) {
    b.hallazgo({ sev: 'P0', rol, que: `El anotador no pudo terminar la salida ${salida}: ${String(e).slice(0, 220)}`, evidencia: `${fotoBase}-error.png` })
    for (const pg of ctx.pages()) await foto(pg, `${fotoBase}-error`).catch(() => {})
  } finally {
    await ctx.close()
  }
}

/** Match play neto: la tabla individual va en bruto y rotulada para todos, sin prometer el neto, y la tarjeta se abre. */
async function tarjetaIndividual(ctx: BrowserContext, b: Bitacora, ev: Evento, visor: 'con-sesion' | 'anonimo') {
  const p = await ctx.newPage()
  const falla = (que: string) => b.hallazgo({ sev: 'P1', rol: visor, que, evidencia: `72-ryder-tarjeta-${visor}.png` })
  try {
    await p.goto(`/torneo/${ev.slugRyder}`)
    const fila = p.getByText(/^T?1$/).first()
    await fila.waitFor({ timeout: 15_000 })
    if (!(await p.getByText('Clasificación bruta', { exact: true }).count())) falla('La tabla individual del Ryder no dice «Clasificación bruta»')
    if (await p.getByText('Inicia sesión para ver el neto').count()) falla('La tabla del Ryder promete el neto al iniciar sesión, y no cambia')
    await foto(p, `72-ryder-tabla-${visor}`)
    await fila.click()
    await p.waitForTimeout(800)
    if (!(await p.getByText('OUT', { exact: true }).count())) falla('La tarjeta individual del Ryder no se abrió')
    await foto(p, `72-ryder-tarjeta-${visor}`)
  } catch (e) {
    falla(`No se pudo revisar la tabla individual del Ryder: ${String(e).slice(0, 160)}`)
  }
  await p.close()
}

/** Espectadores refrescando mientras se juega: anónimo (portada y en vivo de cada torneo), un jugador que no anota y
 *  el organizador. Guarda el texto y la API de cada vuelta para ver que los números se mueven. */
async function espectadores(browser: Browser, b: Bitacora, ev: Evento, org: Page, hecho: { v: boolean }) {
  const dir = join(evidenciaDir(), 'espectador'); mkdirSync(dir, { recursive: true })
  const anon = await nuevoContexto(browser, b, 'espectador-anonimo')
  const jug = await nuevoContexto(browser, b, 'espectador-s3')
  const pj = await jug.newPage(); await login(pj, email('s3'))
  const vistas: Array<{ rol: string; p: Page; url: string }> = [
    { rol: 'anon-portada', p: await anon.newPage(), url: ev.portada },
    { rol: 'anon-ryder', p: await anon.newPage(), url: `/torneo/${ev.slugRyder}/en-vivo` },
    { rol: 'anon-ph', p: await anon.newPage(), url: `/torneo/${ev.slugPh}/en-vivo` },
    { rol: 's3-ryder', p: pj, url: `/torneo/${ev.slugRyder}/en-vivo` },
    { rol: 'org-panel', p: org, url: `/organizador/${ev.slugRyder}/scoring` },
  ]
  const previo = new Map<string, string>()
  let vuelta = 0
  let revisada = false
  // Toques del espectador hasta el marcador: portada → «Ver en vivo».
  const cont = { n: 0 }
  const pv = await anon.newPage(); await pv.goto(ev.portada)
  const ver = pv.getByRole('link', { name: 'Ver en vivo' }).first()
  if (await ver.count()) { await tocar(ver, cont); await pv.waitForLoadState('domcontentloaded'); await foto(pv, '70-espectador-ver-en-vivo') }
  else b.hallazgo({ sev: 'P2', rol: 'espectador anónimo', que: 'Torneos iniciados ANTES de su fecha (la simulación juega el 10-dic hoy): la portada dice «Por jugar» y no ofrece «Ver en vivo» aunque ya hay golpes (estadoDelTorneo manda la fecha, src/golf/tournament-status.ts:69). El día del evento no pasa.', evidencia: '70-espectador-portada.png' })
  toques.push({ rol: 'espectador anónimo', tarea: 'portada → marcador', n: cont.n })
  await pv.close()
  for (;;) {
    const ultima = hecho.v
    for (const v of vistas) {
      try {
        if (v.p.url().endsWith(v.url)) await v.p.reload({ waitUntil: 'domcontentloaded' }); else await v.p.goto(v.url, { waitUntil: 'domcontentloaded' })
        await v.p.waitForTimeout(2500)
        const txt = (await v.p.locator('body').innerText().catch(() => '')).replace(/\s+\n/g, '\n')
        writeFileSync(join(dir, `${String(vuelta).padStart(2, '0')}-${v.rol}.txt`), txt)
        if (previo.has(v.rol) && previo.get(v.rol) !== txt) b.log(`espectador ${v.rol}: cambió en la vuelta ${vuelta}`)
        previo.set(v.rol, txt)
        if (vuelta === 3 || ultima) await foto(v.p, `7${ultima ? 9 : 1}-espectador-${v.rol}`)
      } catch (e) { b.log(`espectador ${v.rol}: ${String(e).slice(0, 160)}`) }
    }
    for (const slug of [ev.slugRyder, ev.slugPh]) {
      const r = await anon.request.get(`/api/torneo/${slug}/live`).catch(() => null)
      if (r) writeFileSync(join(dir, `${String(vuelta).padStart(2, '0')}-api-${slug === ev.slugRyder ? 'ryder' : 'ph'}.json`), `${r.status()}\n${await r.text()}`)
    }
    if (!revisada && (vuelta >= 3 || ultima)) { revisada = true; await tarjetaIndividual(jug, b, ev, 'con-sesion'); await tarjetaIndividual(anon, b, ev, 'anonimo') }
    if (ultima) break
    vuelta++
    for (let s = 0; s < 8 && !hecho.v; s++) await new Promise((r) => setTimeout(r, 1000))
  }
  b.log(`espectadores: ${vuelta + 1} vueltas`)
  await anon.close(); await jug.close()
}

/** Los 6 matches y las 4 salidas a la vez, cada uno en su celular, con los espectadores mirando. */
export async function jugarTodo(browser: Browser, b: Bitacora, ev: Evento, org: Page) {
  const hecho = { v: false }
  const espect = espectadores(browser, b, ev, org, hecho)
  const t0 = Date.now()
  await Promise.all([
    ...MATCHES.map((_, k) => jugarMatch(browser, b, ev, k)),
    ...[1, 2, 3, 4].map((s) => jugarSalida(browser, b, ev, s)),
  ])
  b.log(`juego: ${Math.round((Date.now() - t0) / 1000)} s`)
  hecho.v = true
  await espect
  writeFileSync(join(evidenciaDir(), 'toques.json'), JSON.stringify(toques, null, 2))
}

/** Compara el oráculo con la API en vivo y con el texto del tablero de cada torneo. */
export async function compararConOraculo(browser: Browser, b: Bitacora, admin: SupabaseClient, ev: Evento, comites: Record<string, number | null>) {
  const e = esperado(comites)
  const dir = evidenciaDir()
  writeFileSync(join(dir, 'oraculo.json'), JSON.stringify(e, null, 2))
  const ctx = await nuevoContexto(browser, b, 'oraculo-anonimo')
  const p = await ctx.newPage()
  const api: Record<string, unknown> = {}
  for (const [k, slug] of [['ryder', ev.slugRyder], ['ph', ev.slugPh]] as const) {
    const r = await ctx.request.get(`/api/torneo/${slug}/live`)
    api[k] = await r.json().catch(() => null)
    writeFileSync(join(dir, `api-final-${k}.json`), JSON.stringify(api[k], null, 2))
    await p.goto(`/torneo/${slug}/en-vivo`)
    await p.waitForTimeout(4000)
    await foto(p, `80-final-en-vivo-${k}`)
    writeFileSync(join(dir, `ui-final-${k}.txt`), await p.locator('body').innerText())
  }
  verificar(b, e, api as { ryder: ApiRyder | null; ph: ApiPh | null }, comites)
  // Base: los golpes que quedaron guardados (control de que lo anotado llegó).
  const { data: gs } = await admin.from('tournament_groups').select('name, handicap_comite, ronda_libre_id, tournaments!inner(slug)').in('tournaments.slug', [ev.slugRyder, ev.slugPh])
  writeFileSync(join(dir, 'grupos-final.json'), JSON.stringify(gs, null, 2))
  await ctx.close()
}

type ApiMatch = { grupo: string; a: { nombre: string; lado: 'A' | 'B' }; b: { nombre: string; lado: 'A' | 'B' }; estado: string; marcador: string; lider: 'a' | 'b' | null; jugados: number; hoyos: Array<{ recibeA: number; recibeB: number }> }
type ApiRyder = { copa?: { lados: Record<'A' | 'B', { nombre: string }>; marcador: { oficial: Record<'A' | 'B', number>; proyectado: Record<'A' | 'B', number> }; matches: ApiMatch[] } }
type ApiPh = { teams?: Array<{ name: string; team_total: number; team_scores_per_hole: number[]; thru: number }> }
const normMarcador = (x: string) => x.replace(/\s+/g, '').replace(/^A\/?S$|^All ?Square$|^Empatado$/i, 'AS').toUpperCase()

/** Oráculo vs API en vivo: cada diferencia es un P0. Devuelve las coincidencias para el informe. */
function verificar(b: Bitacora, e: ReturnType<typeof esperado>, api: { ryder: ApiRyder | null; ph: ApiPh | null }, comites: Record<string, number | null>) {
  const ok: string[] = []
  const p0 = (que: string) => b.hallazgo({ sev: 'P0', rol: 'oráculo', que, evidencia: 'api-final-ryder.json / api-final-ph.json', donde: 'src/golf/' })
  const copa = api.ryder?.copa
  if (!copa) p0('La API en vivo del Ryder no trae la copa')
  else {
    const ladoDe = (l: 'A' | 'B') => copa.lados[l].nombre
    for (const [k, m] of e.matches.entries()) {
      const am = copa.matches.find((x) => x.grupo === nombreMatch(k))
      if (!am) { p0(`${m.id}: el match no está en la copa`); continue }
      const recibe = am.hoyos.reduce((s, h) => s + h.recibeA + h.recibeB, 0)
      const dif = Math.abs(m.ch[0] - m.ch[1])
      const ganadorApi = am.lider ? ladoDe(am[am.lider].lado) : null
      const marcadorOk = normMarcador(am.marcador) === normMarcador(m.r.texto)
      const linea = `${m.id} oráculo ${m.ganadorLado ?? 'AS'} ${m.r.texto} (golpes ${dif}) · API ${ganadorApi ?? 'AS'} ${am.marcador} (golpes ${recibe}, ${am.estado})`
      if (recibe !== dif) p0(`${m.id}: golpes de ventaja ${recibe} en la app, ${dif} según WHS 9h (CH ${m.ch.join(' vs ')}). ${linea}`)
      if (!marcadorOk || ganadorApi !== m.ganadorLado) p0(`${m.id}: resultado distinto. ${linea}`)
      else ok.push(linea)
      if (am.estado !== 'cerrado') b.hallazgo({ sev: 'P1', rol: 'oráculo', que: `${m.id}: terminado pero en estado «${am.estado}» en la copa (no suma al oficial)`, evidencia: 'api-final-ryder.json' })
    }
    const j = copa.lados.A.nombre === 'Junior' ? 'A' : 'B', sn = j === 'A' ? 'B' : 'A'
    const lin = `copa oráculo J ${e.copa.junior}–S ${e.copa.senior} · API oficial J ${copa.marcador.oficial[j]}–S ${copa.marcador.oficial[sn]} (proyectado ${copa.marcador.proyectado[j]}–${copa.marcador.proyectado[sn]})`
    if (copa.marcador.oficial[j] !== e.copa.junior || copa.marcador.oficial[sn] !== e.copa.senior) p0(`Copa distinta: ${lin}`)
    else ok.push(lin)
  }
  // Padre-Hijo: el HCP del comité es de 18 y se convierte a la vuelta jugada (PR #964, mergeado 02-dic).
  for (const pa of e.parejas) {
    const t = api.ph?.teams?.find((x) => x.name === nombrePareja(pa.id))
    const gross = pa.gross.reduce((s: number, x: number) => s + x, 0)
    const hcpMain = pa.juego
    const lin = `${pa.id} gross ${gross} − ${hcpMain} = ${gross - hcpMain} · API ${t?.team_total} (thru ${t?.thru}) (HCP comité de 18: ${comites[pa.id] ?? '—'})`
    if (!t) { p0(`${pa.id}: la pareja no está en la API`); continue }
    if (t.team_scores_per_hole.join(',') !== pa.gross.join(',')) p0(`${pa.id}: golpes por hoyo distintos: app ${t.team_scores_per_hole.join(',')} vs ${pa.gross.join(',')}`)
    if (t.team_total !== gross - hcpMain) p0(`${pa.id}: neto distinto. ${lin}`)
    else ok.push(lin)
  }
  const SALTO = String.fromCharCode(10)
  b.log(`oráculo: ${ok.length} coincidencias: ${ok.join(' | ')}`)
  writeFileSync(join(evidenciaDir(), 'oraculo-coincidencias.txt'), ok.join(SALTO))
}

/** Cierre: el organizador cierra los dos torneos y lee el compartir por WhatsApp. */
export async function cierre(p: Page, b: Bitacora, ev: Evento) {
  for (const [k, url] of [['ryder', ev.ryder], ['ph', ev.ph]] as const) {
    await p.goto(url)
    await p.waitForTimeout(2500)
    await foto(p, `90-${k}-antes-de-cerrar`)
    const cerrar = p.getByRole('button', { name: 'Cerrar torneo' })
    if (!(await cerrar.count())) { b.hallazgo({ sev: 'P1', rol: 'organizador', que: `${k}: no aparece «Cerrar torneo» con todas las tarjetas finalizadas`, evidencia: `90-${k}-antes-de-cerrar.png` }); continue }
    await cerrar.click()
    await p.waitForTimeout(800)
    await foto(p, `91-${k}-confirmar-cierre`)
    const conf = p.getByRole('button', { name: /^(Cerrar|Sí|Confirmar)/ }).last()
    if (await conf.isVisible().catch(() => false)) await conf.click()
    await p.waitForTimeout(4000)
    await foto(p, `92-${k}-cerrado`)
    const wa = p.getByRole('link', { name: /WhatsApp/ })
    const href = await wa.first().getAttribute('href').catch(() => null)
    b.log(`${k} cerrado: WhatsApp → ${href ? decodeURIComponent(href.split('text=')[1] ?? href) : '(no hay)'}`)
    if (!href) b.hallazgo({ sev: 'P2', rol: 'organizador', que: `${k}: tras cerrar no hay botón para compartir resultados por WhatsApp`, evidencia: `92-${k}-cerrado.png` })
  }
}

/** SIM_LB_LIMPIAR_AL_FINAL=1 borra lo creado al terminar (por defecto queda para revisar la evidencia en la base). */
export async function limpiarSiSePide(admin: SupabaseClient, b: Bitacora) {
  if (process.env.SIM_LB_LIMPIAR_AL_FINAL === '1') await limpiar(admin, (s) => b.log(s))
}

export { slugDe }
