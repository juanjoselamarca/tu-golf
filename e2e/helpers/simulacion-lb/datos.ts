import type { SupabaseClient } from '@supabase/supabase-js'
import { CLAVE, DOMINIO, PREFIJO, PREFIJO_EMAIL, esCuentaDeLaSimulacion } from './base'

/** Carta FedeGolf VARONES de Los Leones (LB-21): la que debe salir en el buscador. DAMAS es su hermana. */
export const LEONES_VARONES = 'b1b6ba60-18f0-48a8-97c2-ef10e25fbe26'
export const LEONES_DAMAS = '348ce623-f548-4605-b050-5f8d1e02981b'

export type Jugador = {
  clave: string
  nombre: string
  genero: 'M' | 'F'
  indice: number | null
  tee: 'negras' | 'azul' | 'blanco' | 'rojo'
  /** Con cuenta: se crea en auth y se inscribe con sesión. Sin cuenta: se inscribe como invitado. */
  cuenta: boolean
}

const j = (clave: string, nombre: string, genero: 'M' | 'F', indice: number | null, tee: Jugador['tee'], cuenta = true): Jugador =>
  ({ clave, nombre, genero, indice, tee, cuenta })

/** Juniors (hijos en el Padre-Hijo) */
export const JUNIORS = [
  j('j1', 'Tomás Sim Lamarca', 'M', 2.1, 'azul'), // capitán junior
  j('j2', 'Benja Sim Ross', 'M', 8.4, 'blanco'),
  j('j3', 'Cata Sim Undurraga', 'F', 12.0, 'rojo'),
  j('j4', 'Nico Sim Prieto', 'M', 0.0, 'negras'),
  j('j5', 'Vicente Sim Edwards', 'M', 18.7, 'blanco'),
  j('j6', 'Martín Sim Sinindice', 'M', null, 'blanco'), // junior sin índice: con cuenta la app no lo deja inscribirse (hallazgo)
]
/** Seniors (varios son padres en el Padre-Hijo) */
export const SENIORS = [
  j('s1', 'Juan Sim Lamarca', 'M', 5.5, 'azul'), // capitán senior
  j('s2', 'Pedro Sim Ross', 'M', 10.2, 'blanco'),
  j('s3', 'María Sim Undurraga', 'F', 15.3, 'rojo'),
  j('s4', 'Andrés Sim Prieto', 'M', 21.0, 'blanco'),
  j('s5', 'Felipe Sim Edwards', 'M', 3.0, 'azul'),
  j('s6', 'Rodrigo Sim Matte', 'M', 27.5, 'blanco'),
]
/** Solo Padre-Hijo: dos hijos y dos padres más (uno de cada uno sin cuenta). */
export const EXTRA_PH = [
  j('j7', 'Diego Sim Matte', 'M', 24.0, 'blanco'),
  j('j8', 'Sofía Sim Larraín', 'F', 30.0, 'rojo', false),
  j('p7', 'Ignacio Sim Larraín', 'M', 19.0, 'azul', false),
  j('p8', 'Cristián Sim Vial', 'M', 7.0, 'blanco'),
]
export const ORGANIZADOR = { clave: 'org', nombre: 'Juanjo Sim Organizador', email: `${PREFIJO_EMAIL}org@${DOMINIO}` }
export const email = (clave: string) => `${PREFIJO_EMAIL}${clave}@${DOMINIO}`

/** Matches del Ryder (1-9): [junior, senior, valor]. El de capitanes vale 2. `hora`: salida del grupo. M3 y M4 salen
 *  juntos (misma hora) con UN anotador, como en el evento: los dos matches se anotan en una pantalla. */
export const MATCHES: Array<{ id: string; junior: string; senior: string; valor: number; anotador: string; hora: string }> = [
  { id: 'M1', junior: 'j1', senior: 's1', valor: 2, anotador: 'j1', hora: '08:00' }, // Capitanes
  { id: 'M2', junior: 'j2', senior: 's2', valor: 1, anotador: 's2', hora: '08:10' },
  { id: 'M3', junior: 'j3', senior: 's3', valor: 1, anotador: 'j3', hora: '08:20' },
  { id: 'M4', junior: 'j4', senior: 's4', valor: 1, anotador: 'j3', hora: '08:20' },
  { id: 'M5', junior: 'j5', senior: 's5', valor: 1, anotador: 'j5', hora: '08:30' },
  { id: 'M6', junior: 'j6', senior: 's6', valor: 1, anotador: 's6', hora: '08:40' },
]
/** Matches que se anotan juntos en una pantalla (misma hora y mismo anotador). */
export const SALIDA_COMPARTIDA = ['M3', 'M4']

