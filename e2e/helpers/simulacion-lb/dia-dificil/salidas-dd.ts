import type { Browser, BrowserContext, Locator, Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Bitacora, foto, login, nuevoContexto, type Evento } from '../base'
import { anotarGolpes, entrarATarjeta, nombresDeLaSalida, siguiente, tarjetaDe, tocar } from '../comun'
import { PAR_LEONES } from '../oraculo'
import { emailDD, esperadoDD, jugadorDD, MATCHES_DD, ORGANIZADOR_DD, primerNombreDD, RETIRO_M2_TRAS, TARJETAS_DD, type MatchDD } from './datos-dd'

/**
 * Las dos salidas del día difícil, cada una en UN teléfono (dos matches por pantalla):
 *  Salida 1 (Tomás): M1 mixto (punto de golpe hoyo a hoyo), M2 con retiro tras el 3, doble toque en «Siguiente».
 *  Salida 2 (Lucas): cerrar el contexto y la página a mitad de hoyo, carrera del cambio de anotador con un golpe, doble
 *  toque en «Finalizar».
 * Nada espera con un tiempo fijo un RESULTADO: se espera el texto/estado real (o se consulta la base con plazo).
 */

export const zonaMatch = (p: Page, grupo: string): Locator => p.getByRole('region', { name: new RegExp(`^${grupo}:`) })
export const filaDe = (p: Page, clave: string, zona: Locator) => tarjetaDe(p, primerNombreDD(clave), zona)

/** Hoyo en el que está la pantalla (la fila de progreso marca el activo con aria-current="step"). */
export async function hoyoActual(p: Page): Promise<number | null> {
  const l = await p.locator('[aria-current="step"]').first().getAttribute('aria-label', { timeout: 5_000 }).catch(() => null)
  const m = l?.match(/^Hoyo (\d+)/)
  return m ? Number(m[1]) : null
}

/** La fila no tiene número anotado: muestra el par gris («Par N, sin anotar» para el lector). */
const filaVacia = (fila: Locator, par: number) => fila.getByText(`Par ${par}, sin anotar`, { exact: true }).count().then((n) => n > 0)

/** Golpes de ventaja que la fila muestra en el hoyo (puntos «Recibe N golpe(s)»). */
async function golpesQueMuestra(fila: Locator): Promise<number> {
  const l = await fila.getByRole('img', { name: /^Recibe \d+ golpes?$/ }).first().getAttribute('aria-label', { timeout: 1_000 }).catch(() => null)
  return l ? Number(l.match(/\d+/)![0]) : 0
}

/** Golpes guardados en la base para un jugador en la tarjeta de su match (control: lo que llegó al servidor). */
export async function golpesEnBase(admin: SupabaseClient, ids: Record<string, string>, slug: string, grupo: string, clave: string): Promise<Record<string, unknown>> {
  const { data: t } = await admin.from('tournaments').select('id').eq('slug', slug).single()
  const { data: g } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', t!.id).eq('name', grupo).single()
  const { data: f } = await admin.from('ronda_libre_jugadores').select('scores').eq('ronda_id', g!.ronda_libre_id).eq('user_id', ids[clave]).maybeSingle()
  return (f?.scores ?? {}) as Record<string, unknown>
}

/** Espera (con plazo) a que la base tenga `valor` en el hoyo; devuelve lo último leído. */
async function esperarEnBase(admin: SupabaseClient, ids: Record<string, string>, slug: string, grupo: string, clave: string, hoyo: number, valor: number | undefined, plazoMs = 20_000): Promise<unknown> {
  const t0 = Date.now()
  let ultimo: unknown
  do {
    ultimo = (await golpesEnBase(admin, ids, slug, grupo, clave))[String(hoyo)]
    if (Number(ultimo) === valor || (valor === undefined && ultimo == null)) return ultimo
    await new Promise((r) => setTimeout(r, 1000))
  } while (Date.now() - t0 < plazoMs)
  return ultimo
}

