import { expect, type Page } from '@playwright/test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { DEFAULT_COURSE_ID, getTestUserId } from './ronda-fixture'

/** Datos y limpieza del spec `crear-torneo-toques`. Todo lo que crea lleva este prefijo y es del usuario e2e. */
export const PREFIJO_TOQUES = 'E2E Toques'
export const EQUIPOS = ['Junior', 'Senior'] as const

const NOMBRES = ['Andrés', 'Benjamín', 'Carlos', 'Diego', 'Eduardo', 'Felipe', 'Gonzalo', 'Hernán']
const APELLIDOS = ['Prueba', 'Ensayo', 'Muestra', 'Ejemplo', 'Simulado', 'Borrador', 'Modelo', 'Ficticio', 'Maqueta', 'Boceto', 'Piloto', 'Esbozo', 'Intento']

/** Como la manda el comité por WhatsApp: «Nombre Apellido, índice», una línea por jugador (hasta 104). */
export function listaParaPegar(desde: number, hasta: number): string {
  return Array.from({ length: hasta - desde }, (_, i) => {
    const k = desde + i
    return `${NOMBRES[k % NOMBRES.length]} ${APELLIDOS[Math.floor(k / NOMBRES.length)]}, ${(4 + (k % 40) * 0.7).toFixed(1)}`
  }).join('\n')
}

/** YYYY-MM-DD de acá a `dias`. */
export function fechaEn(dias: number): string {
  const d = new Date()
  d.setDate(d.getDate() + dias)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Borra los torneos, el evento y los borradores que dejó el spec. Solo del usuario e2e y solo con el prefijo. */
export async function borrarTorneosDePrueba(admin: SupabaseClient): Promise<void> {
  const userId = await getTestUserId()
  const { data: torneos, error } = await admin.from('tournaments').select('id').eq('organizer_id', userId).like('name', `${PREFIJO_TOQUES}%`)
  if (error) throw new Error(`[toques] leer torneos de prueba: ${error.message}`)
  for (const { id } of torneos ?? []) {
    await admin.from('torneos_dos_formatos').delete().or(`torneo_primero.eq.${id},torneo_segundo.eq.${id}`)
    // Un torneo iniciado deja una tarjeta por grupo (FK sin ON DELETE): se leen antes de borrar el torneo y se borran después.
    const grupos = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', id)
    if (grupos.error) throw new Error(`[toques] leer grupos de ${id}: ${grupos.error.message}`)
    const rondas = (grupos.data ?? []).map(g => g.ronda_libre_id as string | null).filter((r): r is string => Boolean(r))
    const borrado = await admin.from('tournaments').delete().eq('id', id)
    if (borrado.error) throw new Error(`[toques] borrar torneo ${id}: ${borrado.error.message}`)
    if (rondas.length > 0) {
      const sinRondas = await admin.from('rondas_libres').delete().in('id', rondas)
      if (sinRondas.error) throw new Error(`[toques] borrar tarjetas de ${id}: ${sinRondas.error.message}`)
    }
  }
  await admin.from('tournament_drafts').delete().eq('owner_id', userId).like('config->>name', `${PREFIJO_TOQUES}%`)
}

/**
 * Un torneo ya jugado en Los Leones, el último creado por el usuario e2e: el paso «Cancha» le propone esa cancha
 * (la de su último torneo), como a un organizador de verdad. Lleva el prefijo: `borrarTorneosDePrueba` lo limpia.
 */
export async function sembrarCanchaDeSiempre(admin: SupabaseClient): Promise<void> {
  const userId = await getTestUserId()
  const { error } = await admin.from('tournaments').insert({
    name: `${PREFIJO_TOQUES} Cancha de siempre`,
    slug: `e2e-toques-cancha-${Date.now()}`,
    organizer_id: userId,
    course_id: DEFAULT_COURSE_ID,
    course_name: 'Los Leones',
    date_start: fechaEn(-7),
    format: 'stroke_play',
    formato_juego: 'stroke_play',
    modo_juego: 'neto',
    hole_count: 18,
    total_rounds: 1,
    status: 'closed',
  })
  if (error) throw new Error(`[toques] sembrar la cancha de siempre: ${error.message}`)
}

/**
 * Cambia el tema como lo cambia el usuario: con el selector «Claro / Oscuro» del menú. Poner `data-theme` a mano no
 * basta: la barra superior y la inferior leen el tema del contexto de React y quedaban claras sobre un cuerpo oscuro
 * (capturas del 16 y 17-dic). El clic se despacha al botón del selector, que está en el DOM con el menú cerrado: no
 * abre el menú ni cierra una hoja abierta encima, y no se cuenta como toque. Sin la barra (página sin menú), cae a poner el atributo.
 */
export async function ponerTema(page: Page, tema: 'light' | 'dark'): Promise<void> {
  const menu = page.getByRole('button', { name: 'Menú', exact: true })
  if (await menu.count() === 0) {
    await page.evaluate((x) => document.documentElement.setAttribute('data-theme', x), tema)
    return
  }
  if (await page.evaluate(() => document.documentElement.getAttribute('data-theme')) === tema) return
  // Reintenta: recién cargada la página, el clic puede caer antes de que React hidrate el botón y no hacer nada.
  await expect(async () => {
    await page.getByRole('group', { name: 'Tema' }).getByRole('button', { name: tema === 'dark' ? /Oscuro/ : /Claro/ }).dispatchEvent('click')
    await page.waitForFunction((x) => document.documentElement.getAttribute('data-theme') === x, tema, { timeout: 3_000 })
  }).toPass({ timeout: 20_000 })
}

/** Con `TOQUES_CAPTURAS=<carpeta>`, la pantalla del momento en claro y en oscuro (evidencia del PR). No cuenta toques. */
export async function capturar(page: Page, nombre: string): Promise<void> {
  const carpeta = process.env.TOQUES_CAPTURAS
  if (!carpeta) return
  const tema = await page.evaluate(() => document.documentElement.getAttribute('data-theme'))
  for (const [t, sufijo] of [['light', 'claro'], ['dark', 'oscuro']] as const) {
    await ponerTema(page, t)
    await page.waitForTimeout(400)
    await page.screenshot({ path: `${carpeta}/${nombre}-${sufijo}.png` })
    const telefono = page.viewportSize()
    await page.setViewportSize({ width: 1280, height: 900 })
    await page.screenshot({ path: `${carpeta}/${nombre}-escritorio-${sufijo}.png` })
    if (telefono) await page.setViewportSize(telefono)
  }
  await ponerTema(page, tema === 'dark' ? 'dark' : 'light')
}
