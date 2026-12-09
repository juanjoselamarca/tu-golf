import { test, type BrowserContext, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminDePruebas, simulacionHabilitada, Bitacora, foto, login, nuevoContexto, type Evento } from './helpers/simulacion-lb/base'
import { email, jugador, MATCHES, ORGANIZADOR } from './helpers/simulacion-lb/datos'
import { anotarGolpes, entrarATarjeta, nombreMatch, siguiente, tarjetaDe, primerNombre } from './helpers/simulacion-lb/comun'
import { asignarAnotadores } from './helpers/simulacion-lb/juego'
import { jugarMatch } from './helpers/simulacion-lb/juego-ryder'
import { jugarSalida } from './helpers/simulacion-lb/juego-ph'

/**
 * Simulación por PERFIL del LB Open (encargo de Juanjo, 9-dic): complementa `simulacion-lb-open.spec.ts`.
 *
 * 1. «creación oficial»: el organizador no experto crea el evento por el camino de la guía de mesa (Nuevo torneo →
 *    «Evento de dos formatos»), sin atajos ni el modo de tee «Manual» que la guía no menciona, y agrega dos jugadores
 *    desde el panel. Foto de cada paso.
 * 2. «perfiles»: con el evento armado e iniciado (correr antes la simulación completa con SIM_LB_HASTA=armado), se
 *    juega el M1 entero y 3 hoyos del M2, y se recorre la app como (a) jugador que solo mira (Benja: ni anota el M2 ni
 *    su salida del Padre-Hijo), (b) jugador anotador (Pedro anota el M2; Cata anota M3+M4 y una salida del PH) y
 *    (c) espectador sin cuenta con el link del evento y con el link suelto de un torneo. Cómo entra, qué ve y cómo sale.
 *
 * Correr:  SIM_LB_EVIDENCIA=<dir> node --env-file=.env.local scripts/test-db/e2e-local.mjs --sin-build -- \
 *          simulacion-lb-perfiles.spec.ts --project=simulacion-lb [--grep "creación|perfiles"]
 */

const EV_PRUEBA = 'SIM LB PRUEBA Open'

async function paso(b: Bitacora, p: Page, rol: string, nombre: string, fn: () => Promise<void>, sev: 'P0' | 'P1' | 'P2' = 'P1'): Promise<boolean> {
  try { await fn(); return true } catch (e) {
    b.hallazgo({ sev, rol, que: `${nombre}: ${String(e).split('\n')[0].slice(0, 220)}`, evidencia: `${nombre}-error.png` })
    await foto(p, `${nombre}-error`).catch(() => {})
    return false
  }
}

const textoDe = async (p: Page) => (await p.locator('body').innerText().catch(() => '')).replace(/\s+/g, ' ')