/** Anota un hoyo de un match: golpes de los dos o «Gana el hoyo» (con su segundo toque si lo pide). */
async function anotarHoyo(p: Page, m: MatchDD, h: number, cont: { n: number }, solo?: 'junior' | 'senior') {
  const zona = zonaMatch(p, m.grupo)
  const t = TARJETAS_DD[m.id]
  const gj = t.junior[h], gs = t.senior[h]
  if (gj === 'gana-b' || gs === 'gana-b' || gj === 'gana-a' || gs === 'gana-a') {
    const ganador = gj === 'gana-b' || gs === 'gana-b' ? m.senior : m.junior
    await tocar(filaDe(p, ganador, zona).getByRole('button', { name: /Gana el hoyo/ }), cont)
    const confirmar = filaDe(p, ganador, zona).getByRole('button', { name: /toca otra vez/i })
    if (await confirmar.waitFor({ timeout: 1_500 }).then(() => true, () => false)) await tocar(confirmar, cont)
    await zona.getByText('✓ Ganó', { exact: true }).first().waitFor({ timeout: 10_000 })
    return
  }
  if (solo !== 'senior') await anotarGolpes(filaDe(p, m.junior, zona), gj as number, PAR_LEONES[h], cont)
  if (solo !== 'junior') await anotarGolpes(filaDe(p, m.senior, zona), gs as number, PAR_LEONES[h], cont)
}

/** «Finalizar match N» + «Finalizar» de la hoja. `doble`: dos toques rápidos en cada botón (guante, apuro). */
async function finalizarMatch(p: Page, m: MatchDD, cont: { n: number }, fotoBase: string, doble = false) {
  const zona = zonaMatch(p, m.grupo)
  const boton = zona.getByRole('button', { name: `Finalizar ${m.grupo.toLowerCase()}`, exact: true })
  if (doble) { await boton.dblclick(); cont.n += 2 } else await tocar(boton, cont)
  const conf = p.getByRole('button', { name: 'Finalizar', exact: true })
  await conf.waitFor({ timeout: 10_000 })
  await foto(p, `${fotoBase}-hoja-finalizar-${m.id}`)
  if (doble) { await conf.dblclick(); cont.n += 2 } else await tocar(conf, cont)
}

export type ResultadoSalida1 = { golpesUi: Record<number, { junior: number; senior: number }> }

/** Salida 1: Tomás anota M1 (mixto) y M2 (Benja se retira tras el 3). */
/** Corta la red, fotografía el rótulo «Sin señal» + globo en claro y en oscuro (cambiando data-theme, sin recargar) y la vuelve. */
async function fotosSinSenal(p: Page, ctx: BrowserContext, fotoBase: string) {
  const tema = await p.evaluate(() => document.documentElement.getAttribute('data-theme'))
  await ctx.setOffline(true)
  try {
    const estado = p.getByTestId('estado-del-guardado')
    await estado.and(p.locator('[data-vista="sin_senal"]')).waitFor({ timeout: 10_000 })
    if (!(await p.getByRole('note').isVisible())) await estado.click()
    for (const t of ['light', 'dark'] as const) {
      await p.evaluate((x) => document.documentElement.setAttribute('data-theme', x), t)
      await foto(p, `${fotoBase}-sin-senal-${t === 'light' ? 'claro' : 'oscuro'}`, false)
    }
  } finally {
    await p.evaluate((x) => document.documentElement.setAttribute('data-theme', x ?? 'light'), tema)
    await ctx.setOffline(false)
  }
}

