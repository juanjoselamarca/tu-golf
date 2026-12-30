import type { Browser, BrowserContext, Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bitacora, evidenciaDir, foto, login, nuevoContexto, type Evento } from './base'
import { email } from './datos'
import { COPY_CLASIFICACION_BRUTA } from '@/lib/vista-publica-copy'
import { tocar, toques } from './comun'

/**
 * La ficha de la copa (`/torneo/[slug]`) se cuenta con la copa, nunca con una tabla individual por golpes (su
 * «Clasificación bruta» contradecía la tarjeta del match; `piezasDelCierre`). Antes de su fecha es la tarjeta del evento.
 */
async function fichaDeLaCopa(ctx: BrowserContext, b: Bitacora, ev: Evento, visor: 'con-sesion' | 'anonimo') {
  const p = await ctx.newPage()
  const falla = (que: string) => b.hallazgo({ sev: 'P1', rol: visor, que, evidencia: `72-ryder-ficha-${visor}.png` })
  try {
    await p.goto(`/torneo/${ev.slugRyder}`)
    await p.getByRole('heading', { level: 1 }).first().waitFor({ timeout: 15_000 })
    await p.waitForTimeout(1500)
    if (await p.getByText(COPY_CLASIFICACION_BRUTA, { exact: true }).count()) falla('La ficha de la copa muestra una tabla individual por golpes («' + COPY_CLASIFICACION_BRUTA + '»)')
    if (await p.getByText('Inicia sesión para ver el neto').count()) falla('La ficha de la copa promete el neto al iniciar sesión')
    await foto(p, `72-ryder-ficha-${visor}`)
  } catch (e) {
    await foto(p, `72-ryder-ficha-${visor}`).catch(() => {})
    falla(`No se pudo abrir la ficha de la copa: ${String(e).slice(0, 160)}`)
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
  // Portada v26: una tarjeta por competencia; iniciada (aunque la fecha sea mañana: `torneoEnVivo`) lleva al en vivo
  // (`portada-en-vivo`). La simulación juega el 10-dic hoy: el torneo iniciado ya se sigue en vivo.
  const ver = pv.getByTestId('portada-en-vivo').first()
  if (await ver.count()) { await tocar(ver, cont); await pv.waitForLoadState('domcontentloaded'); await foto(pv, '70-espectador-ver-en-vivo') }
  else b.hallazgo({ sev: 'P1', rol: 'espectador anónimo', que: 'La portada del evento no ofrece la tarjeta de cada competencia para llegar al marcador', evidencia: '70-espectador-portada.png' })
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
        // Decisión de Juanjo (28-dic): el espectador sin cuenta ve todo; nunca se le pide sesión para el neto.
        if (v.rol.startsWith('anon') && /Inicia sesión para ver el neto/i.test(txt)) b.hallazgo({ sev: 'P1', rol: v.rol, que: 'El espectador sin cuenta ve «Inicia sesión para ver el neto»', evidencia: `${String(vuelta).padStart(2, '0')}-${v.rol}.txt` })
        if (vuelta === 3 || ultima) await foto(v.p, `7${ultima ? 9 : 1}-espectador-${v.rol}`)
      } catch (e) { b.log(`espectador ${v.rol}: ${String(e).slice(0, 160)}`) }
    }
    for (const slug of [ev.slugRyder, ev.slugPh]) {
      const r = await anon.request.get(`/api/torneo/${slug}/live`).catch(() => null)
      if (r) writeFileSync(join(dir, `${String(vuelta).padStart(2, '0')}-api-${slug === ev.slugRyder ? 'ryder' : 'ph'}.json`), `${r.status()}\n${await r.text()}`)
    }
    if (!revisada && (vuelta >= 3 || ultima)) { revisada = true; await fichaDeLaCopa(jug, b, ev, 'con-sesion'); await fichaDeLaCopa(anon, b, ev, 'anonimo') }
    if (ultima) break
    vuelta++
    for (let s = 0; s < 8 && !hecho.v; s++) await new Promise((r) => setTimeout(r, 1000))
  }
  b.log(`espectadores: ${vuelta + 1} vueltas`)
  await anon.close(); await jug.close()
}
