import { test, expect, type Browser, type Page } from '@playwright/test'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { adminClient, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'
import { iniciarDesdeElPanel, limpiarTorneos, sembrarTorneoAbierto, tarjetasDelTorneo } from './helpers/torneo-por-grupos'
import { JUNIORS, MATCHES, SENIORS, EXTRA_PH, jugador } from './helpers/simulacion-lb/datos'

/**
 * Evidencia visual de la portada B del evento (10-dic): portada, panel, cabecera del en vivo y selector de foto, a
 * 390×844, claro y oscuro, con los jugadores de la simulación del LB Open, contra la BASE DE PRUEBAS (nunca prod).
 * Mide que «Iniciar torneo» del primer torneo quede entero sobre el pliegue en el panel (condición de Juanjo).
 *
 * Correr: node --env-file=.env.local scripts/test-db/e2e-local.mjs -- captura-portada-evento-b.spec.ts --project=mobile-chromium-auth
 * Fotos:  docs/evidencia/portada-evento-b/
 */

const DIR = join(process.cwd(), 'docs', 'evidencia', 'portada-evento-b')
const torneos: string[] = []
const medidas: Record<string, unknown> = {}
test.afterAll(async () => { await limpiarTorneos(torneos) })

const TEMAS = ['claro', 'oscuro'] as const
type Tema = typeof TEMAS[number]

async function telefono(browser: Browser, baseURL: string | undefined, tema: Tema, conSesion: boolean): Promise<Page> {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, baseURL,
    colorScheme: tema === 'oscuro' ? 'dark' : 'light',
    // Sin sesión de verdad: el proyecto «-auth» le pasa su sesión a todo contexto nuevo si no se le pisa.
    storageState: conSesion ? 'e2e/.auth/user.json' : { cookies: [], origins: [] },
  })
  // La app lee su preferencia guardada (no prefers-color-scheme).
  await ctx.addInitScript((t) => { try { localStorage.setItem('golfers-theme', t) } catch { /* sin storage */ } }, tema === 'oscuro' ? 'dark' : 'light')
  return ctx.newPage()
}

async function foto(p: Page, nombre: string, tema: Tema) {
  mkdirSync(DIR, { recursive: true })
  await p.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
  await p.waitForTimeout(900)
  await p.screenshot({ path: join(DIR, `${nombre}-${tema}.png`) })
}