export async function jugarSalida1(browser: Browser, b: Bitacora, ev: Evento): Promise<ResultadoSalida1> {
  const [m1, m2] = MATCHES_DD.filter((m) => m.salida === 1)
  const rol = `anotador ${m1.anotador} (salida ${m1.grupo} + ${m2.grupo})`
  const fotoBase = 'dd-s1'
  const ctx = await nuevoContexto(browser, b, 'anotador-salida-1')
  const e = esperadoDD()
  const fin: Record<string, number> = Object.fromEntries(MATCHES_DD.map((m, k) => [m.id, e.matches[k].r.hoyosJugados]))
  const golpesUi: ResultadoSalida1['golpesUi'] = {}
  const paso = (s: string) => b.log(`${rol}: ${s}`)
  try {
    const pag = await ctx.newPage(); await login(pag, emailDD(m1.anotador)); await pag.close()
    const { p } = await entrarATarjeta(ctx, b, ev, rol, nombresDeLaSalida([m1.grupo, m2.grupo]), `${fotoBase}-entrada`)
    await zonaMatch(p, m2.grupo).waitFor({ timeout: 20_000 })
    const abiertos = new Set([m1.id, m2.id])
    for (let h = 0; h < 9; h++) {
      const cont = { n: 0 }
      const actual = await hoyoActual(p)
      if (actual !== h + 1) b.hallazgo({ sev: 'P1', rol, que: `Se esperaba estar en el hoyo ${h + 1} y la pantalla marca el ${actual}`, evidencia: `${fotoBase}-h${h + 1}.png` })
      // Caso 5: el punto de golpe que ve el anotador en cada hoyo del match mixto (antes de anotar).
      if (abiertos.has(m1.id)) {
        const z = zonaMatch(p, m1.grupo)
        golpesUi[h + 1] = { junior: await golpesQueMuestra(filaDe(p, m1.junior, z)), senior: await golpesQueMuestra(filaDe(p, m1.senior, z)) }
      }
      // Caso 2: tras el 3, Benja se retira. ¿Ofrece la tarjeta «Se retiró» en match play?
      if (h === RETIRO_M2_TRAS) {
        const z = zonaMatch(p, m2.grupo)
        const seRetiro = await z.getByRole('button', { name: /^Más opciones de / }).count()
        await foto(p, `${fotoBase}-h${h + 1}-retiro-de-${m2.junior}`)
        paso(`retiro de ${jugadorDD(m2.junior).nombre} tras el hoyo ${RETIRO_M2_TRAS}: «Se retiró» en la tarjeta del match = ${seRetiro}`)
        if (seRetiro) b.hallazgo({ sev: 'INFO', rol, que: `La tarjeta de match play SÍ ofrece «Se retiró» (${seRetiro}); la simulación sigue por el runbook (dar los hoyos que faltan)`, evidencia: `${fotoBase}-h${h + 1}-retiro-de-${m2.junior}.png` })
      }
      for (const m of [m1, m2]) if (abiertos.has(m.id) && h < fin[m.id]) await anotarHoyo(p, m, h, cont)
      await foto(p, `${fotoBase}-h${h + 1}`)
      // El ícono de guardado sin señal (v26 SinSenal): el círculo dorado y su globo, en claro y en oscuro.
      if (h === 1) await fotosSinSenal(p, ctx, fotoBase).catch((e) => b.log(`fotos sin señal: ${String(e).slice(0, 200)}`))
      for (const m of [m1, m2]) {
        if (!abiertos.has(m.id) || h + 1 !== fin[m.id] || h + 1 === 9) continue
        await finalizarMatch(p, m, { n: 0 }, fotoBase)
        const ok = await zonaMatch(p, m.grupo).getByText('Match finalizado.').waitFor({ timeout: 20_000 }).then(() => true, () => false)
        await foto(p, `${fotoBase}-${m.id}-finalizado`)
        if (!ok) b.hallazgo({ sev: 'P0', rol, que: `${m.grupo} (retiro, ${e.matches[1].r.texto}) no quedó «Match finalizado.» tras finalizarlo`, evidencia: `${fotoBase}-${m.id}-finalizado.png` })
        else paso(`${m.grupo} finalizado (${e.matches[MATCHES_DD.indexOf(m)].r.texto}) dando los hoyos tras el retiro`)
        abiertos.delete(m.id)
      }
      if (h === 8) break
      if (h === 0) {
        // Caso 6a: dos toques rápidos en «Siguiente» deben avanzar UN hoyo.
        await p.getByRole('button', { name: /^Siguiente/ }).dblclick()
        await p.waitForFunction(() => !/^Hoyo 1\b/.test(document.querySelector('[aria-current="step"]')?.getAttribute('aria-label') ?? ''), null, { timeout: 15_000 })
        // Ventana para que un segundo avance (si lo hubiera) se vea: se mide una AUSENCIA.
        await p.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {})
        const tras = await hoyoActual(p)
        await foto(p, `${fotoBase}-doble-siguiente`)
        paso(`doble toque en «Siguiente» desde el 1 → hoyo ${tras}`)
        if (tras !== 2) {
          b.hallazgo({ sev: 'P1', rol, que: `Dos toques rápidos en «Siguiente» desde el hoyo 1 llevaron al hoyo ${tras} (se salta un hoyo sin anotar)`, evidencia: `${fotoBase}-doble-siguiente.png`, donde: 'src/app/ronda-libre/[codigo]/score-grupo/components/PieDelScorerGrupo.tsx' })
          while (((await hoyoActual(p)) ?? 2) > 2) await tocar(p.getByRole('button', { name: /anterior/i }).first(), { n: 0 })
        }
        continue
      }
      await siguiente(p, { n: 0 })
    }
    await finalizarMatch(p, m1, { n: 0 }, fotoBase)
    const aterriza = await p.waitForURL(/[?&]match=/, { timeout: 30_000 }).then(() => true, () => false)
    await foto(p, `${fotoBase}-tras-finalizar`)
    paso(`tras finalizar el último match → ${p.url()} (aterriza en la copa: ${aterriza})`)
  } catch (err) {
    b.hallazgo({ sev: 'P0', rol, que: `El anotador no pudo terminar la salida 1: ${String(err).slice(0, 240)}`, evidencia: `${fotoBase}-error.png` })
    for (const pg of ctx.pages()) await foto(pg, `${fotoBase}-error`).catch(() => {})
  } finally {
    await ctx.close()
  }
  return { golpesUi }
}

