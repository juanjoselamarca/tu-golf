import type { SupabaseClient } from '@supabase/supabase-js'
import { CLAVE, DOMINIO, PREFIJO_EMAIL } from '../base'
import { ch9, hoyosConGolpe, match, puntosCopa, SI_DAMAS, SI_VARONES, TEES, type ResultadoMatch } from '../oraculo'
import type { Jugador } from '../datos'

/**
 * «Día difícil» del Ryder del LB Open: un torneo chico (4 matches en 2 salidas) con los casos de cancha que la simulación
 * principal no cubre. Todo lo suyo lleva prefijos PROPIOS (`SIM LB DD`, `sim-lb-dd-`): su limpieza no toca lo de la
 * simulación principal (que queda en la base para revisar su evidencia).
 */
export const PREFIJO_DD = 'SIM LB DD'
export const PREFIJO_EMAIL_DD = `${PREFIJO_EMAIL}dd-`
export const emailDD = (clave: string) => `${PREFIJO_EMAIL_DD}${clave}@${DOMINIO}`
export const ORGANIZADOR_DD = { clave: 'org', nombre: 'Juanjo DD Organizador', email: emailDD('org') }

const j = (clave: string, nombre: string, genero: 'M' | 'F', indice: number, tee: Jugador['tee']): Jugador =>
  ({ clave, nombre, genero, indice, tee, cuenta: true })

/** Primeros nombres distintos entre sí: la tarjeta de cada uno se busca por su primer nombre. */
export const JUGADORES_DD: Jugador[] = [
  j('dj1', 'Tomás DD Mixto', 'M', 4.0, 'blanco'), // anotador de la salida 1
  j('dj2', 'Benja DD Retiro', 'M', 10.0, 'blanco'),
  j('dj3', 'Lucas DD Empate', 'M', 6.0, 'blanco'), // anotador de la salida 2
  j('dj4', 'Nico DD Carrera', 'M', 8.0, 'blanco'),
  // La dama del match mixto: 12.0 desde rojo DAMAS (CH 9h = 8) contra un varón 4.0 desde blanco (CH 9h = 2): 6 golpes.
  j('ds1', 'Carla DD Dama', 'F', 12.0, 'rojo'),
  j('ds2', 'Pedro DD Senior', 'M', 10.0, 'blanco'),
  j('ds3', 'Andrés DD Senior', 'M', 6.0, 'blanco'),
  j('ds4', 'Felipe DD Senior', 'M', 8.0, 'blanco'),
]
export const jugadorDD = (clave: string) => JUGADORES_DD.find((x) => x.clave === clave)!
export const primerNombreDD = (clave: string) => jugadorDD(clave).nombre.split(' ')[0]

export type MatchDD = { id: string; grupo: string; junior: string; senior: string; anotador: string; hora: string; salida: 1 | 2 }
export const MATCHES_DD: MatchDD[] = [
  { id: 'M1', grupo: 'Match 1', junior: 'dj1', senior: 'ds1', anotador: 'dj1', hora: '08:00', salida: 1 }, // mixto, 6 golpes
  { id: 'M2', grupo: 'Match 2', junior: 'dj2', senior: 'ds2', anotador: 'dj1', hora: '08:00', salida: 1 }, // WD tras el 3
  { id: 'M3', grupo: 'Match 3', junior: 'dj3', senior: 'ds3', anotador: 'dj3', hora: '08:10', salida: 2 }, // se corrige tras finalizar
  { id: 'M4', grupo: 'Match 4', junior: 'dj4', senior: 'ds4', anotador: 'dj3', hora: '08:10', salida: 2 }, // carrera y doble toque
]
export const matchDD = (id: string) => MATCHES_DD.find((m) => m.id === id)!

type Golpe = number | 'gana-a' | 'gana-b'
/**
 * Tarjetas (gross 1-9; 'gana-b' = el senior gana el hoyo dado). Resultados con las reglas del oráculo:
 *  M1 mixto: Junior 1 UP con la tabla DAMAS de Carla (con la de VARONES sería 2 UP: el hoyo 1 lo discrimina).
 *  M2 WD: Benja se retira tras el 3 (iba 1 arriba); Pedro gana dados el 4 al 7 → Senior 3&2.
 *  M3: Senior 1 UP (hoyo 9: 6 contra 5). La corrección del comité deja el 9 en 5 → AS.
 *  M4: Junior 4&3 (hoyo 4 = 6: la carrera toca «par 5» y el anotador lo deja en 6; si el golpe apartado se reenvía al
 *  finalizar, la base queda en 5 y se ve).
 * Copa inicial: Junior 2 – Senior 2 (empatada). Tras corregir M3: Junior 2,5 – Senior 1,5.
 */
export const TARJETAS_DD: Record<string, { junior: Golpe[]; senior: Golpe[] }> = {
  M1: { junior: [4, 4, 3, 5, 3, 3, 4, 5, 5], senior: [5, 5, 4, 5, 5, 3, 5, 5, 7] },
  M2: { junior: [4, 4, 3, 'gana-b', 'gana-b', 'gana-b', 'gana-b', 'gana-b', 'gana-b'], senior: [5, 4, 3, 'gana-b', 'gana-b', 'gana-b', 'gana-b', 'gana-b', 'gana-b'] },
  M3: { junior: [4, 5, 4, 5, 4, 3, 4, 4, 6], senior: [4, 5, 4, 5, 4, 3, 4, 4, 5] },
  M4: { junior: [4, 4, 3, 6, 4, 3, 4, 4, 5], senior: [5, 5, 4, 6, 5, 3, 5, 5, 6] },
}
/** Hoyo que corrige el comité en M3 después de finalizar, y el número bueno. */
export const CORRECCION_M3 = { hoyo: 9, mal: 6, bien: 5 }
/** Hoyo tras el cual se retira Benja (M2). */
export const RETIRO_M2_TRAS = 3