test('LB Open: creación oficial (Evento de dos formatos) como no experto', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo corre local contra la base de pruebas (e2e-local.mjs)')
  const b = new Bitacora()
  b.log(`=== perfiles/creación ${new Date().toISOString()}`)
  const ctx = await nuevoContexto(browser, b, 'org-novato')
  const p = await ctx.newPage()
  const rol = 'organizador no experto'
  try {
    await login(p, ORGANIZADOR.email)
    await foto(p, 'c00-tras-login')
    await p.goto('/organizador/nuevo')
    await foto(p, 'c01-nuevo-torneo')
    const ok1 = await paso(b, p, rol, 'c02-evento-dos-formatos', async () => {
      await p.getByTestId('nuevo-evento-dos-formatos').click()
      await p.getByTestId('nuevo-evento-nombre').fill(EV_PRUEBA)
      await foto(p, 'c02-evento-nombre')
      await p.getByTestId('nuevo-evento-empezar').click()
      await p.waitForTimeout(2500)
      await foto(p, 'c03-tras-empezar-evento')
    }, 'P0')
    if (!ok1) return
    for (const t of [
      { nombre: 'SIM LB PRUEBA Ryder', formato: 'Match Play', copa: true, hoyos: 'Hoyos 1-9', f: 'c1' },
      { nombre: 'SIM LB PRUEBA Padre-Hijo', formato: 'Scramble', copa: false, hoyos: 'Hoyos 10-18', f: 'c2' },
    ] as const) {
      const ok = await paso(b, p, rol, `${t.f}-crear-${t.formato}`, async () => {
        // El segundo arranca con «Misma cancha y fecha que el primero» (lo primero que ve un novato); el primero, desde cero.
        const junto = p.getByTestId('nuevo-evento-copiar-primero')
        const desdeCero = p.getByRole('button', { name: /Empezar desde cero/i })
        if (await junto.isVisible().catch(() => false)) { await foto(p, `${t.f}0-arranque`); await junto.click() }
        else if (await desdeCero.isVisible().catch(() => false)) { await foto(p, `${t.f}0-arranque`); await desdeCero.click() }
        await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 20_000 })
        await foto(p, `${t.f}1-editor-recien-abierto`)
        const main = p.getByRole('main')
        const pre = await textoDe(p)
        b.log(`${t.f}: editor abierto; ¿trae Los Leones? ${/Los Leones/.test(pre)} · ¿aviso de paso? ${(pre.match(/Torneo \d de 2[^.]*/) ?? ['no'])[0]}`)
        await main.getByRole('textbox', { name: 'Nombre' }).first().fill(t.nombre)
        const fi = main.getByRole('textbox', { name: 'Fecha de inicio' })
        if (!(await fi.inputValue().catch(() => ''))) await fi.fill('2026-12-10')
        await main.getByRole('button', { name: t.formato, exact: true }).click()
        await main.getByRole('button', { name: 'Neto', exact: true }).click()
        if (t.copa) {
          await main.getByRole('combobox', { name: '¿Cómo se juega?' }).selectOption({ label: 'Por equipos (copa)' })
          await main.getByRole('textbox', { name: 'Equipo 1', exact: true }).fill('Junior')
          await main.getByRole('textbox', { name: 'Equipo 2', exact: true }).fill('Senior')
        }
        const fr = main.getByRole('textbox', { name: 'Fecha', exact: true })
        if (await fr.count() && !(await fr.inputValue().catch(() => ''))) await fr.fill('2026-12-10')
        // «Los Leones» aparece también en «Canchas populares»: la cancha está puesta solo si ya no se ofrece el buscador.
        const yaCancha = !(await main.getByRole('textbox', { name: 'Buscar cancha' }).isVisible().catch(() => false))
        if (!yaCancha || !(await main.getByRole('combobox', { name: 'Hoyos' }).count())) {
          await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
          await main.getByText(/Los Leones/).first().waitFor({ timeout: 10_000 })
          await foto(p, `${t.f}2-buscar-cancha`)
          await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
        } else b.log(`${t.f}: la cancha venía puesta del primer torneo`)
        await main.getByRole('combobox', { name: 'Hoyos' }).selectOption({ label: t.hoyos })
        await p.waitForTimeout(1500)
        // El novato NO toca el modo de tee (la guía no lo pide): se registra cuál quedó.
        const teeModo = await main.locator('input[name="tee-mode"]:checked').getAttribute('value').catch(() => null)
        b.log(`${t.f}: modo de tee por defecto = ${teeModo}`)
        await foto(p, `${t.f}3-editor-lleno`)
        const admins = p.getByRole('heading', { name: 'Admins' })
        if (await admins.count()) { await admins.scrollIntoViewIfNeeded(); await foto(p, `${t.f}4-admins`) }
        else b.hallazgo({ sev: 'P2', rol, que: `${t.nombre}: el borrador no muestra la sección «Admins» que pide la guía de mesa` })
        const crear = p.getByRole('button', { name: /Crear torneo/i })
        b.log(`${t.f}: «Crear torneo» habilitado=${await crear.isEnabled()}`)
        await crear.click()
        await p.waitForTimeout(4000)
        await foto(p, `${t.f}5-tras-crear`)
        b.log(`${t.f}: tras crear quedó en ${new URL(p.url()).pathname}${new URL(p.url()).search}`)
      }, 'P0')
      if (!ok) return
    }
    const panelPh = p.url()
    await p.goto('/organizador')
    await foto(p, 'c30-mis-torneos')
    const tarjetas = await p.getByText(/SIM LB PRUEBA/).count()
    b.log(`Mis torneos: ${tarjetas} textos «SIM LB PRUEBA» visibles`)
    // Abrir inscripciones en los dos y mirar el link que se comparte.
    const { data: ts } = await adminDePruebas().from('tournaments').select('slug, name').like('name', 'SIM LB PRUEBA%').order('created_at', { ascending: false }).limit(2)
    for (const t of ts ?? []) {
      await paso(b, p, rol, `c31-abrir-${t.slug.slice(0, 20)}`, async () => {
        await p.goto(`/organizador/${t.slug}/jugadores`)
        await foto(p, `c31-panel-${t.name.includes('Ryder') ? 'ryder' : 'ph'}`)
        const abrir = p.getByRole('button', { name: 'Abrir inscripciones' })
        if (await abrir.count()) { await abrir.click(); await p.waitForTimeout(2000) }
        await foto(p, `c32-abierto-${t.name.includes('Ryder') ? 'ryder' : 'ph'}`)
        const wa = await p.getByRole('link', { name: /WhatsApp/ }).first().getAttribute('href').catch(() => null)
        b.log(`link de WhatsApp en el panel de ${t.name}: ${decodeURIComponent(wa?.split('text=')[1] ?? '(no hay)')}`)
      })
    }
    // Etapa 1 de la guía: el organizador agrega jugadores desde el panel (uno con cuenta, uno a mano).
    const ryder = (ts ?? []).find((t) => t.name.includes('Ryder'))
    if (ryder) {
      await p.goto(`/organizador/${ryder.slug}/jugadores`)
      await paso(b, p, rol, 'c40-agregar-con-cuenta', async () => {
        await p.getByRole('button', { name: 'Agregar jugador' }).first().click()
        await p.waitForTimeout(800)
        await foto(p, 'c40-agregar-jugador-hoja')
        await p.getByRole('button', { name: 'Buscar', exact: true }).click()
        await p.getByPlaceholder('Buscar por nombre o email...').fill('Benja Sim')
        await p.waitForTimeout(2000)
        await foto(p, 'c41-buscar-resultados')
        await p.getByRole('button', { name: /Benja Sim Ross/ }).first().click()
        await p.waitForTimeout(800)
        await foto(p, 'c42-con-cuenta-elegido')
        b.log(`alta con cuenta: ¿pide tee? ${await p.getByRole('radiogroup', { name: 'Tee de salida' }).count() > 0} · ¿pide lado? ${/Junior|Senior/.test(await textoDe(p))}`)
      })
      await p.goto(`/organizador/${ryder.slug}/jugadores`)
      await paso(b, p, rol, 'c45-agregar-a-mano', async () => {
        await p.getByRole('button', { name: 'Agregar jugador' }).first().click()
        await p.getByRole('button', { name: 'A mano', exact: true }).click()
        await p.waitForTimeout(800)
        await foto(p, 'c45-a-mano-vacio')
        await p.locator('#guest-name').fill('Invitado Prueba Sim')
        await foto(p, 'c46-a-mano-con-nombre')
      })
    }
    await p.goto(panelPh)
    await foto(p, 'c50-ultimo-panel')
  } finally {
    b.volcar()
    await ctx.close()
  }
})