/** Organizador en otro teléfono, en «Tarjetas»: abre «Cambiar anotador de <grupo>» y deja elegido a `clave` (sin confirmar). */
async function prepararTraspaso(p: Page, slug: string, grupo: string, clave: string): Promise<Locator> {
  if (!p.url().includes(`/organizador/${slug}/scoring`)) await p.goto(`/organizador/${slug}/scoring`)
  await p.getByRole('button', { name: `Cambiar anotador de ${grupo}`, exact: true }).click({ timeout: 30_000 })
  await p.getByRole('group', { name: 'Quién anota' }).getByRole('button', { name: new RegExp(`^${jugadorDD(clave).nombre}`) }).click()
  return p.getByRole('button', { name: /^Pasarle la tarjeta a / })
}
async function cerrarHojaListo(p: Page, grupo: string) {
  const hoja = p.getByRole('dialog', { name: `Quién anota ${grupo}` })
  await hoja.getByRole('heading', { name: /^Listo/ }).waitFor({ timeout: 20_000 })
  await p.waitForTimeout(700) // «Cerrar» ignora los toques de los primeros 500 ms (anti toque fantasma)
  await hoja.getByRole('button', { name: 'Cerrar', exact: true }).last().click()
  await hoja.waitFor({ state: 'hidden', timeout: 10_000 })
}

/** Entra a la salida 2 por la portada del evento (con sesión en `ctx`). */
async function entrarSalida2(ctx: BrowserContext, b: Bitacora, ev: Evento, rol: string, nombreFoto: string) {
  const [m3, m4] = MATCHES_DD.filter((m) => m.salida === 2)
  const { p } = await entrarATarjeta(ctx, b, ev, rol, nombresDeLaSalida([m3.grupo, m4.grupo]), nombreFoto)
  await zonaMatch(p, m4.grupo).waitFor({ timeout: 20_000 })
  await p.getByRole('status').filter({ hasText: 'Actualizando la tarjeta' }).waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {})
  return p
}

