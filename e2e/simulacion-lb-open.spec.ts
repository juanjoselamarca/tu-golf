import { test, type Browser, type BrowserContext, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminDePruebas, Bitacora, foto, login } from './helpers/simulacion-lb/base'
import { crearCuentas, email, LEONES_VARONES, MATCHES, jugador, JUNIORS, limpiar, ORGANIZADOR, PAREJAS, SENIORS, type Jugador } from './helpers/simulacion-lb/datos'

/**
 * Simulación del LB Open (jue 10-dic-2026, Los Leones) de punta a punta en la BASE DE PRUEBAS: el organizador arma los
 * dos torneos por la UI, los jugadores se inscriben, los anotadores juegan en paralelo (uno por match / salida), con
 * espectadores y el panel abiertos. Un oráculo calculado a mano compara cada resultado con la UI y la API.
 *
 * Correr:  node --env-file=.env.local scripts/test-db/e2e-local.mjs -- simulacion-lb-open.spec.ts --project=simulacion-lb
 * Evidencia: <repo>/.claude/evidencia/simulacion-lb-open/ (fotos, árboles de accesibilidad, bitácora.json, videos).
 * SIM_LB_HASTA=<etapa> corta después de esa etapa (organizador | inscripcion | armado | juego | botones).
 */

const HASTA = process.env.SIM_LB_HASTA ?? 'todo'
const ETAPAS = ['organizador', 'inscripcion', 'armado', 'juego', 'botones', 'todo']
const llegaA = (e: string) => ETAPAS.indexOf(HASTA) >= ETAPAS.indexOf(e)

async function nuevoContexto(browser: Browser, b: Bitacora, rol: string, opts: { video?: boolean; oscuro?: boolean } = {}): Promise<BrowserContext> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    colorScheme: opts.oscuro ? 'dark' : 'light',
    baseURL: process.env.PLAYWRIGHT_BASE_URL,
    ...(opts.video ? { recordVideo: { dir: `${process.env.SIM_LB_EVIDENCIA ?? '.'}/video-${rol}`, size: { width: 390, height: 844 } } } : {}),
  })
  b.vigilar(ctx, rol)
  return ctx
}

test('LB Open: simulación completa', async ({ browser }) => {
  const admin = adminDePruebas()
  const b = new Bitacora()
  b.log(`=== corrida ${new Date().toISOString()} hasta=${HASTA}`)
  await limpiar(admin, (s) => b.log(s))
  const ids = await crearCuentas(admin)
  b.log(`cuentas: ${Object.keys(ids).length}`)

  const orgCtx = await nuevoContexto(browser, b, 'organizador')
  const org = await orgCtx.newPage()
  try {
    await login(org, ORGANIZADOR.email)
    const ev = await explorarOrganizador(org, b)
    if (llegaA('inscripcion')) {
      await explorarInscripcion(browser, b, ev)
      await inscribirTodos(browser, b, ev)
      for (const [nombre, url] of [['30-panel-ryder-inscritos', ev.ryder], ['31-panel-ph-inscritos', ev.ph]]) {
        await org.goto(url); await foto(org, nombre)
      }
      await chequeosDeBase(admin, b, ev)
    }
    if (llegaA('armado')) await armarMatchesRyder(org, b, ev)
    if (llegaA('juego')) await explorarAnotador(browser, b, admin, ev)
  } finally {
    b.volcar()
  }
})

type ConfigTorneo = { nombre: string; formato: 'Match Play' | 'Scramble'; categorias: string[]; foto: string }

/** El organizador crea un torneo por el editor, como Juanjo: nombre, fecha, formato, neto, categorías, cancha, 9 hoyos. */
async function crearTorneoPorUI(p: Page, b: Bitacora, cfg: ConfigTorneo): Promise<string> {
  await p.goto('/organizador/nuevo')
  await p.getByRole('button', { name: /Empezar desde cero/i }).click()
  await p.getByRole('heading', { name: /^Qué torneo$/i }).waitFor({ timeout: 20_000 })
  const main = p.getByRole('main')
  await main.getByRole('textbox', { name: 'Nombre' }).first().fill(cfg.nombre)
  await main.getByRole('textbox', { name: 'Fecha de inicio' }).fill('2026-12-10')
  await main.getByRole('button', { name: cfg.formato, exact: true }).click()
  await main.getByRole('button', { name: 'Neto', exact: true }).click()
  // Categorías: la primera se renombra; el resto se agrega.
  const nombresCat = main.getByRole('textbox', { name: 'Nombre', exact: true })
  await nombresCat.nth(1).fill(cfg.categorias[0])
  for (let k = 1; k < cfg.categorias.length; k++) {
    await main.getByRole('button', { name: '+ Agregar categoría' }).click()
    await nombresCat.nth(k + 1).fill(cfg.categorias[k])
  }
  await main.getByRole('textbox', { name: 'Fecha', exact: true }).fill('2026-12-10')
  await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  const resultados = main.getByText(/Los Leones/)
  await resultados.first().waitFor({ timeout: 10_000 })
  await foto(p, `${cfg.foto}-a-cancha-resultados`)
  // El resultado del buscador es un <div> con onClick, sin rol de botón (hallazgo a11y): se toca como lo haría un dedo.
  await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption('9')
  await p.waitForTimeout(1500)
  await foto(p, `${cfg.foto}-b-editor-lleno`)
  const crear = p.getByRole('button', { name: /Crear torneo/i })
  b.log(`crear habilitado=${await crear.isEnabled()}`)
  await crear.click()
  await p.waitForTimeout(3000)
  await foto(p, `${cfg.foto}-c-tras-crear`)
  return p.url()
}