/** Parejas del Padre-Hijo (10-18). `comite`: HCP de la pareja que escribe el comité, A 9 HOYOS, y se juega tal cual
 *  (decisión Juanjo 8-dic, #1024; null = calculado 35/15 de la vuelta). La regla es POR PAREJA (decisión 02-dic): unas
 *  con número del comité, otras calculadas. Salidas de 2 parejas, un anotador por salida.
 *  Cada `comite` distinto de su calculado (oráculo: P1 1, P3 4, P6 7, P8 4): escribir el calculado no guarda nada (es
 *  volver al calculado) y no se probaría el campo. Son los HCP de juego que daba la conversión 18→9 anterior, así que los
 *  netos y el orden esperados del Padre-Hijo no cambian. */
export const PAREJAS: Array<{ id: string; hijo: string; padre: string; comite: number | null; salida: number; anotador: string }> = [
  { id: 'P1', hijo: 'j1', padre: 's1', comite: 3, salida: 1, anotador: 's1' },
  { id: 'P2', hijo: 'j2', padre: 's2', comite: null, salida: 1, anotador: 's1' },
  { id: 'P3', hijo: 'j3', padre: 's3', comite: 5, salida: 2, anotador: 'j3' },
  { id: 'P4', hijo: 'j4', padre: 's4', comite: null, salida: 2, anotador: 'j3' },
  { id: 'P5', hijo: 'j5', padre: 's5', comite: null, salida: 3, anotador: 's5' },
  { id: 'P6', hijo: 'j6', padre: 's6', comite: 6, salida: 3, anotador: 's5' },
  { id: 'P7', hijo: 'j7', padre: 'p7', comite: null, salida: 4, anotador: 'j7' },
  { id: 'P8', hijo: 'j8', padre: 'p8', comite: 7, salida: 4, anotador: 'j7' },
]
/** Índice con el que queda inscrito el junior sin índice (lo carga y se reinscribe, como en la vida real). */
export const INDICE_REINSCRITO = 22.0

export const TODOS = [...JUNIORS, ...SENIORS, ...EXTRA_PH]
export const jugador = (clave: string) => TODOS.find((x) => x.clave === clave)!

/** Crea (o recrea) las cuentas de la simulación. Organizador con plan Pro, como Juanjo. Devuelve clave → user id. */
export async function crearCuentas(admin: SupabaseClient): Promise<Record<string, string>> {
  const ids: Record<string, string> = {}
  const cuentas = [
    { clave: 'org', nombre: ORGANIZADOR.nombre, indice: 12.0, genero: 'M', pro: true },
    ...TODOS.filter((x) => x.cuenta).map((x) => ({ clave: x.clave, nombre: x.nombre, indice: x.indice, genero: x.genero, pro: false })),
  ]
  for (const c of cuentas) {
    const { data, error } = await admin.auth.admin.createUser({ email: email(c.clave), password: CLAVE, email_confirm: true, user_metadata: { name: c.nombre } })
    if (error) throw new Error(`[sim-lb] createUser ${c.clave}: ${error.message}`)
    ids[c.clave] = data.user.id
    const { error: e2 } = await admin.from('profiles').upsert({
      id: data.user.id, email: email(c.clave), name: c.nombre, role: 'player', indice: c.indice, genero: c.genero,
      ...(c.pro ? { subscription_tier: 'pro' } : {}),
    }, { onConflict: 'id' })
    if (e2) throw new Error(`[sim-lb] profile ${c.clave}: ${e2.message}`)
  }
  return ids
}

/**
 * Borra SOLO lo de la simulación: torneos cuyo nombre empieza con PREFIJO y del organizador simulado, sus rondas libres
 * (por FK en cascada o a mano) y las cuentas `sim-lb-…@golfersplus-test.local`. Idempotente.
 */