test('portada B del evento: fotos 390 px claro y oscuro de cada pantalla y estado', async ({ browser, baseURL }) => {
  test.setTimeout(600_000)
  const org = await getTestUserId()
  const nombreEvento = 'LB Open 2026'
  const ryder = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-portada-b', nombre: `${nombreEvento} Ryder Junior vs Senior`,
    formato: 'match_play', lados: ['Junior', 'Senior'],
    grupos: MATCHES.map((m) => ({
      nombre: m.valor === 2 ? 'Capitanes' : `Match ${m.id.slice(1)}`,
      jugadores: [
        { nombre: jugador(m.junior).nombre, indice: jugador(m.junior).indice ?? 20, lado: 0 },
        { nombre: jugador(m.senior).nombre, indice: jugador(m.senior).indice ?? 20, lado: 1 },
      ],
    })),
  })
  const padres = [...SENIORS.slice(0, 2), ...EXTRA_PH.slice(2)]
  const hijos = [...JUNIORS.slice(0, 2), ...EXTRA_PH.slice(0, 2)]
  const ph = await sembrarTorneoAbierto({
    organizerId: org, registro: torneos, slugPrefijo: 'e2e-portada-b', nombre: `${nombreEvento} Padre e Hijo`,
    formato: 'scramble', hoyoInicio: 10,
    grupos: hijos.map((h, i) => ({ nombre: `Pareja ${i + 1}`, jugadores: [{ nombre: h.nombre, indice: h.indice ?? 20 }, { nombre: padres[i].nombre, indice: padres[i].indice ?? 20 }] })),
  })
  for (const s of [ryder, ph]) {
    await sinError('anotador', adminClient().from('tournament_groups').update({ anotador_user_id: org }).eq('tournament_id', s.tournamentId).select('id'))
  }
  await sinError('capitanes ×2', adminClient().from('tournament_groups').update({ valor_en_copa: 2 }).eq('tournament_id', ryder.tournamentId).eq('name', 'Capitanes').select('id'))
  const slug = `e2e-lb-open-b-${sufijo()}`
  const ev = await sinError('evento', adminClient().from('torneos_dos_formatos').insert({
    slug, nombre: nombreEvento, organizer_id: org, torneo_primero: ryder.tournamentId, torneo_segundo: ph.tournamentId,
  }).select('id')) as Array<{ id: string }>
  const portada = `/evento/${slug}?portada=1`
  const panel = `/organizador/evento/${slug}`
  const cover = (url: string | null) => sinError('cover', adminClient().from('tournaments').update({ cover_image_url: url }).in('id', [ryder.tournamentId, ph.tournamentId]).select('id'))

  // ── Antes de empezar ────────────────────────────────────────────────────────────────────────────────────────
  for (const tema of TEMAS) {
    const anon = await telefono(browser, baseURL, tema, false)
    await anon.goto(portada)
    await expect(anon.getByRole('heading', { level: 1, name: nombreEvento })).toBeVisible({ timeout: 30_000 })
    await expect(anon.getByTestId('portada-torneo-por-jugar').first()).toBeVisible({ timeout: 30_000 })
    // La copa sin iniciar ya muestra su 0 a 0 (sin sesión de verdad), sin «N puntos por jugar · gana con N» (Juanjo 10-dic).
    await expect(anon.getByTestId('portada-tira-A')).toBeVisible({ timeout: 30_000 })
    await expect(anon.getByText(/puntos por jugar/)).toHaveCount(0)
    await foto(anon, 'portada-antes', tema)
    // El «·» de la bajada mide lo mismo que un « · » de texto corrido en esa letra (tolerancia de 0,5 px).
    const sep = await anon.locator('[data-testid="portada-boton"] [aria-hidden="true"]', { hasText: '·' }).first().evaluate((el) => {
      const prueba = document.createElement('span')
      prueba.textContent = ' · '
      prueba.style.whiteSpace = 'pre'
      el.parentElement!.appendChild(prueba)
      const texto = prueba.getBoundingClientRect().width
      prueba.remove()
      return { sangria: el.getBoundingClientRect().width, texto }
    })
    medidas[`separador-${tema}`] = sep
    expect(Math.abs(sep.sangria - sep.texto)).toBeLessThanOrEqual(0.5)
    await anon.goto(`/torneo/${ryder.slug}/en-vivo`)
    await expect(anon.getByTestId('cabecera-del-evento')).toBeVisible({ timeout: 30_000 })
    await expect(anon.getByTestId('copa-sin-matches')).toHaveText('Los matches aparecen al iniciar el torneo.', { timeout: 30_000 })
    // El 0 a 0 de la copa arriba de la frase (sin filtros: lo cubre LiveView-evento.test).
    await expect(anon.getByTestId('leyenda-del-marcador')).toBeVisible()
    await foto(anon, 'envivo-antes', tema)
    await anon.context().close()

    const p = await telefono(browser, baseURL, tema, true)
    await p.goto(panel)
    const iniciar = p.getByTestId('panel-evento-iniciar').first()
    await expect(iniciar).toBeVisible({ timeout: 30_000 })
    const caja = await iniciar.boundingBox()
    medidas[`panel-iniciar-${tema}`] = caja
    expect((caja?.y ?? 9999) + (caja?.height ?? 0), '«Iniciar torneo» del primero, entero sobre el pliegue a 390×844').toBeLessThanOrEqual(844)
    // El volver del panel es el mismo del en vivo: cuadrado de 44 px con su chevron.
    const volver = await p.getByTestId('panel-evento-volver').boundingBox()
    expect([volver?.width, volver?.height]).toEqual([44, 44])
    await foto(p, 'panel-antes', tema)
    await p.screenshot({ path: join(DIR, `panel-antes-completo-${tema}.png`), fullPage: true })

    // Selector: elegir de la galería (Guardar), aviso de una foto de más de 25 MB, subida en progreso.
    await p.goto(`${panel}/foto`)
    await expect(p.getByTestId('selector-foto-subir')).toBeVisible({ timeout: 30_000 })
    await p.getByTestId('selector-foto-opcion').nth(5).click()
    await foto(p, 'selector-guardar', tema)
    await p.getByTestId('selector-foto-archivo').setInputFiles({ name: 'grande.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(Math.round(26.3 * 1024 * 1024), 1) })
    await expect(p.getByTestId('selector-foto-error')).toBeVisible()
    await foto(p, 'selector-error', tema)
    await p.route('**/api/eventos/*/foto', (r) => (r.request().method() === 'POST' ? new Promise(() => {}) : r.continue()))
    await p.getByTestId('selector-foto-archivo').setInputFiles({ name: 'mia.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(300 * 1024, 1) })
    await expect(p.getByTestId('selector-foto-progreso')).toBeVisible()
    await foto(p, 'selector-progreso', tema)
    await p.context().close()
  }

  // Su foto guardada: «Quitar tu foto» en el selector, y la portada y el panel con ella.
  await cover(`${baseURL}/eventos/galeria/07-lago-y-bunker.webp?propia=1`)
  for (const tema of TEMAS) {
    const p = await telefono(browser, baseURL, tema, true)
    await p.goto(`${panel}/foto`)
    await expect(p.getByTestId('selector-foto-quitar')).toBeVisible({ timeout: 30_000 })
    await expect(p.getByText('Volver al panel')).toBeVisible()
    await p.screenshot({ path: join(DIR, `selector-quitar-${tema}.png`), fullPage: true })
    await p.context().close()
  }

  // ── En juego ────────────────────────────────────────────────────────────────────────────────────────────────
  await cover(null)
  const org1 = await telefono(browser, baseURL, 'claro', true)
  await iniciarDesdeElPanel(org1, ryder, 12)
  await iniciarDesdeElPanel(org1, ph, 8)
  await org1.context().close()
  for (const tema of TEMAS) {
    const anon = await telefono(browser, baseURL, tema, false)
    await anon.goto(portada)
    await expect(anon.getByTestId('portada-en-vivo').first()).toBeVisible({ timeout: 30_000 })
    // Sin sesión y con el torneo en juego: «¿Anotas? Ingresa».
    await expect(anon.getByTestId('portada-entrar-para-anotar')).toBeVisible()
    await foto(anon, 'portada-en-juego', tema)
    await anon.goto(`/torneo/${ryder.slug}/en-vivo`)
    await expect(anon.getByTestId('cabecera-del-evento')).toBeVisible({ timeout: 30_000 })
    await foto(anon, 'envivo-en-juego', tema)
    // El en vivo del Padre-Hijo (#1088, tabla Gross·Neto·Thru·GWI) bajo la misma cabecera B del evento.
    await anon.goto(`/torneo/${ph.slug}/en-vivo`)
    await expect(anon.getByTestId('cabecera-del-evento')).toBeVisible({ timeout: 30_000 })
    await expect(anon.getByRole('columnheader', { name: 'Thru' })).toBeVisible({ timeout: 30_000 })
    await anon.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {})
    await anon.waitForTimeout(900)
    await anon.screenshot({ path: join(DIR, `envivo-padre-hijo-${tema}.png`), fullPage: true })
    // Sin señal: /live deja de responder; tras un ciclo (15 s) aparece el aviso con la hora del último marcador.
    await anon.goto(portada)
    await expect(anon.getByTestId('portada-tira-A').first()).toBeVisible({ timeout: 30_000 })
    await anon.route('**/api/torneo/*/live', (r) => r.abort('internetdisconnected'))
    await expect(anon.getByTestId('portada-sin-senal').first()).toBeVisible({ timeout: 40_000 })
    await foto(anon, 'portada-sin-senal', tema)
    await anon.context().close()

    const p = await telefono(browser, baseURL, tema, true)
    await p.goto(panel)
    await expect(p.getByTestId('panel-evento-cambiar-foto')).toBeVisible({ timeout: 30_000 })
    await foto(p, 'panel-en-juego', tema)
    await p.context().close()
  }

  // Foto que no carga y nombre largo.
  await cover('https://hoswfwhvcgqlqdmzpnce.supabase.co/storage/v1/object/public/tournament-covers/no-existe.jpg')
  await sinError('nombre largo', adminClient().from('torneos_dos_formatos').update({ nombre: 'LB Open 2026 · Copa Aniversario Club de Golf Los Leones' }).eq('id', ev[0].id).select('id'))
  for (const tema of TEMAS) {
    const anon = await telefono(browser, baseURL, tema, false)
    await anon.goto(portada)
    await expect(anon.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30_000 })
    await foto(anon, 'portada-largo-foto-rota', tema)
    await anon.goto(`/torneo/${ryder.slug}/en-vivo`)
    await expect(anon.getByTestId('cabecera-del-evento')).toBeVisible({ timeout: 30_000 })
    await foto(anon, 'envivo-largo-foto-rota', tema)
    await anon.context().close()
    const p = await telefono(browser, baseURL, tema, true)
    await p.goto(panel)
    await expect(p.getByTestId('panel-evento-cambiar-foto')).toBeVisible({ timeout: 30_000 })
    await foto(p, 'panel-largo-foto-rota', tema)
    await p.context().close()
  }
  await cover(null)
  await sinError('nombre', adminClient().from('torneos_dos_formatos').update({ nombre: nombreEvento }).eq('id', ev[0].id).select('id'))

  // ── Torneo terminado con la copa sin definir (nadie anotó) ─────────────────────────────────────────────────
  await sinError('cerrar', adminClient().from('tournaments').update({ status: 'closed' }).eq('id', ryder.tournamentId).select('id'))
  for (const tema of TEMAS) {
    const anon = await telefono(browser, baseURL, tema, false)
    await anon.goto(portada)
    await expect(anon.getByTestId('portada-torneo-terminado')).toBeVisible({ timeout: 30_000 })
    await expect(anon.getByTestId('portada-titular-copa')).toContainText('Copa sin definir', { timeout: 30_000 })
    await foto(anon, 'portada-terminado-sin-definir', tema)
    await anon.context().close()
  }

  // ── Copa decidida, con golpes reales que arma el motor ──────────────────────────────────────────────────────
  // Gana cada hoyo del 1 al 9 el que hace 3 contra 7 (ningún golpe de ventaja da vuelta 4 golpes). Junior gana M1
  // (Capitanes, vale 2), M2 y M3; Senior M4, M5 y M6: 4 a 3, Junior gana la copa. Tarjetas cerradas: puntos oficiales.
  const tarjetas = await tarjetasDelTorneo(ryder.tournamentId)
  const golpes = (n: number) => Object.fromEntries(Array.from({ length: 9 }, (_, i) => [String(i + 1), n]))
  for (const [i, m] of MATCHES.entries()) {
    const t = tarjetas[i]
    const ganaJunior = i < 3
    for (const [quien, gana] of [[jugador(m.junior).nombre, ganaJunior], [jugador(m.senior).nombre, !ganaJunior]] as const) {
      await sinError('golpes', adminClient().from('ronda_libre_jugadores').update({ scores: golpes(gana ? 3 : 7) }).eq('ronda_id', t.rondaId).eq('nombre', quien).select('id'))
    }
    await sinError('cerrar tarjeta', adminClient().from('rondas_libres').update({ estado: 'finalizada' }).eq('id', t.rondaId).select('id'))
  }
  for (const tema of TEMAS) {
    const anon = await telefono(browser, baseURL, tema, false)
    await anon.goto(portada)
    await expect(anon.getByTestId('portada-copa-decidida')).toContainText('Junior gana la copa', { timeout: 60_000 })
    await foto(anon, 'portada-decidida', tema)
    await anon.goto(`/torneo/${ryder.slug}/en-vivo`)
    await expect(anon.getByTestId('cabecera-del-evento-terminado')).toBeVisible({ timeout: 30_000 })
    await foto(anon, 'envivo-decidida', tema)
    await anon.context().close()
  }

  // ── Evento sin copa (dos torneos de equipos) ────────────────────────────────────────────────────────────────
  const pareja = (i: number) => ({ nombre: `Pareja ${i + 1}`, jugadores: [{ nombre: hijos[i].nombre, indice: hijos[i].indice ?? 20 }, { nombre: padres[i].nombre, indice: padres[i].indice ?? 20 }] })
  const sc1 = await sembrarTorneoAbierto({ organizerId: org, registro: torneos, slugPrefijo: 'e2e-portada-b', nombre: 'Copa Amistad Scramble mañana', formato: 'scramble', grupos: [pareja(0), pareja(1)] })
  const sc2 = await sembrarTorneoAbierto({ organizerId: org, registro: torneos, slugPrefijo: 'e2e-portada-b', nombre: 'Copa Amistad Scramble tarde', formato: 'scramble', hoyoInicio: 10, grupos: [pareja(2), pareja(3)] })
  const slugSinCopa = `e2e-amistad-b-${sufijo()}`
  await sinError('evento sin copa', adminClient().from('torneos_dos_formatos').insert({
    slug: slugSinCopa, nombre: 'Copa Amistad', organizer_id: org, torneo_primero: sc1.tournamentId, torneo_segundo: sc2.tournamentId,
  }).select('id'))
  for (const tema of TEMAS) {
    const anon = await telefono(browser, baseURL, tema, false)
    await anon.goto(`/evento/${slugSinCopa}?portada=1`)
    await expect(anon.getByRole('heading', { level: 1, name: 'Copa Amistad' })).toBeVisible({ timeout: 30_000 })
    await foto(anon, 'portada-sin-copa', tema)
    await anon.context().close()
    const p = await telefono(browser, baseURL, tema, true)
    await p.goto(`/organizador/evento/${slugSinCopa}`)
    await expect(p.getByTestId('panel-evento-iniciar').first()).toBeVisible({ timeout: 30_000 })
    await foto(p, 'panel-sin-copa', tema)
    await p.context().close()
  }
  writeFileSync(join(DIR, 'medidas.json'), JSON.stringify(medidas, null, 2))
})
