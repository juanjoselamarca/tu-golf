import type { Browser, Locator, Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Bitacora, EVIDENCIA, foto, login, nuevoContexto, type Evento } from './base'
import { email, PAREJAS, TARJETAS_PH } from './datos'
import { esperado } from './esperado'
import { PAR_LEONES } from './oraculo'
import { irAPaso, anotarGolpes, asignarGrupo, asignarTees, crearGrupos, entrarATarjeta, finalizar, iniciar, nombrePareja, nombresDeLaSalida, siguiente, tarjetaDe, tocar, toques } from './comun'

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

const DIR_V26_PH = join(EVIDENCIA, '..', '..', 'evidencia-v26-ph')

/** La tarjeta de la pareja en la pantalla de la salida (`SharedBallTeamCard`, ancla `tarjeta-del-hoyo-<equipo>`). */
const tarjetaDeLaPareja = (p: Page, id: string): Locator => p.locator('[id^="tarjeta-del-hoyo-"]').filter({ hasText: nombrePareja(id) })

/** Captura a `ancho` px en claro y oscuro (diseño v26, ScorerPH). */
async function capturarPH(p: Page, nombre: string, ancho = 390) {
  mkdirSync(DIR_V26_PH, { recursive: true })
  if (ancho !== 390) { await p.setViewportSize({ width: ancho, height: 844 }); await p.waitForTimeout(300) }
  const antes = await p.evaluate(() => document.documentElement.getAttribute('data-theme'))
  for (const tema of ['light', 'dark']) {
    await p.evaluate((t) => document.documentElement.setAttribute('data-theme', t), tema)
    await p.waitForTimeout(300)
    await p.screenshot({ path: join(DIR_V26_PH, `${nombre}-${ancho}-${tema}.png`) })
  }
  await p.evaluate((t) => { if (t) document.documentElement.setAttribute('data-theme', t) }, antes)
  if (ancho !== 390) { await p.setViewportSize({ width: 390, height: 844 }); await p.waitForTimeout(300) }
}

/**
 * Un anotador del Padre-Hijo anota las 2 parejas de su salida en UNA pantalla (diseño v26): un hoyo y un «Siguiente»
 * para las dos, cada pareja con su − / +, y «Finalizar <pareja>» al pie de cada tarjeta. La salida 1 además recarga sin
 * señal en el hoyo 13 (las dos parejas abren igual) y deja las capturas de diseño.
 */
