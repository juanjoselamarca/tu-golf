import type { Browser, BrowserContext, Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, login, nuevoContexto, type Evento } from './base'
import { email } from './datos'
import { tocar, toques } from './comun'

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
    // Foto de lo que había en pantalla: sin ella el hallazgo no dice si faltó la tabla o solo tardó.
    await foto(p, `72-ryder-tabla-${visor}-falla`).catch(() => {})
    falla(`No se pudo revisar la tabla individual del Ryder: ${String(e).slice(0, 160)}`)
  }
  await p.close()
}

/** Espectadores refrescando mientras se juega: anónimo (portada y en vivo de cada torneo), un jugador que no anota y
 *  el organizador. Guarda el texto y la API de cada vuelta para ver que los números se mueven. */
export async function espectadores(browser: Browser, b: Bitacora, ev: Evento, org: Page, hecho: { v: boolean }) {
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
