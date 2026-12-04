import type { Browser, Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Bitacora, foto, login, nuevoContexto, type Evento } from './base'
import { email, PAREJAS, TARJETAS_PH } from './datos'
import { esperado } from './esperado'
import { PAR_LEONES } from './oraculo'
import { irAPaso, anotarGolpes, asignarGrupo, asignarTees, crearGrupos, entrarATarjeta, finalizar, iniciar, nombrePareja, siguiente, tarjetaDe, toques } from './comun'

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

/** Un anotador del Padre-Hijo anota las 2 parejas de su salida (una pestaña por tarjeta), hoyo a hoyo del 10 al 18. */
export async function jugarSalida(browser: Browser, b: Bitacora, ev: Evento, salida: number) {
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