export async function limpiar(admin: SupabaseClient, log: (s: string) => void = console.log): Promise<void> {
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const mias = (users?.users ?? []).filter((u) => esCuentaDeLaSimulacion(u.email))
  const org = mias.find((u) => u.email === ORGANIZADOR.email)
  if (org) {
    const { data: ts } = await admin.from('tournaments').select('id, slug, name').eq('organizer_id', org.id)
    for (const t of ts ?? []) {
      if (!String(t.name).startsWith(PREFIJO)) { log(`[sim-lb] NO borro ${t.slug}: no lleva el prefijo`); continue }
      const { data: gs } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', t.id)
      const rondas = (gs ?? []).map((g) => g.ronda_libre_id).filter(Boolean) as string[]
      await admin.from('torneos_dos_formatos').delete().or(`torneo_primero.eq.${t.id},torneo_segundo.eq.${t.id}`)
      // tournament_groups.ronda_libre_id no tiene cascada: primero se sueltan los grupos y después se borran las rondas.
      await admin.from('tournament_groups').update({ ronda_libre_id: null }).eq('tournament_id', t.id)
      const del = await admin.from('tournaments').delete().eq('id', t.id)
      if (del.error) log(`[sim-lb] borrar torneo ${t.slug}: ${del.error.message}`)
      for (const r of rondas) {
        const d = await admin.from('rondas_libres').delete().eq('id', r)
        if (d.error) log(`[sim-lb] borrar ronda ${r}: ${d.error.message}`)
      }
    }
    await admin.from('tournament_drafts').delete().eq('owner_id', org.id)
  }
  // Invitados sin cuenta de la simulación: rondas/players huérfanos los borra la cascada del torneo.
  for (const u of mias) {
    const d = await admin.auth.admin.deleteUser(u.id)
    if (d.error) log(`[sim-lb] borrar usuario ${u.email}: ${d.error.message}`)
  }
}

/**
 * Tarjetas prediseñadas del Ryder (gross hoyo a hoyo, 1-9; 'gana-a'/'gana-b' = hoyo concedido). Escenarios:
 * M1 Capitanes (vale 2) llega al último hoyo · M2 termina antes (4&3 o más) · M3 empate AS (mitad del valor) ·
 * M4 hoyo concedido y termina 4&3 (sale con M3, que sigue hasta el 9) · M5 corrección de un hoyo anterior (se tipea mal y se corrige) · M6 anotador sin señal 3 hoyos.
 */
export const TARJETAS_RYDER: Record<string, { junior: Array<number | 'gana-a' | 'gana-b'>; senior: Array<number | 'gana-a' | 'gana-b'>; correccion?: { hoyo: number; mal: number } }> = {
  M1: { junior: [4, 4, 3, 5, 4, 3, 4, 4, 4], senior: [4, 5, 3, 5, 5, 3, 4, 4, 5] },
  M2: { junior: [3, 3, 2, 4, 4, 3, 4, 4, 5], senior: [5, 5, 4, 6, 4, 3, 5, 5, 6] },
  M3: { junior: [5, 4, 4, 6, 4, 3, 5, 4, 6], senior: [5, 5, 4, 6, 5, 3, 5, 4, 6] },
  M4: { junior: [4, 'gana-b', 3, 5, 4, 3, 4, 4, 5], senior: [5, 'gana-b', 3, 6, 5, 3, 5, 5, 6] },
  M5: { junior: [6, 5, 4, 7, 5, 4, 6, 5, 7], senior: [4, 4, 3, 5, 4, 3, 4, 4, 5], correccion: { hoyo: 2, mal: 9 } },
  M6: { junior: [5, 5, 4, 6, 5, 4, 5, 5, 6], senior: [6, 6, 4, 7, 6, 4, 6, 6, 7] },
}

/** Tarjetas del Padre-Hijo (gross de la pareja, hoyos 10-18). P3 y P4 empatan en neto para probar el desempate. */
export const TARJETAS_PH: Record<string, number[]> = {
  P1: [4, 3, 4, 4, 3, 4, 4, 5, 5], P2: [4, 3, 4, 4, 3, 4, 4, 5, 5], P3: [5, 3, 4, 5, 3, 4, 4, 5, 5],
  P4: [4, 3, 4, 4, 3, 4, 5, 5, 6], P5: [5, 4, 4, 4, 3, 5, 4, 5, 5], P6: [5, 4, 5, 5, 3, 4, 5, 6, 5],
  P7: [5, 4, 5, 5, 4, 5, 5, 6, 6], P8: [6, 4, 5, 5, 4, 5, 5, 6, 6],
}
