import type { Browser, Page } from '@playwright/test'
import { Bitacora, CLAVE, evidenciaDir, foto, login, nuevoContexto, type Evento } from './base'
import { email, jugador, MATCHES, TARJETAS_RYDER } from './datos'
import { esperado } from './esperado'
import { PAR_LEONES } from './oraculo'
import { abrirFila, irAPaso, asignarGrupo, asignarTees, crearGrupos, entrarATarjeta, finalizar, iniciar, nombreMatch, primerNombre, siguiente, slugDe, tarjetaDe, tocar, toques, anotarGolpes } from './comun'
import { join } from 'node:path'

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

/** El Ryder deja a sus anotadores elegidos ANTES de iniciar, en el paso Grupos (el Padre-Hijo, después, en Tarjetas). */
export const ANOTADOR_ANTES_DE_INICIAR = MATCHES.map((m, k) => ({ ...m, k }))

/**
 * Antes de iniciar, el comité elige en Grupos quién anota cada salida («Anota», uno por salida). El match que sale a la
 * misma hora que otro no tiene selector: lo anota el de su salida (Match 4 con Match 3). Después de iniciar cada anotador abre su tarjeta
 * directo, sin que nadie le traspase nada.
 */
async function elegirAnotadorAntesDeIniciar(p: Page, b: Bitacora) {
  let heredados = 0
  for (const m of ANOTADOR_ANTES_DE_INICIAR) {
    const nombre = jugador(m.anotador).nombre
    const sel = p.getByRole('combobox', { name: `Quién anota ${nombreMatch(m.k)}`, exact: true })
    if (!(await sel.count())) {
      // Uno por salida (08-dic): el segundo match de la salida no tiene selector, dice quién lo anota.
      if (await p.locator('[data-testid^="anotador-de-"]', { hasText: `Lo anota ${nombre}` }).count()) {
        heredados++; b.log(`organizador: ${nombreMatch(m.k)} lo anota ${nombre}, igual que su salida`); continue
      }
      b.hallazgo({ sev: 'P1', rol: 'organizador', que: `En Grupos, antes de iniciar, no aparece «Anota» en ${nombreMatch(m.k)}` })
      continue
    }
    const valor = await sel.locator('option', { hasText: nombre }).first().getAttribute('value').catch(() => null)
    if (!valor) { b.hallazgo({ sev: 'P1', rol: 'organizador', que: `«Anota» de ${nombreMatch(m.k)} no ofrece a ${nombre}` }); continue }
    if ((await sel.inputValue()) === valor) { heredados++; b.log(`organizador: ${nombreMatch(m.k)} ya tomó a ${nombre} de su salida`); continue }
    await sel.selectOption(valor)
    // Se guarda y se relee: el campo queda habilitado con el valor que quedó en la base.
    await p.waitForFunction(([a, v]) => { const e = document.querySelector(`select[aria-label="${a}"]`) as HTMLSelectElement | null; return !!e && !e.disabled && e.value === v },
      [`Quién anota ${nombreMatch(m.k)}`, valor] as const, { timeout: 15_000 })
      .catch(() => b.hallazgo({ sev: 'P1', rol: 'organizador', que: `«Anota» de ${nombreMatch(m.k)} no quedó en ${nombre} tras elegirlo` }))
    await p.waitForTimeout(400)
  }
  await foto(p, '35b-ryder-anotador-antes-de-iniciar')
  const compartidas = ANOTADOR_ANTES_DE_INICIAR.filter((m, _, todos) => todos.some((o) => o.k < m.k && o.hora === m.hora && o.anotador === m.anotador)).length
  if (heredados < compartidas) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `Un match de la misma salida no tomó solo el anotador ya elegido (${heredados} de ${compartidas})`, evidencia: '35b-ryder-anotador-antes-de-iniciar.png' })
}

/** Ryder: 6 matches de 2, lado Junior/Senior en el panel (#962), Capitanes vale 2, un capitán por equipo, iniciar. */
export async function armarRyder(p: Page, b: Bitacora, ev: Evento) {
  await p.goto(ev.ryder)
  await irAPaso(p, 'Grupos')
  // Con hora de salida, como en el evento: M3 y M4 comparten la hora (y el anotador) y se anotan en una pantalla.
  await crearGrupos(p, b, MATCHES.map((_, k) => nombreMatch(k)), MATCHES.map((m) => m.hora))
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
  await p.waitForTimeout(1500)
  // Un capitán por equipo (inbox 10-dic): los dos del match de capitanes. La C va solo junto a ellos en el tablero.
  for (const [lado, clave] of [['Junior', MATCHES[0].junior], ['Senior', MATCHES[0].senior]] as const) {
    const capitan = p.getByRole('combobox', { name: lado, exact: true })
    if (await capitan.count()) { await capitan.selectOption({ label: jugador(clave).nombre }); await p.waitForTimeout(800) }
    else b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No aparece el selector de capitán del equipo ${lado}` })
  }
  await foto(p, '35-ryder-capitanes-vale-2')
  await elegirAnotadorAntesDeIniciar(p, b)
  await iniciar(p, b, 'ryder')
  await foto(p, '36-ryder-iniciado')
  // Iniciado, el panel salta a Tarjetas: la tabla de inscritos queda en «Jugadores».
  await p.goto(`/organizador/${slugDe(p.url())}/jugadores?paso=inscritos`)
  await p.getByRole('button', { name: /^Editar índice de / }).first().waitFor({ timeout: 20_000 }).catch(() => {})
  await corregirIndiceEnLaTabla(p, b, MATCHES[0].junior, 'en-juego')
}

/** Un anotador del Ryder juega su match de punta a punta, como en la cancha. */
export async function jugarMatch(browser: Browser, b: Bitacora, ev: Evento, k: number) {
  const m = MATCHES[k]
  const rol = `anotador ${m.anotador} (${nombreMatch(k)})`
  const ctx = await nuevoContexto(browser, b, `anotador-${m.anotador}-ryder`)
  const fotoBase = `5${k}-ryder-${m.id}`
  try {
    // El primer anotador llega SIN sesión (link → «¿Anotas? Ingresa» → entra → tarjeta); el resto, con la sesión abierta.
    const sinSesion = k === 0
    if (!sinSesion) { const pag = await ctx.newPage(); await login(pag, email(m.anotador)); await pag.close() }
    const { p, n } = await entrarATarjeta(ctx, b, ev, rol, nombreMatch(k), fotoBase, sinSesion ? { email: email(m.anotador), clave: CLAVE } : undefined)
    toques.push({ rol, tarea: sinSesion ? 'link → «¿Anotas? Ingresa» → entrar → tarjeta (sin sesión)' : 'link → tarjeta (con sesión)', n })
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
        await tocar(p.getByRole('button', { name: /anterior/i }).first(), cont)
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