export async function jugarSalida(browser: Browser, b: Bitacora, ev: Evento, salida: number) {
  const parejas = PAREJAS.filter((x) => x.salida === salida)
  const anotador = parejas[0].anotador
  const rol = `anotador ${anotador} (salida ${salida} del Padre-Hijo)`
  const ctx = await nuevoContexto(browser, b, `anotador-${anotador}-ph`)
  const fotoBase = `6${salida}-ph-salida${salida}`
  const paso = (que: string) => b.log(`${rol}: ${que}`)
  const conCapturas = salida === 1
  try {
    const pag = await ctx.newPage(); await login(pag, email(anotador)); await pag.close()
    const { p, n } = await entrarATarjeta(ctx, b, ev, rol, nombresDeLaSalida(parejas.map((x) => nombrePareja(x.id))), fotoBase)
    toques.push({ rol, tarea: `portada → salida (${parejas.map((x) => x.id).join(' + ')})`, n })
    for (const pa of parejas) await tarjetaDeLaPareja(p, pa.id).waitFor({ timeout: 20_000 }).catch(() => {})
    const visibles = await Promise.all(parejas.map((pa) => tarjetaDeLaPareja(p, pa.id).isVisible().catch(() => false)))
    if (visibles.some((v) => !v)) {
      b.hallazgo({ sev: 'P0', rol, que: `La salida ${salida} (misma hora, mismo anotador) no muestra las dos parejas en una pantalla (${parejas.map((pa, i) => `${pa.id} ${visibles[i] ? 'sí' : 'no'}`).join(', ')})`, evidencia: `${fotoBase}-tarjeta.png` })
      throw new Error('sin las dos parejas en la pantalla de la salida')
    }
    paso('las dos parejas en una pantalla')
    if (conCapturas) await capturarPH(p, 'ph-salida-inicio')

    for (let h = 0; h < 9; h++) {
      const cont = { n: 0 }
      if (conCapturas && h === 3) {
        // Sin señal desde el hoyo 13: recarga y la salida abre igual con las dos parejas y lo anotado.
        await ctx.setOffline(true)
        await p.reload({ waitUntil: 'domcontentloaded' }).catch((err) => paso(`recarga sin señal: ${String(err).slice(0, 120)}`))
        await p.getByText(/^Cargando|^Preparando/).first().waitFor({ state: 'hidden', timeout: 20_000 }).catch(() => {})
        await p.waitForTimeout(1500)
        const ok = await Promise.all(parejas.map((pa) => tarjetaDeLaPareja(p, pa.id).isVisible().catch(() => false)))
        await foto(p, `${fotoBase}-sin-senal-recarga`)
        if (ok.some((v) => !v)) b.hallazgo({ sev: 'P0', rol, que: `Sin señal, al recargar la salida del Padre-Hijo no abre con las dos parejas`, evidencia: `${fotoBase}-sin-senal-recarga.png` })
        else paso('sin señal + recarga: abre con las dos parejas')
      }
      if (conCapturas && h === 5) { await ctx.setOffline(false); await p.waitForTimeout(3000); paso('vuelve la señal en el hoyo 15') }
      for (const pa of parejas) await anotarGolpes(tarjetaDeLaPareja(p, pa.id), TARJETAS_PH[pa.id][h], PAR_LEONES[9 + h], cont)
      if (h === 0) await foto(p, `${fotoBase}-h10`)
      if (conCapturas && h === 3) { await capturarPH(p, 'ph-salida-h13'); await capturarPH(p, 'ph-salida-h13', 360) }
      toques.push({ rol, tarea: `anotar hoyo ${10 + h} (2 parejas, una pantalla)`, n: cont.n })
      if (h < 8) await siguiente(p, { n: 0 })
    }
    // Cada pareja se finaliza en SU tarjeta: la primera queda «Tarjeta finalizada» y la pantalla sigue con la otra.
    for (const [i, pa] of parejas.entries()) {
      const cf = { n: 0 }
      const ultima = i === parejas.length - 1
      await tocar(p.getByRole('button', { name: `Finalizar ${nombrePareja(pa.id)}`, exact: true }), cf)
      await p.waitForTimeout(600)
      if (conCapturas && i === 0) await capturarPH(p, 'ph-salida-hoja-finalizar')
      await tocar(p.getByRole('button', { name: 'Finalizar', exact: true }), cf)
      toques.push({ rol, tarea: `finalizar la tarjeta de ${pa.id}`, n: cf.n })
      if (!ultima) {
        const cerrada = await p.getByText('Tarjeta finalizada.').waitFor({ timeout: 30_000 }).then(() => true, () => false)
        const sigue = p.url().includes('/score-grupo')
        await foto(p, `${fotoBase}-${pa.id}-fin`)
        if (!cerrada || !sigue) b.hallazgo({ sev: 'P0', rol, que: `Finalizar ${pa.id} con la otra pareja en juego: «Tarjeta finalizada» ${cerrada}, sigue en la pantalla ${sigue} (${p.url()})`, evidencia: `${fotoBase}-${pa.id}-fin.png` })
        else paso(`${pa.id} finalizada; la pantalla sigue con la otra pareja`)
        if (conCapturas) await capturarPH(p, 'ph-salida-una-finalizada')
      }
    }
    const aterriza = await p.waitForURL(/finished=true/, { timeout: 30_000 }).then(() => true, () => false)
    await p.waitForTimeout(2000)
    await foto(p, `${fotoBase}-tras-finalizar`)
    if (!aterriza) b.hallazgo({ sev: 'P1', rol, que: `Al finalizar la última pareja de la salida no aterriza en la tarjeta finalizada: ${p.url()}`, evidencia: `${fotoBase}-tras-finalizar.png` })
    else paso(`tras finalizar → ${p.url()}`)
  } catch (e) {
    b.hallazgo({ sev: 'P0', rol, que: `El anotador no pudo terminar la salida ${salida}: ${String(e).slice(0, 220)}`, evidencia: `${fotoBase}-error.png` })
    for (const pg of ctx.pages()) await foto(pg, `${fotoBase}-error`).catch(() => {})
  } finally {
    await ctx.close()
  }
}
