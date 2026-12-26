import { randomUUID } from 'node:crypto'
import { test, expect } from '@playwright/test'
import { adminClient, DEFAULT_COURSE_ID, getTestUserId, sinError, sufijo } from './helpers/ronda-fixture'
import { confirmarInicio } from './helpers/torneo-por-grupos'

/**
 * Panel del organizador, LB Open Padre-Hijo (scramble neto de parejas, jue 10-dic-2026): el HCP de cada pareja.
 *  - Cada pareja muestra su hándicap calculado (35/15, a los 9 hoyos que se juegan); la del comité, el suyo y «Usar calculado».
 *  - El comité escribe un número y queda en `tournament_groups.handicap_comite`; «Usar calculado» lo borra.
 *  - Al iniciar, la pareja fijada juega con origen 'comite' y la otra con el calculado (regla por pareja).
 * Copa de 9 hoyos (excepción Juanjo 8-dic): el comité escribe el número de esos 9 (0..18) y se juega tal cual.
 * El organizador es el usuario de prueba. Todo lo creado cuelga del torneo y se borra en afterAll.
 */

test.describe.configure({ mode: 'serial' })

let testUserId = ''
let tournamentId = ''
let slug = ''
const grupoIds: Record<string, string> = {}

interface Pareja { nombre: string; comite: number | null; jugadores: Array<[string, number]> }

test.beforeAll(async () => {
  testUserId = await getTestUserId()
  const admin = adminClient()
  slug = `e2e-hcp-pareja-${sufijo()}`
  const fecha = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Santiago' })
  const t = await sinError('insert tournaments', admin.from('tournaments').insert({
    name: 'E2E Padre-Hijo HCP pareja', slug, organizer_id: testUserId, course_id: DEFAULT_COURSE_ID,
    course_name: 'Los Leones', tees: 'blanco', date_start: fecha, format: 'scramble', formato_juego: 'scramble',
    modo_juego: 'neto', hcp_calc_mode: 'whs', hcp_pct: 100, hole_count: 9, total_rounds: 1, status: 'open',
    team_config: { size: 2, handicap: { modo: 'oficial' }, formation_mode: 'manual' },
  }).select('id').single()) as { id: string }
  tournamentId = t.id
  const parejas: Pareja[] = [
    { nombre: 'Los Pérez', comite: 11, jugadores: [['Pedro Pérez', 8.4], ['Tomás Pérez', 22.1]] },
    { nombre: 'Los Soto', comite: null, jugadores: [['Andrés Soto', 14.0], ['Diego Soto', 30.2]] },
  ]
  for (const [i, p] of parejas.entries()) {
    const g = await sinError('insert grupo', admin.from('tournament_groups').insert({
      tournament_id: t.id, name: p.nombre, sort_order: i, handicap_comite: p.comite,
    }).select('id').single()) as { id: string }
    grupoIds[p.nombre] = g.id
    for (const [nombre, indice] of p.jugadores) {
      const j = await sinError('insert players', admin.from('players').insert({
        tournament_id: t.id, user_id: null, pending_user_id: randomUUID(), player_name: nombre,
        handicap_at_registration: indice, status: 'approved', tees: 'blanco', genero: 'M',
      }).select('id').single()) as { id: string }
      await sinError('insert tgp', admin.from('tournament_group_players').insert({ group_id: g.id, player_id: j.id }).select('id'))
    }
  }
})

test.afterAll(async () => {
  if (!tournamentId) return
  const admin = adminClient()
  // Las tarjetas que armó el inicio cuelgan del grupo (RESTRICT): se leen antes de borrar el torneo.
  const { data: grupos, error } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', tournamentId)
  if (error) throw new Error(`limpieza: ${error.message}`)
  const rondas = (grupos ?? []).map((g) => g.ronda_libre_id as string | null).filter((r): r is string => Boolean(r))
  const { error: eT } = await admin.from('tournaments').delete().eq('id', tournamentId)
  if (eT) throw new Error(`limpieza torneo: ${eT.message}`)
  if (rondas.length > 0) {
    const { error: eR } = await admin.from('rondas_libres').delete().in('id', rondas)
    if (eR) throw new Error(`limpieza rondas: ${eR.message}`)
  }
})

const comiteDe = async (nombre: string) => {
  const { data } = await adminClient().from('tournament_groups').select('handicap_comite').eq('id', grupoIds[nombre]).single()
  return (data as { handicap_comite: number | null } | null)?.handicap_comite
}

interface EquipoEnTarjeta { handicap_equipo: number; handicap_origen: string; handicap_equipo_juego: number }

