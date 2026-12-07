import { expect, test, type Browser, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { adminDePruebas, simulacionHabilitada, Bitacora, foto, login, nuevoContexto, type Evento } from './helpers/simulacion-lb/base'
import { crearCuentas, email, LEONES_VARONES, jugador, JUNIORS, limpiar, ORGANIZADOR, PAREJAS, SENIORS, type Jugador } from './helpers/simulacion-lb/datos'
import { armarRyder, armarPadreHijo, asignarAnotadores, jugarTodo, compararConOraculo, cierre, limpiarSiSePide } from './helpers/simulacion-lb/juego'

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

test('LB Open: simulación completa', async ({ browser }) => {
  test.skip(!simulacionHabilitada(), 'solo corre local contra la base de pruebas (e2e-local.mjs)')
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
      await org.goto(ev.ryder)
      await org.getByRole('button', { name: 'Agregar jugador' }).click()
      await org.getByRole('button', { name: 'Sin cuenta' }).click()
      const pideTee = await org.getByRole('radiogroup', { name: 'Tee de salida' }).waitFor({ timeout: 15_000 }).then(() => true, () => false)
      if (!pideTee) b.hallazgo({ sev: 'P1', rol: 'organizador', que: '«Agregar jugador» sin cuenta no pide el tee de salida' })
      await foto(org, '29-panel-agregar-invitado')
      for (const [nombre, url] of [['30-panel-ryder-inscritos', ev.ryder], ['31-panel-ph-inscritos', ev.ph]]) {
        await org.goto(url); await foto(org, nombre)
      }
    }
    let comites: Record<string, number | null> = {}
    if (llegaA('armado')) {
      await armarRyder(org, b, ev)
      comites = await armarPadreHijo(org, b, admin, ev)
      await chequeosDeBase(admin, b, ev)
    }
    if (llegaA('juego')) {
      await asignarAnotadores(org, b, ev)
      await jugarTodo(browser, b, ev, org)
      await compararConOraculo(browser, b, admin, ev, comites)
    }
    if (llegaA('botones')) await cierre(org, b, ev)
  } finally {
    b.volcar()
    await limpiarSiSePide(admin, b)
  }
})

type ConfigTorneo = { nombre: string; formato: 'Match Play' | 'Scramble'; categorias: string[]; foto: string; hoyos: 'Hoyos 1-9' | 'Hoyos 10-18' }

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
  if (cfg.formato === 'Match Play' && cfg.categorias.length === 2) {
    // La copa: «¿Cómo se juega?» → «Por equipos (copa)» y los dos equipos por su nombre (sin sección Categorías).
    await main.getByRole('combobox', { name: '¿Cómo se juega?' }).selectOption({ label: 'Por equipos (copa)' })
    for (const [k, nombre] of cfg.categorias.entries()) await main.getByRole('textbox', { name: `Equipo ${k + 1}`, exact: true }).fill(nombre)
    if (await main.getByRole('button', { name: '+ Agregar categoría' }).count()) b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'Con «Por equipos (copa)» elegido el editor sigue mostrando la sección Categorías', evidencia: `${cfg.foto}-b-editor-lleno.png` })
  } else {
    // Categorías: la primera se renombra; el resto se agrega.
    const nombresCat = main.getByRole('textbox', { name: 'Nombre', exact: true })
    await nombresCat.nth(1).fill(cfg.categorias[0])
    for (let k = 1; k < cfg.categorias.length; k++) {
      await main.getByRole('button', { name: '+ Agregar categoría' }).click()
      await nombresCat.nth(k + 1).fill(cfg.categorias[k])
    }
  }
  await main.getByRole('textbox', { name: 'Fecha', exact: true }).fill('2026-12-10')
  await main.getByRole('textbox', { name: 'Buscar cancha' }).fill('Leones')
  const resultados = main.getByText(/Los Leones/)
  await resultados.first().waitFor({ timeout: 10_000 })
  await foto(p, `${cfg.foto}-a-cancha-resultados`)
  // El resultado del buscador es un <div> con onClick, sin rol de botón (hallazgo a11y): se toca como lo haría un dedo.
  await main.locator('div[style*="cursor: pointer"]', { hasText: 'Los Leones' }).first().click()
  await main.getByRole('combobox', { name: 'Hoyos' }).selectOption({ label: cfg.hoyos })
  await p.waitForTimeout(1500)
  // Tees: en el LB cada jugador juega su tee (negras/azul/blanco/rojo). «Cada jugador elige su tee» (el default) no lo
  // pide en ninguna inscripción y deja tee_id vacío: el organizador elige «Manual» y lo asigna en el panel.
  const manual = main.locator('input[name="tee-mode"][value="manual"]')
  // Se toca la fila (el <label>) como un dedo, sin `force`: forzado, el clic iba a las coordenadas del radio y, si
  // quedaba bajo la barra fija de arriba, abría «Menú» y tapaba el editor (corrida 5-dic).
  if (await manual.count()) {
    await main.getByText('Tú eliges, jugador por jugador').click()
    await expect(manual).toBeChecked()
  }
  else b.hallazgo({ sev: 'P1', rol: 'organizador', que: 'El editor no ofrece el modo de tee «Manual»', evidencia: `${cfg.foto}-b-editor-lleno.png` })
  await foto(p, `${cfg.foto}-b-editor-lleno`)
  const crear = p.getByRole('button', { name: /Crear torneo/i })
  b.log(`crear habilitado=${await crear.isEnabled()}`)
  await crear.click()
  await p.waitForTimeout(3000)
  await foto(p, `${cfg.foto}-c-tras-crear`)
  return p.url()
}