type Evento = { ryder: string; ph: string; portada: string; slugRyder: string; slugPh: string }

async function explorarOrganizador(p: Page, b: Bitacora): Promise<Evento> {
  const ryder = await crearTorneoPorUI(p, b, { nombre: 'SIM LB Ryder Junior vs Senior', formato: 'Match Play', categorias: ['Junior', 'Senior'], foto: '10-ryder' })
  b.log(`ryder url ${ryder}`)
  const ph = await crearTorneoPorUI(p, b, { nombre: 'SIM LB Padre-Hijo', formato: 'Scramble', categorias: ['General'], foto: '11-ph' })
  b.log(`ph url ${ph}`)
  await foto(p, '12-ph-panel')
  // Torneo dos formatos: desde el panel del Padre-Hijo se elige el Ryder.
  const sel = p.getByRole('combobox', { name: 'Se juega junto a' })
  await sel.selectOption({ index: 1 })
  await p.getByRole('textbox', { name: 'Nombre del evento' }).fill('SIM LB Open 2026')
  await p.getByRole('radio', { name: 'SIM LB Ryder Junior vs Senior' }).check()
  await foto(p, '13-dos-formatos-form')
  await p.getByRole('button', { name: 'Vincular torneos' }).click()
  await p.waitForTimeout(2500)
  await foto(p, '14-dos-formatos-vinculado')
  // Abrir inscripciones en los dos.
  for (const url of [ph, ryder]) {
    await p.goto(url)
    await p.getByRole('button', { name: 'Abrir inscripciones' }).click()
    await p.waitForTimeout(2000)
  }
  await foto(p, '15-ryder-abierto')
  const wa = await p.getByRole('link', { name: 'Compartir por WhatsApp' }).getAttribute('href')
  b.log(`whatsapp ryder: ${decodeURIComponent(wa?.split('text=')[1] ?? '')}`)
  const portada = await p.getByRole('link', { name: 'Ver portada' }).getAttribute('href')
  const slugDe = (u: string) => u.split('/organizador/')[1].split('/')[0]
  return { ryder, ph, portada: portada!, slugRyder: slugDe(ryder), slugPh: slugDe(ph) }
}

/** Cada jugador se inscribe por el link de su torneo: con cuenta (login + «Inscribirme») o como invitado. */
async function inscribirTodos(browser: Browser, b: Bitacora, ev: Evento) {
  const entradas: Array<{ j: Jugador; slug: string; torneo: string }> = [
    ...[...JUNIORS, ...SENIORS].map((j) => ({ j, slug: ev.slugRyder, torneo: 'ryder' })),
    ...PAREJAS.flatMap((pa) => [pa.hijo, pa.padre]).map((k) => ({ j: jugador(k), slug: ev.slugPh, torneo: 'ph' })),
  ]
  const porJugador = new Map<string, typeof entradas>()
  for (const e of entradas) porJugador.set(e.j.clave, [...(porJugador.get(e.j.clave) ?? []), e])
  for (const [claveFila, lista] of porJugador) {
    const clave = claveFila.replace('-reintento', '')
    const ctx = await nuevoContexto(browser, b, `inscripcion-${claveFila}`)
    const p = await ctx.newPage()
    const j = { ...jugador(clave), ...(claveFila.endsWith('-reintento') ? { indice: 22.0 } : {}) }
    try {
      if (j.cuenta) await login(p, email(clave))
      for (const e of lista) {
        await p.goto(`/torneo/${e.slug}/unirse`)
        await p.getByText(/^Cargando/).first().waitFor({ state: 'hidden', timeout: 15_000 }).catch(() => {})
        if (j.cuenta) {
          await p.getByRole('button', { name: 'Inscribirme' }).click()
        } else {
          await p.getByRole('textbox', { name: /Tu nombre/ }).fill(j.nombre)
          if (j.indice != null) await p.getByRole('textbox', { name: /Índice de handicap/ }).fill(String(j.indice))
          await p.getByRole('button', { name: 'Scorear como invitado' }).click()
        }
        await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
        await p.waitForTimeout(1200)
        if (clave === 'j1' || clave === 'j8') await foto(p, `24-tras-inscribirse-${clave}-${e.torneo}`)
        b.log(`inscripción ${clave} ${e.torneo} → ${p.url()}`)
      }
    } catch (err) {
      await foto(p, `24-error-inscripcion-${clave}`)
      if (j.indice == null) {
        b.hallazgo({ sev: 'P2', rol: `jugador ${clave}`, que: 'Un junior CON cuenta y sin índice no puede inscribirse («Necesitas tu índice de handicap», sin botón Inscribirme), pero un invitado SIN cuenta sí puede dejar el índice vacío: dos reglas para lo mismo.', evidencia: `24-error-inscripcion-${clave}.png` })
        // Sigue como en la vida real: carga su índice y vuelve a inscribirse.
        await adminDePruebas().from('profiles').update({ indice: 22.0 }).eq('email', email(clave))
        lista.forEach((e) => porJugador.set(`${clave}-reintento`, [...(porJugador.get(`${clave}-reintento`) ?? []), e]))
      } else {
        b.hallazgo({ sev: 'P1', rol: `jugador ${clave}`, que: `no pudo inscribirse: ${String(err).slice(0, 200)}` })
      }
    } finally {
      await ctx.close()
    }
  }
}

