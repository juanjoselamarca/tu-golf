import type { Browser, Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, type Evento } from './base'
import { jugador, limpiar, MATCHES, PAREJAS, SALIDA_COMPARTIDA } from './datos'
import { irAPaso, nombreMatch, nombrePareja, pasarTarjeta, slugDe, toques } from './comun'
import { ANOTADOR_ANTES_DE_INICIAR, jugarMatch } from './juego-ryder'
import { jugarSalidaRyder } from './salida-de-copa'
import { jugarSalida } from './juego-ph'
import { espectadores } from './espectadores'
import { torreDeControl } from './torre-de-control'

/**
 * Etapas del LB Open después de la inscripción: armado (Ryder y Padre-Hijo), anotadores, juego en paralelo con
 * espectadores, comparación con el oráculo y cierre. Todo por la UI, como en la cancha, salvo el HCP del comité
 * (por SQL: su UI está en un PR sin mergear) y las lecturas de control.
 */
export { armarRyder } from './juego-ryder'
export { armarPadreHijo } from './juego-ph'
export { compararConOraculo } from './verificacion'
export { toques, slugDe }

/** El organizador elige el anotador de cada tarjeta en «Tarjetas» → «Cambiar anotador» (#945). */
export async function asignarAnotadores(p: Page, b: Bitacora, ev: Evento) {
  const tareas: Array<{ slug: string; grupo: string; anotador: string }> = [
    // El Ryder ya trae sus anotadores desde antes de iniciar (paso Grupos): nadie les traspasa la tarjeta.
    ...MATCHES.map((m, k) => ({ slug: ev.slugRyder, grupo: nombreMatch(k), anotador: m.anotador }))
      .filter((_, k) => !ANOTADOR_ANTES_DE_INICIAR.some((x) => x.k === k)),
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
      await pasarTarjeta(p, t.grupo, t.anotador, cont, primera ? ['45-org-elegir-anotador', '46-org-anotador-elegido'] : undefined)
      primera = false
    } catch (e) {
      await foto(p, `45-error-anotador-${t.grupo.replace(/\s+/g, '-')}`)
      b.hallazgo({ sev: 'P1', rol: 'organizador', que: `No pudo pasarle la tarjeta de ${t.grupo} a ${jugador(t.anotador).nombre}: ${String(e).slice(0, 160)}` })
    }
    toques.push({ rol: 'organizador', tarea: `elegir anotador de ${t.grupo}`, n: cont.n })
  }
  await foto(p, '47-org-tarjetas-con-anotador')
}

/** Los matches (M3 y M4 en una pantalla: misma salida) y las 4 salidas a la vez, cada uno en su celular, con los
 *  espectadores mirando. */
export async function jugarTodo(browser: Browser, b: Bitacora, ev: Evento, org: Page) {
  const hecho = { v: false }
  const espect = espectadores(browser, b, ev, org, hecho)
  // El organizador mira la torre de control (En juego) con tarjetas en juego (espera a que alguna lleve pocos hoyos),
  // claro y oscuro, y comprueba la alerta «Sin anotar» en una tarjeta atrasada.
  const torre = torreDeControl(browser, b, ev, hecho)
  const t0 = Date.now()
  await Promise.all([
    ...MATCHES.flatMap((m, k) => (SALIDA_COMPARTIDA.includes(m.id) ? [] : [jugarMatch(browser, b, ev, k)])),
    jugarSalidaRyder(browser, b, ev),
    ...[1, 2, 3, 4].map((s) => jugarSalida(browser, b, ev, s)),
  ])
  b.log(`juego: ${Math.round((Date.now() - t0) / 1000)} s`)
  hecho.v = true
  await espect
  await torre
  writeFileSync(join(evidenciaDir(), 'toques.json'), JSON.stringify(toques, null, 2))
}

/** Cierre: el organizador cierra los dos torneos y lee el compartir por WhatsApp. */
export async function cierre(p: Page, b: Bitacora, ev: Evento) {
  for (const [k, url] of [['ryder', ev.ryder], ['ph', ev.ph]] as const) {
    await p.goto(url)
    await irAPaso(p, 'Cierre')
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
    // Desde el share sheet (10-dic) el cierre comparte con la hoja del teléfono («Compartir resultado»), no un link fijo a WhatsApp.
    const compartir = await p.getByRole('button', { name: /Compartir resultado/ }).count()
    if (!href && !compartir) b.hallazgo({ sev: 'P2', rol: 'organizador', que: `${k}: tras cerrar no hay botón para compartir el resultado`, evidencia: `92-${k}-cerrado.png` })
  }
}

/** SIM_LB_LIMPIAR_AL_FINAL=1 borra lo creado al terminar (por defecto queda para revisar la evidencia en la base). */
export async function limpiarSiSePide(admin: SupabaseClient, b: Bitacora) {
  if (process.env.SIM_LB_LIMPIAR_AL_FINAL === '1') await limpiar(admin, (s) => b.log(s))
}