/** Lo que la pantalla muestra en el hoyo `h` tras volver: hoyo activo y qué filas tienen número. */
async function verificarVuelta(p: Page, b: Bitacora, rol: string, caso: string, h: number, anotadoJunior: number, fotoNombre: string, admin: SupabaseClient, ids: Record<string, string>, ev: Evento) {
  const [m3, m4] = MATCHES_DD.filter((m) => m.salida === 2)
  const par = PAR_LEONES[h - 1]
  const actual = await hoyoActual(p)
  const z3 = zonaMatch(p, m3.grupo), z4 = zonaMatch(p, m4.grupo)
  const fila = filaDe(p, m3.junior, z3)
  const juniorVacio = await filaVacia(fila, par)
  const textoJunior = (await fila.innerText().catch(() => '')).replace(/\s+/g, ' ')
  const conNumero = new RegExp(`(^|\\D)${anotadoJunior}(\\D|$)`).test(textoJunior)
  const otrasVacias = [await filaVacia(filaDe(p, m3.senior, z3), par), await filaVacia(filaDe(p, m4.junior, z4), par), await filaVacia(filaDe(p, m4.senior, z4), par)]
  const enBase = (await golpesEnBase(admin, ids, ev.slugRyder, m3.grupo, m3.junior))[String(h)]
  await foto(p, fotoNombre)
  const linea = `${caso}: hoyo activo ${actual} (esperado ${h}); ${primerNombreDD(m3.junior)} ${juniorVacio ? 'VACÍO' : `con número (${conNumero ? anotadoJunior : textoJunior})`}; las otras 3 filas vacías ${otrasVacias.join('/')}; base ${enBase}`
  b.log(`${rol}: ${linea}`)
  if (actual !== h || juniorVacio || !conNumero || otrasVacias.some((v) => !v)) b.hallazgo({ sev: 'P0', rol, que: `Cerrar y volver (${caso}) no deja la tarjeta como estaba: ${linea}`, evidencia: `${fotoNombre}.png` })
}

