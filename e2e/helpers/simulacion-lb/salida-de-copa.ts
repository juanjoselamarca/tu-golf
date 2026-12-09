import type { Browser, BrowserContext, Locator, Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, EVIDENCIA, foto, login, nuevoContexto, type Evento } from './base'
import { email, jugador, MATCHES, ORGANIZADOR, SALIDA_COMPARTIDA, TARJETAS_RYDER } from './datos'
import { esperado } from './esperado'
import { PAR_LEONES } from './oraculo'
import { anotarGolpes, entrarATarjeta, nombreMatch, nombresDeLaSalida, pasarTarjeta, primerNombre, siguiente, tarjetaDe, tocar, toques } from './comun'

/**
 * La salida compartida del Ryder (M3 + M4, misma hora, un anotador): los dos matches en UNA pantalla del anotador de la
 * copa, como en el evento. Recorre: las dos tarjetas con los colores de cada lado (el anotador NO es organizador: el
 * lado llega por el embed de categories), ?clasico=1, hoyo dado en M4, sin señal + recarga, traspaso de M4 a otro
 * teléfono y de vuelta, M4 decidido 4&3 con M3 hasta el 9, «Finalizar match N» por tarjeta y aterrizaje en la copa.
 * Las capturas de diseño (390, y la fila a 360/375) van a <repo>/.claude/evidencia-v26-scorer/.
 */

const DIR_V26 = join(EVIDENCIA, '..', '..', 'evidencia-v26-scorer')
const tarjetaDelMatch = (p: Page, k: number): Locator => p.getByRole('region', { name: new RegExp(`^${nombreMatch(k)}:`) })

/** Captura en claro y oscuro (la página entera, o solo `zona`). */
async function capturar(p: Page, nombre: string, zona?: Locator) {
  mkdirSync(DIR_V26, { recursive: true })
  const antes = await p.evaluate(() => document.documentElement.getAttribute('data-theme'))
  for (const tema of ['light', 'dark']) {
    await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), tema)
    await p.waitForTimeout(300)
    const path = join(DIR_V26, `${nombre}-${tema}.png`)
    if (zona) await zona.screenshot({ path })
    else await p.screenshot({ path })
  }
  await p.evaluate((t) => { if (t) document.documentElement.setAttribute('data-theme', t) }, antes)
}

/** La fila del jugador a 360 y 375 px (nombres largos, «Ganó el hoyo», «Se retiró»), y de vuelta a 390. */
async function capturarAnchos(p: Page, k: number, nombre: string) {
  for (const ancho of [360, 375]) {
    await p.setViewportSize({ width: ancho, height: 844 })
    await p.waitForTimeout(300)
    await capturar(p, `${nombre}-${ancho}`, tarjetaDelMatch(p, k))
  }
  await p.setViewportSize({ width: 390, height: 844 })
  await p.waitForTimeout(300)
}

/** Lados de la copa pintados en la pantalla del anotador (anillos con data-lado A y B). */
async function ladosPintados(p: Page): Promise<{ A: number; B: number; sin: number }> {
  const n = (l: string) => p.locator(`.scorer-pantalla span[aria-hidden="true"][data-lado="${l}"]`).count()
  return { A: await n('A'), B: await n('B'), sin: await p.locator('.scorer-pantalla span[aria-hidden="true"][data-lado="ninguno"]').count() }
}

/** El organizador (otro teléfono) le pasa la tarjeta de `grupo` a `clave`. */
async function organizadorPasa(ctx: BrowserContext, ev: Evento, grupo: string, clave: string) {
  const p = ctx.pages()[0] ?? (await ctx.newPage())
  if (!p.url().includes(`/organizador/${ev.slugRyder}/scoring`)) {
    await p.goto(`/organizador/${ev.slugRyder}/scoring`)
    await p.getByRole('button', { name: /^Cambiar anotador de / }).first().waitFor({ timeout: 30_000 })
  }
  const cont = { n: 0 }
  await pasarTarjeta(p, grupo, clave, cont)
  toques.push({ rol: 'organizador', tarea: `pasarle ${grupo} a ${jugador(clave).nombre} en juego`, n: cont.n })
}