/** El evento armado por la simulación completa (SIM_LB_HASTA=armado): torneos, portada y paneles. */
async function eventoArmado(admin: SupabaseClient): Promise<Evento> {
  const uno = async (name: string) => {
    const { data, error } = await admin.from('tournaments').select('id, slug').eq('name', name).order('created_at', { ascending: false }).limit(1).single()
    if (error || !data) throw new Error(`no está «${name}»: corre antes la simulación completa con SIM_LB_HASTA=armado`)
    return data
  }
  const ry = await uno('SIM LB Ryder Junior vs Senior')
  const ph = await uno('SIM LB Padre-Hijo')
  const { data: evt } = await admin.from('torneos_dos_formatos').select('slug').or(`torneo_primero.eq.${ry.id},torneo_segundo.eq.${ry.id}`).single()
  const base = process.env.PLAYWRIGHT_BASE_URL
  return { ryder: `${base}/organizador/${ry.slug}/jugadores`, ph: `${base}/organizador/${ph.slug}/jugadores`, portada: `${base}/evento/${evt!.slug}`, slugRyder: ry.slug, slugPh: ph.slug }
}

async function recorrer(p: Page, b: Bitacora, rol: string, pref: string, pasos: Array<[string, () => Promise<unknown>]>) {
  for (const [nombre, fn] of pasos) {
    const ok = await paso(b, p, rol, `${pref}-${nombre}`, async () => { await fn(); await p.waitForTimeout(1200); await foto(p, `${pref}-${nombre}`) }, 'P2')
    b.log(`${rol} · ${nombre} → ${ok ? new URL(p.url()).pathname + new URL(p.url()).search : 'FALLÓ'}`)
  }
}

/** Lo que una pantalla le ofrece a un rol: links y botones visibles (para leer qué puede tocar sin abrir la foto). */
async function ofrece(p: Page, b: Bitacora, rol: string, donde: string) {
  const items = await p.locator('a:visible, button:visible').evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') || (e as HTMLElement).innerText || '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 40))
  b.log(`${rol} · ${donde} · ofrece: ${items.join(' | ')}`)
  const anotar = items.filter((t) => /^Anotar |Panel/.test(t))
  return anotar
}