test('el comité fija y suelta el HCP de una pareja, y el inicio lo respeta por pareja', async ({ page }) => {
  const errores: string[] = []
  page.on('pageerror', (e) => errores.push(e.message))
  const capturas = process.env.CAPTURAS_DIR
  await page.goto(`/organizador/${slug}/jugadores?paso=grupos`)
  expect(page.url()).not.toContain('/login')

  const perez = page.getByLabel('Hándicap de Los Pérez (9 hoyos)')
  const soto = page.getByLabel('Hándicap de Los Soto (9 hoyos)')
  await expect(perez).toHaveValue('11', { timeout: 30_000 })
  await expect(soto).not.toHaveValue('')
  const calculadoSoto = Number(await soto.inputValue())
  expect(Number.isInteger(calculadoSoto)).toBe(true)
  await expect(page.getByText(/^Comité · calculado \d+$/)).toHaveCount(1)
  await perez.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  if (capturas) await page.screenshot({ path: `${capturas}/hcp-pareja-1-inicial.png` })

  // El comité fija Los Soto.
  const fijado = calculadoSoto === 9 ? 10 : 9
  await soto.fill(String(fijado))
  await soto.press('Enter')
  await expect.poll(() => comiteDe('Los Soto'), { timeout: 15_000 }).toBe(fijado)
  await expect(page.getByText(/^Comité · calculado \d+$/)).toHaveCount(2)
  await soto.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  if (capturas) await page.screenshot({ path: `${capturas}/hcp-pareja-2-dos-fijadas.png` })

  // Fuera de rango: avisa y no escribe.
  await soto.fill('19')
  await soto.press('Enter')
  await expect(page.getByRole('alert').filter({ hasText: 'Va de 0 a 18, sin decimales.' })).toBeVisible()
  await soto.evaluate((el) => el.scrollIntoView({ block: 'center' }))
  if (capturas) await page.screenshot({ path: `${capturas}/hcp-pareja-3-fuera-de-rango.png` })
  expect(await comiteDe('Los Soto')).toBe(fijado)
  await soto.fill(String(fijado))
  await soto.press('Enter')

  // Los Pérez vuelve al calculado (el primer «Usar calculado» es el de Los Pérez: van en orden).
  await page.getByRole('button', { name: 'Usar calculado' }).first().click()
  await expect.poll(() => comiteDe('Los Pérez'), { timeout: 15_000 }).toBeNull()
  await expect(page.getByText(/^Comité · calculado \d+$/)).toHaveCount(1)
  if (capturas) await page.screenshot({ path: `${capturas}/hcp-pareja-4-vuelve-al-calculado.png`, fullPage: true })

  // Inicio: Los Soto juega con el del comité, Los Pérez con el calculado.
  const boton = page.getByRole('button', { name: 'Revisar e iniciar' })
  await expect(boton).toBeEnabled({ timeout: 30_000 })
  await boton.click()
  await confirmarInicio(page, slug, page.getByRole('button', { name: 'Iniciar torneo', exact: true }))
  await expect.poll(async () => {
    const { data } = await adminClient().from('tournaments').select('status').eq('id', tournamentId).single()
    return data?.status
  }, { timeout: 30_000 }).toBe('in_progress')
  const equipos = new Map<string, EquipoEnTarjeta>()
  for (const nombre of ['Los Pérez', 'Los Soto']) {
    const g = await sinError('grupo', adminClient().from('tournament_groups').select('ronda_libre_id').eq('id', grupoIds[nombre]).single()) as { ronda_libre_id: string }
    const eq = await sinError('equipos', adminClient().from('ronda_equipos')
      .select('handicap_equipo, handicap_origen, handicap_equipo_juego').eq('ronda_id', g.ronda_libre_id)) as EquipoEnTarjeta[]
    expect(eq, `una pareja en la tarjeta de ${nombre}`).toHaveLength(1)
    equipos.set(nombre, eq[0])
  }
  expect(equipos.get('Los Soto')).toMatchObject({ handicap_equipo: fijado, handicap_origen: 'comite' })
  expect(equipos.get('Los Pérez')?.handicap_origen).toBe('calculado')
  // Copa de 9: lo que se muestra es lo que se juega (el del comité tal cual; el calculado, el de los 9 hoyos).
  expect(equipos.get('Los Soto')!.handicap_equipo_juego).toBe(fijado)
  expect(equipos.get('Los Pérez')!.handicap_equipo_juego).toBe(equipos.get('Los Pérez')!.handicap_equipo)
  expect(errores).toEqual([])
})