/** Anota un hoyo del match `k` en su tarjeta (golpes o hoyo dado). */
async function anotarHoyoDelMatch(p: Page, b: Bitacora, rol: string, k: number, h: number, cont: { n: number }, fotoBase: string) {
  const m = MATCHES[k]
  const t = TARJETAS_RYDER[m.id]
  const zona = tarjetaDelMatch(p, k)
  const nJ = primerNombre(m.junior), nS = primerNombre(m.senior)
  const gj = t.junior[h], gs = t.senior[h]
  if (gj === 'gana-a' || gj === 'gana-b' || gs === 'gana-a' || gs === 'gana-b') {
    const ganador = (gj === 'gana-b' || gs === 'gana-b') ? nS : nJ
    await tocar(tarjetaDe(p, ganador, zona).getByRole('button', { name: /Gana el hoyo/ }), cont)
    await p.waitForTimeout(300)
    const confirmar = tarjetaDe(p, ganador, zona).getByRole('button', { name: /toca otra vez/i })
    if (await confirmar.count()) await tocar(confirmar, cont)
    if (!(await zona.getByText('✓ Ganó', { exact: true }).count())) {
      b.hallazgo({ sev: 'P1', rol, que: `${m.id} hoyo ${h + 1}: tras «Gana el hoyo» la fila no dice «Ganó el hoyo»`, evidencia: `${fotoBase}-h${h + 1}-gana.png` })
    }
    await foto(p, `${fotoBase}-h${h + 1}-gana`)
    return
  }
  await anotarGolpes(tarjetaDe(p, nJ, zona), gj as number, PAR_LEONES[h], cont)
  await anotarGolpes(tarjetaDe(p, nS, zona), gs as number, PAR_LEONES[h], cont)
}

/** «Finalizar match N» al pie de la tarjeta del match `k` y la hoja de confirmación. */
async function finalizarMatch(p: Page, k: number, cont: { n: number }, fotoBase: string) {
  const zona = tarjetaDelMatch(p, k)
  await tocar(zona.getByRole('button', { name: `Finalizar ${nombreMatch(k).toLowerCase()}`, exact: true }), cont)
  await p.waitForTimeout(600)
  await foto(p, `${fotoBase}-hoja-finalizar-${MATCHES[k].id}`)
  await tocar(p.getByRole('button', { name: 'Finalizar', exact: true }), cont)
}