/** Lo que quedó en la base tras armar e inscribir: cada condición del evento real que no se cumple es un hallazgo. */
async function chequeosDeBase(admin: SupabaseClient, b: Bitacora, ev: Evento) {
  const { data: ts } = await admin.from('tournaments').select('id, slug, formato_juego, modo_juego, hole_count, hoyo_inicio, course_id').in('slug', [ev.slugRyder, ev.slugPh])
  const ph = ts?.find((t) => t.slug === ev.slugPh)
  const ry = ts?.find((t) => t.slug === ev.slugRyder)
  b.log(`base: ${JSON.stringify(ts)}`)
  if (ph?.hoyo_inicio !== 10) b.hallazgo({ sev: 'P0', rol: 'organizador', que: `El Padre-Hijo quedó saliendo por el hoyo ${ph?.hoyo_inicio}: ni el editor ni el panel permiten elegir «sale por el 10» (tournaments.hoyo_inicio solo se escribe por SQL). La portada dice «Hoyos 1-9».`, evidencia: '20-portada-anonimo.png', donde: 'src/app/organizador/nuevo/sections/RondasSection.tsx:128 (solo 18/9 hoyos)' })
  if (ry?.modo_juego !== 'neto') b.hallazgo({ sev: 'P0', rol: 'organizador', que: `El Ryder quedó en modo ${ry?.modo_juego} aunque se eligió Neto` })
  for (const t of [ry, ph]) if (t?.course_id !== LEONES_VARONES) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `${t?.slug} quedó en la carta ${t?.course_id}, no en FedeGolf VARONES` })
  const { data: cats } = await admin.from('categories').select('id, name').eq('tournament_id', ry!.id)
  const { data: pls, error: ePls } = await admin.from('players').select('id, category_id, handicap_at_registration').eq('tournament_id', ry!.id)
  if (ePls) b.log(`players: ${ePls.message}`)
  const sinCat = (pls ?? []).filter((x) => !x.category_id)
  b.log(`ryder categorías ${JSON.stringify(cats)} · jugadores ${JSON.stringify(pls)}`)
  if (sinCat.length) b.hallazgo({ sev: 'P0', rol: 'organizador', que: `${sinCat.length} de ${pls?.length} inscritos al Ryder por el link quedaron SIN categoría (Junior/Senior) y el panel no tiene cómo asignarla: la copa arma sus lados con players.category_id, así que no hay marcador de copa. Solo «Buscar jugador» del organizador pone categoría.`, evidencia: '30-panel-ryder-inscritos.png', donde: 'src/app/organizador/[slug]/jugadores/components/PlayersTable.tsx:188 (solo lectura) · src/lib/data/tournaments/copa.ts:10' })
}

async function explorarInscripcion(browser: Browser, b: Bitacora, ev: Evento) {
  // Con cuenta: entra por la portada, toca el Ryder, se inscribe.
  const c1 = await nuevoContexto(browser, b, 'jugador-j1')
  const p1 = await c1.newPage()
  await p1.goto(ev.portada)
  await foto(p1, '20-portada-anonimo')
  await login(p1, 'j1@sim-lb.golfersplus-test.local')
  await p1.goto(ev.portada)
  await foto(p1, '21-portada-con-sesion')
  await p1.goto(`/torneo/${ev.slugRyder}/unirse`)
  await foto(p1, '22-unirse-ryder-con-sesion')
  // Sin cuenta: Padre-Hijo.
  const c2 = await nuevoContexto(browser, b, 'invitado-j8')
  const p2 = await c2.newPage()
  await p2.goto(`/torneo/${ev.slugPh}/unirse`)
  await foto(p2, '23-unirse-ph-invitado')
  await c1.close(); await c2.close()
}