const H = [1, 2, 3, 4, 5, 6, 7, 8, 9]

export type EsperadoDD = { id: string; ch: [number, number]; golpesEn: Map<number, number>; recibe: 'junior' | 'senior' | null; r: ResultadoMatch; ganadorLado: 'Junior' | 'Senior' | null }
/** Oráculo del día difícil (solo oraculo.ts, nada de src/). `corregido`: con M3 ya corregido por el comité. */
export function esperadoDD(corregido = false, tablaDelQueRecibe = true) {
  const matches: EsperadoDD[] = MATCHES_DD.map((m) => {
    const ja = jugadorDD(m.junior), jb = jugadorDD(m.senior)
    const ca = ch9(ja.indice!, TEES[ja.tee], 'front'), cb = ch9(jb.indice!, TEES[jb.tee], 'front')
    const quien = ca === cb ? null : ca > cb ? ja : jb
    const si = quien && tablaDelQueRecibe && quien.genero === 'F' ? SI_DAMAS : SI_VARONES
    const g = hoyosConGolpe(Math.abs(ca - cb), H, si)
    const t = TARJETAS_DD[m.id]
    const junior = corregido && m.id === 'M3' ? t.junior.map((x, k) => (k + 1 === CORRECCION_M3.hoyo ? CORRECCION_M3.bien : x)) : t.junior
    const r = match(junior, t.senior, ca > cb ? g : new Map(), cb > ca ? g : new Map(), H)
    return { id: m.id, ch: [ca, cb], golpesEn: g, recibe: quien === ja ? 'junior' : quien === jb ? 'senior' : null, r, ganadorLado: r.ganador === 'A' ? 'Junior' : r.ganador === 'B' ? 'Senior' : null }
  })
  const copa = puntosCopa(matches.map((x) => ({ r: x.r, valor: 1 })))
  return { matches, copa: { junior: copa.A, senior: copa.B } }
}

/** Crea las cuentas del día difícil (organizador Pro). Devuelve clave → user id. */
export async function crearCuentasDD(admin: SupabaseClient): Promise<Record<string, string>> {
  const ids: Record<string, string> = {}
  const cuentas = [
    { clave: 'org', nombre: ORGANIZADOR_DD.nombre, indice: 12.0, genero: 'M', pro: true },
    ...JUGADORES_DD.map((x) => ({ clave: x.clave, nombre: x.nombre, indice: x.indice, genero: x.genero, pro: false })),
  ]
  for (const c of cuentas) {
    const { data, error } = await admin.auth.admin.createUser({ email: emailDD(c.clave), password: CLAVE, email_confirm: true, user_metadata: { name: c.nombre } })
    if (error) throw new Error(`[sim-lb-dd] createUser ${c.clave}: ${error.message}`)
    ids[c.clave] = data.user.id
    const { error: e2 } = await admin.from('profiles').upsert({
      id: data.user.id, email: emailDD(c.clave), name: c.nombre, role: 'player', indice: c.indice, genero: c.genero,
      ...(c.pro ? { subscription_tier: 'pro' } : {}),
    }, { onConflict: 'id' })
    if (e2) throw new Error(`[sim-lb-dd] profile ${c.clave}: ${e2.message}`)
  }
  return ids
}

/** Borra SOLO lo del día difícil: torneos «SIM LB DD…» de su organizador y las cuentas `sim-lb-dd-…`. Idempotente. */
export async function limpiarDD(admin: SupabaseClient, log: (s: string) => void): Promise<void> {
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const mias = (users?.users ?? []).filter((u) => !!u.email && u.email.startsWith(PREFIJO_EMAIL_DD) && u.email.endsWith(`@${DOMINIO}`))
  const org = mias.find((u) => u.email === ORGANIZADOR_DD.email)
  if (org) {
    const { data: ts } = await admin.from('tournaments').select('id, slug, name').eq('organizer_id', org.id)
    for (const t of ts ?? []) {
      if (!String(t.name).startsWith(PREFIJO_DD)) { log(`[sim-lb-dd] NO borro ${t.slug}: no lleva el prefijo`); continue }
      const { data: gs } = await admin.from('tournament_groups').select('ronda_libre_id').eq('tournament_id', t.id)
      const rondas = (gs ?? []).map((g) => g.ronda_libre_id).filter(Boolean) as string[]
      await admin.from('torneos_dos_formatos').delete().or(`torneo_primero.eq.${t.id},torneo_segundo.eq.${t.id}`)
      await admin.from('tournament_groups').update({ ronda_libre_id: null }).eq('tournament_id', t.id)
      const del = await admin.from('tournaments').delete().eq('id', t.id)
      if (del.error) log(`[sim-lb-dd] borrar torneo ${t.slug}: ${del.error.message}`)
      for (const r of rondas) await admin.from('rondas_libres').delete().eq('id', r)
    }
    await admin.from('tournament_drafts').delete().eq('owner_id', org.id)
  }
  for (const u of mias) {
    const d = await admin.auth.admin.deleteUser(u.id)
    if (d.error) log(`[sim-lb-dd] borrar usuario ${u.email}: ${d.error.message}`)
  }
}