test('LB Open: perfiles a mitad del evento', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo corre local contra la base de pruebas (e2e-local.mjs)')
  test.setTimeout(50 * 60_000)
  const admin = adminDePruebas()
  const b = new Bitacora()
  b.log(`=== perfiles ${new Date().toISOString()}`)
  const ev = await eventoArmado(admin)
  b.log(`evento: ${JSON.stringify(ev)}`)
  const orgCtx = await nuevoContexto(browser, b, 'organizador')
  const org = await orgCtx.newPage()
  const ctxs: BrowserContext[] = [orgCtx]
  try {
    await login(org, ORGANIZADOR.email)
    await asignarAnotadores(org, b, ev)
    await jugarMatch(browser, b, ev, 0) // M1 Capitanes completo (Tomás anota, llega sin sesión)
    await jugarSalida(browser, b, ev, 1).catch((e) => b.log(`salida 1 PH: ${e}`)) // P1+P2 completas en el PH

    // (b) Jugador ANOTADOR: Pedro (s2) anota el M2. Entra con sesión por el link del evento, anota 3 hoyos, sale y vuelve.
    const k2 = 1, m2 = MATCHES[k2]
    const aCtx = await nuevoContexto(browser, b, 'perfil-anotador-pedro'); ctxs.push(aCtx)
    const a0 = await aCtx.newPage()
    await login(a0, email(m2.anotador))
    await foto(a0, 'pa-01-tras-login')
    await ofrece(a0, b, 'anotador Pedro', 'tras login')
    await a0.goto('/')
    await foto(a0, 'pa-02-inicio')
    await ofrece(a0, b, 'anotador Pedro', 'inicio')
    await a0.close()
    const { p: ap } = await entrarATarjeta(aCtx, b, ev, 'anotador Pedro', nombreMatch(k2), 'pa-03')
    const nJ = primerNombre(m2.junior), nS = primerNombre(m2.senior)
    for (const [h, par] of [[0, 4], [1, 4], [2, 3]] as const) {
      const cont = { n: 0 }
      await paso(b, ap, 'anotador Pedro', `pa-hoyo-${h + 1}`, async () => {
        await anotarGolpes(tarjetaDe(ap, nJ), par + 1, par, cont)
        await anotarGolpes(tarjetaDe(ap, nS), par, par, cont)
        if (h === 0) await foto(ap, 'pa-04-hoyo1-anotado')
        if (h < 2) await siguiente(ap, cont)
      })
    }
    await foto(ap, 'pa-05-hoyo3')
    await ofrece(ap, b, 'anotador Pedro', 'tarjeta en el hoyo 3')
    await recorrer(ap, b, 'anotador Pedro', 'pa-06', [
      ['volver-atras', () => ap.goBack()],
      ['portada-del-evento', () => ap.goto(ev.portada + '?portada=1')],
      ['inicio-de-nuevo', () => ap.goto('/')],
      ['link-otra-vez', () => ap.goto(ev.portada)],
    ])
    await ofrece(ap, b, 'anotador Pedro', 'al reabrir el link')

    // Cata (j3) anota M3+M4 (una pantalla) y la salida 2 del PH: dos tarjetas en dos torneos.
    const cCtx = await nuevoContexto(browser, b, 'perfil-anotador-cata'); ctxs.push(cCtx)
    const cp = await cCtx.newPage()
    await login(cp, email('j3'))
    await recorrer(cp, b, 'anotadora Cata', 'pc', [
      ['01-inicio', () => cp.goto('/')],
      ['02-link-del-evento', () => cp.goto(ev.portada)],
    ])
    b.log(`anotadora Cata · botones de anotar en la portada: ${(await ofrece(cp, b, 'anotadora Cata', 'portada')).join(' | ')}`)

    // (a) Jugador que SOLO MIRA: Benja (j2) juega el M2 (lo anota Pedro) y la P2 (la anota Juan).
    const vCtx = await nuevoContexto(browser, b, 'perfil-jugador-benja'); ctxs.push(vCtx)
    const vp = await vCtx.newPage()
    await login(vp, email('j2'))
    await foto(vp, 'pj-00-tras-login')
    await recorrer(vp, b, 'jugador Benja (solo mira)', 'pj', [
      ['01-inicio', () => vp.goto('/')],
      ['02-link-del-evento', () => vp.goto(ev.portada)],
    ])
    const anotarBenja = await ofrece(vp, b, 'jugador Benja', 'portada')
    if (anotarBenja.length) b.hallazgo({ sev: 'P1', rol: 'jugador que solo mira', que: `La portada le ofrece a un jugador que no anota: ${anotarBenja.join(', ')}`, evidencia: 'pj-02-link-del-evento.png' })
    for (const [nombre, re] of [['03-en-vivo-ryder', /ver en vivo/i], ['05-en-vivo-ph', /ver en vivo/i]] as const) {
      await paso(b, vp, 'jugador Benja', `pj-${nombre}`, async () => {
        await vp.goto(ev.portada + '?portada=1')
        const links = vp.getByRole('main').getByRole('link', { name: re })
        const n = await links.count()
        await links.nth(nombre.includes('ph') && n > 1 ? 1 : 0).click()
        await vp.waitForLoadState('domcontentloaded'); await vp.waitForTimeout(2500)
        await foto(vp, `pj-${nombre}`)
        await ofrece(vp, b, 'jugador Benja', nombre)
        if (nombre.includes('ryder')) {
          const suMatch = vp.getByText(new RegExp(`${primerNombre('j2')}`)).first()
          if (await suMatch.count()) { await suMatch.click().catch(() => {}); await vp.waitForTimeout(2000); await foto(vp, 'pj-04-su-match') }
          else b.hallazgo({ sev: 'P2', rol: 'jugador que solo mira', que: 'En el en vivo de la copa no aparece su nombre (Benja) para ubicar su match', evidencia: `pj-${nombre}.png` })
        }
      })
    }
    await recorrer(vp, b, 'jugador Benja', 'pj', [
      ['06-atras', () => vp.goBack()],
      ['07-inicio-al-final', () => vp.goto('/')],
      ['08-mis-torneos', () => vp.goto('/torneos')],
    ])

    // (c) ESPECTADOR sin cuenta: con el link del evento (el bueno) y con el link suelto del torneo (el del panel).
    for (const oscuro of [false, true]) {
      const eCtx = await nuevoContexto(browser, b, `perfil-espectador${oscuro ? '-oscuro' : ''}`, { oscuro }); ctxs.push(eCtx)
      const ep = await eCtx.newPage()
      const f = oscuro ? 'pe-osc' : 'pe'
      await recorrer(ep, b, 'espectador', f, [['01-link-del-evento', () => ep.goto(ev.portada)]])
      const anotarAnon = await ofrece(ep, b, 'espectador', 'portada')
      if (anotarAnon.length) b.hallazgo({ sev: 'P1', rol: 'espectador', que: `La portada le ofrece a un espectador sin cuenta: ${anotarAnon.join(', ')}` })
      if (oscuro) continue
      for (const [nombre, idx] of [['02-en-vivo-ryder', 0], ['04-en-vivo-ph', 1]] as const) {
        await paso(b, ep, 'espectador', `${f}-${nombre}`, async () => {
          await ep.goto(ev.portada)
          const links = ep.getByRole('main').getByRole('link', { name: /ver en vivo/i })
          await links.nth(Math.min(idx, (await links.count()) - 1)).click()
          await ep.waitForLoadState('domcontentloaded'); await ep.waitForTimeout(2500)
          await foto(ep, `${f}-${nombre}`)
          await ofrece(ep, b, 'espectador', nombre)
          if (idx === 0) {
            const m = ep.getByText(/Capitanes/).first()
            if (await m.count()) { await m.click().catch(() => {}); await ep.waitForTimeout(2000); await foto(ep, `${f}-03-match-capitanes`) }
          }
        })
      }
      await recorrer(ep, b, 'espectador', f, [
        ['05-atras', () => ep.goBack()],
        ['06-link-suelto-ryder', () => ep.goto(`/torneo/${ev.slugRyder}`)],
        ['07-link-suelto-ph', () => ep.goto(`/torneo/${ev.slugPh}`)],
        ['08-inicio-sin-cuenta', () => ep.goto('/')],
      ])
    }
    // El organizador mira cómo va todo a mitad del evento.
    await recorrer(org, b, 'organizador', 'po', [
      ['01-panel-ryder-en-juego', () => org.goto(ev.ryder)],
      ['02-panel-ph-en-juego', () => org.goto(ev.ph)],
      ['03-portada-org', () => org.goto(ev.portada + '?portada=1')],
    ])
    b.log(`jugadores: anotador ${jugador(m2.anotador).nombre}, mira ${jugador('j2').nombre}`)
  } finally {
    b.volcar()
    for (const c of ctxs) await c.close().catch(() => {})
  }
})