export async function jugarSalidaRyder(browser: Browser, b: Bitacora, ev: Evento) {
  const ks = MATCHES.flatMap((m, k) => (SALIDA_COMPARTIDA.includes(m.id) ? [k] : []))
  const [k3, k4] = ks
  const anotador = MATCHES[k3].anotador
  const rol = `anotador ${anotador} (salida ${ks.map(nombreMatch).join(' + ')})`
  const ctx = await nuevoContexto(browser, b, `anotador-${anotador}-ryder-salida`)
  const orgCtx = await nuevoContexto(browser, b, 'organizador-traspaso')
  const fotoBase = '5s-ryder-salida'
  const e = esperado()
  const fin = Object.fromEntries(ks.map((k) => [k, e.matches[k].r.hoyosJugados]))
  const paso = (que: string) => b.log(`${rol}: ${que}`)
  try {
    const pag = await ctx.newPage(); await login(pag, email(anotador)); await pag.close()
    const pOrg = await orgCtx.newPage(); await login(pOrg, ORGANIZADOR.email)
    // Un botón por salida en la portada: «Anotar Match 3 y 4» abre la pantalla de los dos.
    const { p, n } = await entrarATarjeta(ctx, b, ev, rol, nombresDeLaSalida(ks.map(nombreMatch)), fotoBase)
    toques.push({ rol, tarea: 'portada → salida (con sesión)', n })
    const codigo = new URL(p.url()).pathname.split('/')[2]

    await tarjetaDelMatch(p, k4).waitFor({ timeout: 20_000 }).catch(() => {})
    // 1. Los dos matches en una pantalla, con los colores de su lado (el anotador no es organizador).
    for (const k of ks) {
      if (!(await tarjetaDelMatch(p, k).isVisible().catch(() => false))) {
        b.hallazgo({ sev: 'P0', rol, que: `La salida de ${ks.map(nombreMatch).join(' y ')} (misma hora, mismo anotador) no muestra la tarjeta de ${nombreMatch(k)} en la pantalla del anotador`, evidencia: `${fotoBase}-tarjeta.png` })
        throw new Error(`sin la tarjeta de ${nombreMatch(k)}`)
      }
    }
    paso('las dos tarjetas en una pantalla')
    const lados = await ladosPintados(p)
    paso(`anillos: A=${lados.A} B=${lados.B} sin lado=${lados.sin}`)
    if (lados.A < 2 || lados.B < 2 || lados.sin > 0) b.hallazgo({ sev: 'P1', rol, que: `El anotador (no organizador) no ve el color del lado de cada jugador: anillos A=${lados.A}, B=${lados.B}, sin lado=${lados.sin} (¿llega el embed de categories?)`, evidencia: `${fotoBase}-tarjeta.png` })
    await capturar(p, 'scorer-390')

    // 2. ?clasico=1: el scorer de siempre (sin tarjetas de match), sin anotar nada.
    const pc = await ctx.newPage()
    await pc.goto(`/ronda-libre/${codigo}/score-grupo?clasico=1`)
    await pc.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
    await pc.waitForTimeout(1500)
    const regiones = await pc.getByRole('region', { name: /^Match \d+:/ }).count()
    const controles = await pc.getByRole('button', { name: /^Anotar par \d|^\+$/ }).count()
    await foto(pc, `${fotoBase}-clasico`)
    if (regiones > 0 || controles === 0) b.hallazgo({ sev: 'P1', rol, que: `?clasico=1 no muestra el scorer clásico (tarjetas de match ${regiones}, controles ${controles})`, evidencia: `${fotoBase}-clasico.png` })
    else paso('?clasico=1 muestra el scorer clásico')
    await pc.close()

    const abiertos = new Set(ks)
    for (let h = 0; h < 9; h++) {
      const cont = { n: 0 }
      if (h === 3) {
        // 3. Sin señal desde el hoyo 4: recarga y la salida abre igual con las dos tarjetas.
        await ctx.setOffline(true)
        await p.reload({ waitUntil: 'domcontentloaded' }).catch((err) => paso(`recarga sin señal: ${String(err).slice(0, 120)}`))
        await p.getByText(/^Cargando|^Preparando/).first().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
        const visibles = await Promise.all(ks.map((k) => tarjetaDelMatch(p, k).isVisible().catch(() => false)))
        await foto(p, `${fotoBase}-sin-senal-recarga`)
        if (visibles.some((v) => !v)) b.hallazgo({ sev: 'P0', rol, que: `Sin señal, al recargar la salida no abre con las dos tarjetas (${ks.map((k, i) => `${nombreMatch(k)} ${visibles[i] ? 'sí' : 'no'}`).join(', ')})`, evidencia: `${fotoBase}-sin-senal-recarga.png` })
        else paso('sin señal + recarga: abre con las dos tarjetas')
      }
      if (h === 4) {
        await ctx.setOffline(false)
        await p.waitForTimeout(3000)
        paso('vuelve la señal en el hoyo 5')
        // 4. Traspaso de UNA tarjeta: el organizador le pasa M4 a otro teléfono y después se la devuelve.
        const otro = MATCHES[k4].senior
        await organizadorPasa(orgCtx, ev, nombreMatch(k4), otro)
        const aviso = tarjetaDelMatch(p, k4).getByText(/^Ahora la anota /)
        const llego = await aviso.waitFor({ timeout: 60_000 }).then(() => true, () => false)
        await foto(p, `${fotoBase}-traspaso-M4`)
        if (!llego) b.hallazgo({ sev: 'P1', rol, que: `El organizador le pasó ${nombreMatch(k4)} a ${jugador(otro).nombre} y en 60 s la tarjeta del anotador no dice «Ahora la anota …»`, evidencia: `${fotoBase}-traspaso-M4.png` })
        else paso(`traspaso: «${(await aviso.textContent())?.trim()}»; ${nombreMatch(k3)} sigue anotable=${await tarjetaDe(p, primerNombre(MATCHES[k3].junior), tarjetaDelMatch(p, k3)).isVisible()}`)
        if (llego) await capturar(p, 'scorer-traspaso-390')
        await organizadorPasa(orgCtx, ev, nombreMatch(k4), anotador)
        const vuelve = tarjetaDe(p, primerNombre(MATCHES[k4].junior), tarjetaDelMatch(p, k4))
        if (!(await vuelve.waitFor({ timeout: 60_000 }).then(() => true, () => false))) {
          b.hallazgo({ sev: 'P1', rol, que: `${nombreMatch(k4)} volvió a ${jugador(anotador).nombre} y su tarjeta no se puede anotar de nuevo sin recargar`, evidencia: `${fotoBase}-traspaso-vuelta.png` })
          await foto(p, `${fotoBase}-traspaso-vuelta`)
          await p.reload()
          await vuelve.waitFor({ timeout: 30_000 })
        } else paso(`${nombreMatch(k4)} volvió y se anota de nuevo`)
        // Al volver, la tarjeta se repinta desde el servidor (lo que anotó el otro teléfono) y no toma golpes mientras
        // tanto: la barra dice «Actualizando…». Un anotador real espera a que vuelva «Siguiente».
        const actualizando = p.getByRole('status').filter({ hasText: 'Actualizando la tarjeta' })
        const t0 = Date.now()
        await p.waitForTimeout(1500) // el repintado arranca en el efecto que sigue a la vuelta
        await actualizando.waitFor({ state: 'hidden', timeout: 30_000 }).catch(() => {})
        paso(`repintado tras la vuelta: ${Date.now() - t0} ms`)
      }
      for (const k of ks) if (abiertos.has(k) && h < fin[k]) await anotarHoyoDelMatch(p, b, rol, k, h, cont, fotoBase)
      if (h === 1) { await capturar(p, 'scorer-gana-390'); await capturarAnchos(p, k4, 'fila-gana') ; await capturarAnchos(p, k3, 'fila-nombre-largo') }
      if (h === 0) await foto(p, `${fotoBase}-h1`)
      toques.push({ rol, tarea: `anotar hoyo ${h + 1} (2 matches)`, n: cont.n })
      // 5. El match decidido se finaliza en SU tarjeta; el otro sigue en la pantalla.
      for (const k of ks) {
        if (!abiertos.has(k) || h + 1 !== fin[k] || h + 1 === 9) continue
        const cf = { n: 0 }
        await finalizarMatch(p, k, cf, fotoBase)
        toques.push({ rol, tarea: `finalizar ${nombreMatch(k)} (${e.matches[k].r.texto})`, n: cf.n })
        abiertos.delete(k)
        // El cierre viaja al servidor: con la máquina cargada «Finalizando…» dura más de 1,5 s (corrida del 4-dic). Un
        // anotador real espera a que la tarjeta diga «Match finalizado.»; pasados 20 s sí es un problema.
        const cerrado = await tarjetaDelMatch(p, k).getByText('Match finalizado.').waitFor({ timeout: 20_000 }).then(() => true, () => false)
        const sigue = p.url().includes('/score-grupo')
        await foto(p, `${fotoBase}-${MATCHES[k].id}-finalizado`)
        if (!cerrado || !sigue) b.hallazgo({ sev: 'P0', rol, que: `Finalizar ${nombreMatch(k)} con el otro match en juego: tarjeta «Match finalizado» ${cerrado}, sigue en la pantalla ${sigue} (${p.url()})`, evidencia: `${fotoBase}-${MATCHES[k].id}-finalizado.png` })
        else paso(`${nombreMatch(k)} finalizado ${e.matches[k].r.texto}; la pantalla sigue con el otro`)
      }
      if (h === 5) await capturar(p, 'scorer-uno-finalizado-390')
      if (abiertos.size === 0 || h === 8) break
      await siguiente(p, { n: 0 })
    }
    // 6. El último match se finaliza en su tarjeta y la app aterriza en ese match de la copa.
    for (const k of [...abiertos]) {
      const cf = { n: 0 }
      if (abiertos.size === 1) {
        await tocar(p.getByRole('tab', { name: 'Leaderboard' }), cf).catch(() => {})
        await p.getByRole('tabpanel').first().waitFor({ timeout: 15_000 }).catch(() => {})
        await p.waitForTimeout(2500)
        await capturar(p, 'scorer-tablero-390')
        await tocar(p.getByRole('tab', { name: 'Scorecard' }), cf).catch(() => {})
        await p.waitForTimeout(500)
      }
      await finalizarMatch(p, k, cf, fotoBase)
      toques.push({ rol, tarea: `finalizar ${nombreMatch(k)} (último)`, n: cf.n })
      abiertos.delete(k)
    }
    const aterriza = await p.waitForURL(/[?&]match=/, { timeout: 30_000 }).then(() => true, () => false)
    await p.waitForTimeout(2000)
    await foto(p, `${fotoBase}-tras-finalizar`)
    if (!aterriza) b.hallazgo({ sev: 'P1', rol, que: `Al finalizar el último match de la salida no aterriza en su match de la copa (?match=): ${p.url()}`, evidencia: `${fotoBase}-tras-finalizar.png` })
    else paso(`tras finalizar → ${p.url()}`)
  } catch (err) {
    b.hallazgo({ sev: 'P0', rol, que: `El anotador no pudo terminar la salida ${ks.map(nombreMatch).join(' + ')}: ${String(err).slice(0, 220)}`, evidencia: `${fotoBase}-error.png` })
    for (const pg of ctx.pages()) await foto(pg, `${fotoBase}-error`).catch(() => {})
  } finally {
    await ctx.close()
    await orgCtx.close()
  }
}