async function explorarOrganizador(p: Page, b: Bitacora): Promise<Evento> {
  const ryder = await crearTorneoPorUI(p, b, { nombre: 'SIM LB Ryder Junior vs Senior', formato: 'Match Play', categorias: ['Junior', 'Senior'], foto: '10-ryder', hoyos: 'Hoyos 1-9' })
  b.log(`ryder url ${ryder}`)
  const ph = await crearTorneoPorUI(p, b, { nombre: 'SIM LB Padre-Hijo', formato: 'Scramble', categorias: ['General'], foto: '11-ph', hoyos: 'Hoyos 10-18' })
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
  // La gestión de la portada vive en Preparar, plegada bajo la tarjeta del otro torneo (v26).
  await p.goto(`${ryder}?paso=preparar`)
  await p.getByText('Orden, nombre y portada del evento', { exact: true }).click()
  const portada = await p.getByRole('link', { name: 'Ver portada' }).getAttribute('href')
  const slugDe = (u: string) => u.split('/organizador/')[1].split('/')[0]
  // «Ver portada» del panel lleva «?portada=1» (el organizador quiere VER la portada). El link que se comparte es el
  // limpio: con él, el anotador con una pantalla en curso cae directo en su tarjeta, y eso es lo que se simula.
  return { ryder, ph, portada: portada!.split('?')[0], slugRyder: slugDe(ryder), slugPh: slugDe(ph) }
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
          // Invitado sin cuenta: nombre, índice y tee de salida (decisión 30-nov). El de damas es otro chip.
          const tee = p.getByRole('radio', { name: new RegExp(`^${j.tee === 'negras' ? 'negr' : j.tee}.*${j.genero === 'F' ? 'damas' : ''}`, 'i') }).first()
          if (await tee.count()) await tee.click()
          else b.hallazgo({ sev: 'P1', rol: `invitado ${clave}`, que: `El formulario de invitado no ofrece el tee «${j.tee}» (${e.torneo})` })
          if (clave === 'j8') await foto(p, `23-invitado-con-tee-${e.torneo}`)
          await p.getByRole('button', { name: 'Inscribirme como invitado' }).click()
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
  if (ph?.hoyo_inicio !== 10) b.hallazgo({ sev: 'P0', rol: 'organizador', que: `El Padre-Hijo quedó saliendo por el hoyo ${ph?.hoyo_inicio} aunque se eligió «Hoyos 10-18» (#961).`, evidencia: '11-ph-b-editor-lleno.png', donde: 'src/app/organizador/nuevo/sections/RondasSection.tsx' })
  else b.log('OK: el Padre-Hijo sale por el 10 (#961)')
  if (ry?.modo_juego !== 'neto') b.hallazgo({ sev: 'P0', rol: 'organizador', que: `El Ryder quedó en modo ${ry?.modo_juego} aunque se eligió Neto` })
  for (const t of [ry, ph]) if (t?.course_id !== LEONES_VARONES) b.hallazgo({ sev: 'P1', rol: 'organizador', que: `${t?.slug} quedó en la carta ${t?.course_id}, no en FedeGolf VARONES` })
  const { data: cats } = await admin.from('categories').select('id, name').eq('tournament_id', ry!.id)
  const { data: pls, error: ePls } = await admin.from('players').select('id, category_id, handicap_at_registration').eq('tournament_id', ry!.id)
  if (ePls) b.log(`players: ${ePls.message}`)
  const sinCat = (pls ?? []).filter((x) => !x.category_id)
  b.log(`ryder categorías ${JSON.stringify(cats)} · jugadores ${JSON.stringify(pls)}`)
  if (sinCat.length) b.hallazgo({ sev: 'P0', rol: 'organizador', que: `${sinCat.length} de ${pls?.length} inscritos al Ryder siguen SIN lado (Junior/Senior) después de elegirlo en el panel (#962): la copa no tiene marcador.`, evidencia: '33-ryder-matches-armados.png', donde: 'src/app/organizador/[slug]/jugadores/components/FilaDeInscrito.tsx' })
  else b.log(`OK: los ${pls?.length} del Ryder tienen lado (asignado en el panel, #962)`)
}

async function explorarInscripcion(browser: Browser, b: Bitacora, ev: Evento) {
  // Con cuenta: entra por la portada, toca el Ryder, se inscribe.
  const c1 = await nuevoContexto(browser, b, 'jugador-j1')
  const p1 = await c1.newPage()
  await p1.goto(ev.portada)
  await foto(p1, '20-portada-anonimo')
  await login(p1, email('j1'))
  await p1.goto(ev.portada)
  await foto(p1, '21-portada-con-sesion')
  await p1.goto(`/torneo/${ev.slugRyder}/unirse`)
  await foto(p1, '22-unirse-ryder-con-sesion')
  // Sin cuenta: Padre-Hijo.
  const c2 = await nuevoContexto(browser, b, 'invitado-j8')
  const p2 = await c2.newPage()
  await p2.goto(`/torneo/${ev.slugPh}/unirse`)
  await foto(p2, '23-unirse-ph-invitado')
  const c3 = await nuevoContexto(browser, b, 'invitado-oscuro', { oscuro: true })
  const p3 = await c3.newPage()
  await p3.addInitScript(() => localStorage.setItem('golfers-theme', 'dark'))
  await p3.goto(`/torneo/${ev.slugPh}/unirse`)
  await p3.getByRole('radiogroup', { name: 'Tee de salida' }).waitFor({ timeout: 15_000 }).catch(() => {})
  await p3.getByRole('radio').first().click().catch(() => {})
  await p3.waitForTimeout(600)
  await foto(p3, '23-unirse-ph-invitado-oscuro')
  await c1.close(); await c2.close(); await c3.close()
}