/** Salida 2: Lucas anota M3 y M4. Cerrar y volver (contexto y página), carrera del traspaso, doble «Finalizar». */
export async function jugarSalida2(browser: Browser, b: Bitacora, ev: Evento, admin: SupabaseClient, ids: Record<string, string>) {
  const [m3, m4] = MATCHES_DD.filter((m) => m.salida === 2)
  const rol = `anotador ${m3.anotador} (salida ${m3.grupo} + ${m4.grupo})`
  const fotoBase = 'dd-s2'
  const e = esperadoDD()
  const fin: Record<string, number> = Object.fromEntries(MATCHES_DD.map((m, k) => [m.id, e.matches[k].r.hoyosJugados]))
  const paso = (s: string) => b.log(`${rol}: ${s}`)
  let ctx = await nuevoContexto(browser, b, 'anotador-salida-2')
  const orgCtx = await nuevoContexto(browser, b, 'organizador-carrera')
  try {
    const pag = await ctx.newPage(); await login(pag, emailDD(m3.anotador)); await pag.close()
    const pOrg = await orgCtx.newPage(); await login(pOrg, ORGANIZADOR_DD.email)
    let p = await entrarSalida2(ctx, b, ev, rol, `${fotoBase}-entrada`)
    const abiertos = new Set([m3.id, m4.id])
    for (let h = 0; h < 9; h++) {
      const cont = { n: 0 }
      const hoyo = h + 1
      if (hoyo === 2 || hoyo === 3) {
        // Caso 4: un golpe en UNA fila (Lucas, M3) y ninguno en las otras, y se cierra todo.
        await anotarHoyo(p, m3, h, cont, 'junior')
        const valor = TARJETAS_DD[m3.id].junior[h] as number
        if (hoyo === 2) {
          // 4b: llega a la base y se cierra el CONTEXTO (otro teléfono / sesión nueva: login otra vez).
          const enBase = await esperarEnBase(admin, ids, ev.slugRyder, m3.grupo, m3.junior, hoyo, valor)
          if (Number(enBase) !== valor) b.hallazgo({ sev: 'P0', rol, que: `El golpe de ${primerNombreDD(m3.junior)} en el hoyo 2 no llegó a la base en 20 s (base: ${enBase})` })
          await ctx.close()
          ctx = await nuevoContexto(browser, b, 'anotador-salida-2-sesion-nueva')
          const pl = await ctx.newPage(); await login(pl, emailDD(m3.anotador)); await pl.close()
          p = await entrarSalida2(ctx, b, ev, rol, `${fotoBase}-vuelta-contexto`)
          await verificarVuelta(p, b, rol, 'contexto cerrado + login de nuevo', hoyo, valor, `${fotoBase}-h2-tras-cerrar-contexto`, admin, ids, ev)
        } else {
          // 4a: se cierra la PÁGINA al tiro (sin esperar nada) y se vuelve en el mismo teléfono por la portada.
          await p.close()
          p = await entrarSalida2(ctx, b, ev, rol, `${fotoBase}-vuelta-pagina`)
          await verificarVuelta(p, b, rol, 'página cerrada al tiro', hoyo, valor, `${fotoBase}-h3-tras-cerrar-pagina`, admin, ids, ev)
        }
        // Completa el hoyo como cualquier anotador: lo que falte.
        const z3 = zonaMatch(p, m3.grupo)
        if (await filaVacia(filaDe(p, m3.junior, z3), PAR_LEONES[h])) await anotarHoyo(p, m3, h, cont, 'junior')
        await anotarHoyo(p, m3, h, cont, 'senior')
        await anotarHoyo(p, m4, h, cont)
      } else if (hoyo === 4) {
        // Caso 6b: el organizador pasa M4 a Felipe JUSTO cuando Lucas anota el golpe de Nico.
        await anotarHoyo(p, m3, h, cont)
        const pasar = await prepararTraspaso(pOrg, ev.slugRyder, m4.grupo, m4.senior)
        const z4 = zonaMatch(p, m4.grupo)
        // Un toque que guarda: «−» sobre el par gris (par − 1, distinto del número bueno de abajo).
        const tocado = PAR_LEONES[h] - 1
        const anotar = filaDe(p, m4.junior, z4).getByRole('button', { name: '−', exact: true })
        await Promise.all([pasar.click(), anotar.click()])
        await cerrarHojaListo(pOrg, m4.grupo)
        const aviso = await z4.getByText(/^Ahora la anota /).waitFor({ timeout: 60_000 }).then(() => true, () => false)
        await foto(p, `${fotoBase}-carrera-traspaso`)
        const tras = await esperarEnBase(admin, ids, ev.slugRyder, m4.grupo, m4.junior, hoyo, tocado, 15_000)
        paso(`carrera: aviso «Ahora la anota» ${aviso}; base hoyo ${hoyo} de ${primerNombreDD(m4.junior)} = ${tras}`)
        // De vuelta a Lucas.
        const volver = await prepararTraspaso(pOrg, ev.slugRyder, m4.grupo, m4.anotador)
        await volver.click()
        await cerrarHojaListo(pOrg, m4.grupo)
        const fila = filaDe(p, m4.junior, z4)
        if (!(await fila.waitFor({ timeout: 60_000 }).then(() => true, () => false))) { await p.reload(); await fila.waitFor({ timeout: 30_000 }) }
        await p.getByRole('status').filter({ hasText: 'Actualizando la tarjeta' }).waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {})
        if ((await hoyoActual(p)) !== hoyo) paso(`tras la vuelta la pantalla quedó en el hoyo ${await hoyoActual(p)}`)
        const vacia = await filaVacia(fila, PAR_LEONES[h])
        const enBase = (await golpesEnBase(admin, ids, ev.slugRyder, m4.grupo, m4.junior))[String(hoyo)]
        await foto(p, `${fotoBase}-carrera-vuelta`)
        const linea = `golpe tocado durante el traspaso: base ${enBase} (tocado: ${tocado}), pantalla al volver ${vacia ? 'VACÍA' : 'con número'}`
        paso(linea)
        if (enBase != null && Number(enBase) !== tocado) b.hallazgo({ sev: 'P0', rol, que: `Carrera traspaso/golpe: el golpe quedó distinto (duplicado o pisado). ${linea}`, evidencia: `${fotoBase}-carrera-vuelta.png` })
        else if (enBase == null && !vacia) b.hallazgo({ sev: 'P0', rol, que: `Carrera traspaso/golpe: la pantalla muestra el golpe pero la base no lo tiene (pérdida silenciosa). ${linea}`, evidencia: `${fotoBase}-carrera-vuelta.png` })
        else if (enBase == null) b.hallazgo({ sev: 'P2', rol, que: `Carrera traspaso/golpe: el golpe tocado justo cuando el comité pasaba la tarjeta se perdió, aunque al volver se ve vacío (hay que anotarlo de nuevo). ${linea}`, evidencia: `${fotoBase}-carrera-vuelta.png` })
        else paso('carrera: el golpe quedó una vez, ni perdido ni duplicado')
        // El número bueno es otro (6): si el golpe apartado de la carrera (5) se reenvía después, pisa al bueno.
        const bueno = TARJETAS_DD[m4.id].junior[h] as number
        if (vacia) await anotarGolpes(fila, bueno, PAR_LEONES[h], cont)
        else if (bueno !== tocado) await anotarGolpes(fila, bueno, PAR_LEONES[h], cont, tocado)
        const quedo = await esperarEnBase(admin, ids, ev.slugRyder, m4.grupo, m4.junior, hoyo, bueno, 15_000)
        paso(`carrera: el anotador deja el hoyo ${hoyo} de ${primerNombreDD(m4.junior)} en ${bueno}; base ${quedo}`)
        await anotarHoyo(p, m4, h, cont, 'senior')
      } else {
        for (const m of [m3, m4]) if (abiertos.has(m.id) && h < fin[m.id]) await anotarHoyo(p, m, h, cont)
      }
      await foto(p, `${fotoBase}-h${hoyo}`)
      if (abiertos.has(m4.id) && hoyo === fin[m4.id]) {
        // Caso 6c: dos toques rápidos en «Finalizar match 4» y en «Finalizar».
        const rojoAntes = b.red.length
        await finalizarMatch(p, m4, { n: 0 }, fotoBase, true)
        const ok = await zonaMatch(p, m4.grupo).getByText('Match finalizado.').waitFor({ timeout: 20_000 }).then(() => true, () => false)
        const sigue = p.url().includes('/score-grupo') && (await zonaMatch(p, m3.grupo).isVisible())
        await foto(p, `${fotoBase}-M4-doble-finalizar`)
        const errores = b.red.slice(rojoAntes).filter((r) => r.rol.startsWith('anotador-salida-2'))
        const h4 = (await golpesEnBase(admin, ids, ev.slugRyder, m4.grupo, m4.junior))['4']
        paso(`tras finalizar M4: hoyo 4 de ${primerNombreDD(m4.junior)} en base = ${h4} (anotado ${TARJETAS_DD[m4.id].junior[3]}, tocado en la carrera ${PAR_LEONES[3]})`)
        if (Number(h4) !== TARJETAS_DD[m4.id].junior[3]) b.hallazgo({ sev: 'P0', rol, que: `Carrera traspaso/golpe: al finalizar, el hoyo 4 de ${primerNombreDD(m4.junior)} quedó en ${h4} y no en el ${TARJETAS_DD[m4.id].junior[3]} que dejó el anotador: el golpe apartado de la carrera se reenvió y pisó la corrección`, evidencia: `${fotoBase}-M4-doble-finalizar.png`, donde: 'score-grupo/hooks/apartados-del-envio.ts:10-19 (golpesAReintentar)' })
        paso(`doble «Finalizar» en M4: finalizado ${ok}, M3 sigue en pantalla ${sigue}, respuestas 4xx/5xx ${JSON.stringify(errores)}`)
        if (!ok || !sigue) b.hallazgo({ sev: 'P0', rol, que: `Doble toque en «Finalizar» de ${m4.grupo}: finalizado=${ok}, sigue la salida con ${m3.grupo}=${sigue}`, evidencia: `${fotoBase}-M4-doble-finalizar.png` })
        if (errores.length) b.hallazgo({ sev: 'P2', rol, que: `Doble toque en «Finalizar» de ${m4.grupo} dispara respuestas de error: ${JSON.stringify(errores).slice(0, 200)}`, evidencia: `${fotoBase}-M4-doble-finalizar.png` })
        abiertos.delete(m4.id)
      }
      if (hoyo === 9) break
      await siguiente(p, { n: 0 })
    }
    await finalizarMatch(p, m3, { n: 0 }, fotoBase)
    const aterriza = await p.waitForURL(/[?&]match=/, { timeout: 30_000 }).then(() => true, () => false)
    await foto(p, `${fotoBase}-tras-finalizar`)
    paso(`tras finalizar el último match → ${p.url()} (aterriza: ${aterriza})`)
  } catch (err) {
    b.hallazgo({ sev: 'P0', rol, que: `El anotador no pudo terminar la salida 2: ${String(err).slice(0, 240)}`, evidencia: `${fotoBase}-error.png` })
    for (const pg of ctx.pages()) await foto(pg, `${fotoBase}-error`).catch(() => {})
  } finally {
    await ctx.close().catch(() => {})
    await orgCtx.close()
  }
}