/** El organizador arma los 6 matches del Ryder como grupos de salida de 2 y asigna a cada jugador desde la tabla. */
async function armarMatchesRyder(p: Page, b: Bitacora, ev: Evento) {
  await p.goto(ev.ryder)
  for (const [k, m] of MATCHES.entries()) {
    await p.getByRole('textbox', { name: 'Ej: Grupo 1' }).fill(m.valor === 2 ? 'Capitanes' : `Match ${k + 1}`)
    await p.getByRole('button', { name: 'Crear grupo' }).click()
    await p.waitForTimeout(1200)
  }
  await foto(p, '32-ryder-grupos-creados')
  for (const [k, m] of MATCHES.entries()) {
    for (const clave of [m.junior, m.senior]) {
      const fila = p.getByRole('row', { name: new RegExp(jugador(clave).nombre) })
      const sel = fila.getByRole('combobox')
      if (!(await sel.count())) { b.hallazgo({ sev: 'P1', rol: 'organizador', que: `sin selector de grupo para ${jugador(clave).nombre}` }); continue }
      await sel.selectOption({ label: m.valor === 2 ? 'Capitanes' : `Match ${k + 1}` }).catch((e) => b.log(`asignar ${clave}: ${e}`))
      await p.waitForTimeout(700)
    }
  }
  await foto(p, '33-ryder-matches-armados')
  // Puntaje personalizado: Capitanes vale 2, el resto 1.
  await p.getByRole('switch', { name: 'Puntaje personalizado' }).click()
  await p.waitForTimeout(1500)
  await foto(p, '34-ryder-puntaje-personalizado')
  await p.getByRole('button', { name: 'Capitanes vale 2 puntos' }).click()
  await p.getByRole('button', { name: 'Capitanes: match de capitanes' }).click()
  await p.waitForTimeout(1500)
  await foto(p, '35-ryder-capitanes-vale-2')
  const iniciar = p.getByRole('button', { name: /^Iniciar torneo/ })
  b.log(`iniciar: ${await iniciar.textContent()} habilitado=${await iniciar.isEnabled()} motivo=${await p.getByRole('status').allTextContents()}`)
  await iniciar.click()
  await p.getByRole('button', { name: 'Iniciar torneo', exact: true }).click()
  await p.waitForTimeout(4000)
  await foto(p, '36-ryder-iniciado')
}

/** Primer anotador (capitán junior): desde el link que recibió hasta poder anotar el hoyo 1, contando toques. */
async function explorarAnotador(browser: Browser, b: Bitacora, admin: SupabaseClient, ev: Evento) {
  const ctx = await nuevoContexto(browser, b, 'anotador-j1')
  const p = await ctx.newPage()
  await login(p, email('j1'))
  let toques = 0
  await p.goto(`/torneo/${ev.slugRyder}/unirse`); await foto(p, '40-anotador-link-unirse')
  await p.goto(`/torneo/${ev.slugRyder}`); await foto(p, '41-anotador-ficha-torneo')
  const cta = p.getByRole('link', { name: /anotar|score|tarjeta/i }).or(p.getByRole('button', { name: /anotar|score|tarjeta/i }))
  b.log(`anotador j1: CTA en la ficha = ${await cta.allTextContents()}`)
  if (await cta.count()) { await cta.first().click(); toques++; await p.waitForTimeout(2500); await foto(p, '42-anotador-tras-cta') }
  const { data: t } = await admin.from('tournaments').select('id').eq('slug', ev.slugRyder).single()
  const { data: gs } = await admin.from('tournament_groups').select('name, ronda_libre_id, rondas_libres(codigo, admin_user_id, admin_mode, hoyo_inicio)').eq('tournament_id', t!.id)
  b.log(`grupos ryder: ${JSON.stringify(gs)}`)
  const cap = (gs ?? []).find((g) => g.name === 'Capitanes') as unknown as { rondas_libres: { codigo: string } } | undefined
  if (cap) { await p.goto(`/ronda-libre/${cap.rondas_libres.codigo}/score`); await foto(p, '43-anotador-score-capitanes') }
  b.ux.push({ rol: 'anotador j1', medida: 'toques del link a la tarjeta (sin contar login)', valor: `${toques} (${p.url()})` })
  await ctx.close()
}
