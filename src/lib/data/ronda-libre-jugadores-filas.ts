// src/lib/data/ronda-libre-jugadores-filas.ts
//
// Las filas de `ronda_libre_jugadores` de una ronda libre: forma del jugador que manda el cliente, la cuenta sugerida
// de un rival y la fila que se graba. Vivían dentro de POST /api/ronda-libre/create; se sacaron para que la edición
// del Skins antes del primer golpe (PUT /api/ronda-libre/[codigo]/skins/jugadores) grabe EXACTAMENTE lo mismo
// («un concepto, una fuente», 26-nov-2026). Sin cambio de conducta.

import { z } from 'zod'
import type { SupabaseClient } from '@supabase/supabase-js'
import { HANDICAP_INDEX_MAX, HANDICAP_INDEX_MIN, MENSAJE_INDICE_FUERA_DE_RANGO, tieneUnDecimalComoMaximo } from '@/golf/handicap-index-range'
import { captureError } from '@/lib/error-tracking'
import { esTeeRojo, sinTeesParaElGenero, teeHeredadoPara } from '@/golf/courses/tee-solo-damas'
import { teesDeLosRecorridos } from '@/golf/courses/tees-de-recorridos'
import type { FormatoJuego } from '@/golf/core/rules'
import { juegaConHcp, problemaDelNetoSinTee } from '@/golf/ronda-libre/neto-sin-tee'
import { teeAlCrear } from '@/golf/ronda-libre/tee-del-jugador'
import type { ProblemaDeLaRonda } from '@/golf/ronda-libre/validar-nueva-ronda'
import { generosDePerfiles, perfilesQueExisten } from './perfiles-existentes'

/** Un jugador tal como lo manda el asistente de la ronda (crear y editar el Skins). */
export const jugadorDeRondaSchema = z.object({
  nombre: z.string().min(1).max(100),
  // Lo ignora el servidor: el creador entra con su sesión y los rivales con null (#581).
  user_id: z.string().uuid().nullable(),
  // Cuenta que el creador eligió para un rival. Se graba en `perfil_sugerido_id`,
  // que no da ningún poder sobre la ronda (ver `filasDeJugadores`).
  perfil_sugerido_id: z.string().uuid().nullable().optional(),
  handicap: z.number().min(HANDICAP_INDEX_MIN, MENSAJE_INDICE_FUERA_DE_RANGO).max(HANDICAP_INDEX_MAX, MENSAJE_INDICE_FUERA_DE_RANGO).nullable(),
  tees: z.string().max(50).nullable(),
  is_guest: z.boolean().optional(),
  telefono_invitado: z.string().max(30).optional(),
  nombre_invitado: z.string().max(100).optional(),
  // «HCP a mano» (solo esta ronda): el HCP escrito y el índice propio del jugador. Nada del juego los lee (juega con
  // `handicap`); repetir, las sugerencias y el tope WHS sí (`indiceFueraDeLaRonda`). Sin rango propio: en la pantalla
  // un HCP que no existe con el tee no produce índice; el servidor no los cruza, y la marca solo decide qué índice sale
  // de la ronda (lo que juega es `handicap`, validado arriba).
  hcp_a_mano: z.number().int().nullable().optional(),
  // Dato auxiliar: un índice propio inválido (fuera de rango o con dos decimales) se guarda como «no tenía», nunca
  // impide crear la ronda (antes del HCP a mano, ese índice no viajaba).
  indice_propio: z.number().min(HANDICAP_INDEX_MIN).max(HANDICAP_INDEX_MAX).refine(tieneUnDecimalComoMaximo).nullable().optional().catch(null),
})

export type JugadorDeRonda = z.infer<typeof jugadorDeRondaSchema>

/**
 * Cuenta elegida para un rival, o null. El creador (posición 0) entra con su
 * sesión y un invitado no tiene cuenta: en esos casos se ignora lo que mande el
 * cliente. Una fila con datos de invitado (teléfono o nombre de invitado, que se
 * graban si son no vacíos) tampoco la lleva aunque `is_guest` venga en false: la
 * sugerencia nunca convive con datos de contacto de un invitado.
 */
export function perfilSugerido(j: JugadorDeRonda, i: number): string | null {
  if (i === 0 || j.is_guest || j.telefono_invitado || j.nombre_invitado) return null
  return j.perfil_sugerido_id ?? null
}

export interface FilaDeJugadorDeRonda {
  id?: string
  ronda_id: string
  nombre: string
  user_id: string | null
  perfil_sugerido_id?: string
  scores: Record<string, never>
  handicap: number | null
  tees: string
  is_guest: boolean
  telefono_invitado: string | null
  nombre_invitado: string | null
  hcp_a_mano?: number
  indice_propio?: number | null
}

/**
 * Las filas que se graban, en el orden del pedido. `jugadorIds[i]` (Timba y Skins) es el id que `reglas_juego` ya le
 * asignó a la posición i. `perfilesValidos`: cuentas sugeridas que existen (null = no se pudo verificar: se graba sin
 * la sugerencia).
 */
export function filasDeJugadores(input: {
  jugadores: readonly JugadorDeRonda[]
  rondaId: string
  creadorId: string
  jugadorIds?: readonly string[]
  perfilesValidos: ReadonlySet<string> | null
  teesDeLaRonda: string
}): FilaDeJugadorDeRonda[] {
  return input.jugadores.map((j, i) => {
    const perfil = perfilSugerido(j, i)
    return {
      ...(input.jugadorIds ? { id: input.jugadorIds[i] } : {}),
      ronda_id: input.rondaId,
      nombre: j.nombre.trim(),
      // Sólo el creador entra con cuenta. El creador NO puede escribir el
      // user_id de un rival: eso le metía la ronda (y sus avisos push, el
      // permiso de anotar, su historial y su índice) a cualquier usuario sin su
      // permiso (#581).
      user_id: i === 0 ? input.creadorId : null,
      // La cuenta que el creador eligió para el rival va aparte y sin poderes:
      // ninguna policy, función, push ni historial lee esta columna
      // (perfil-sugerido-sin-poderes / -lectores en src/__tests__). Sólo se manda
      // cuando hay una, así una ronda sin rivales con cuenta no la nombra.
      ...(perfil && input.perfilesValidos?.has(perfil) ? { perfil_sugerido_id: perfil } : {}),
      scores: {},
      handicap: j.handicap,
      tees: j.tees || input.teesDeLaRonda,
      is_guest: j.is_guest || false,
      telefono_invitado: j.telefono_invitado || null,
      nombre_invitado: j.nombre_invitado || null,
      // Solo con HCP a mano: una ronda sin él no nombra las columnas (y se crea igual en una base sin la migración).
      ...(j.hcp_a_mano != null ? { hcp_a_mano: j.hcp_a_mano, indice_propio: j.indice_propio ?? null } : {}),
    }
  })
}

/**
 * La cuenta elegida para un rival tiene que existir: un id inventado rompería
 * la FK en el INSERT (500 con la ronda a medio crear). Si la base no responde
 * se graba sin la sugerencia (`validos: null`) — es una referencia para aprender
 * del uso, no puede ser el motivo de que el grupo no pueda empezar a jugar.
 */
export async function verificarPerfilesSugeridos(
  jugadores: readonly JugadorDeRonda[],
  ctx: { userId: string; context: string },
): Promise<{ ok: true; validos: ReadonlySet<string> | null } | { ok: false; error: string }> {
  const pedidos = jugadores.map(perfilSugerido).filter((id): id is string => !!id)
  const validos = pedidos.length === 0
    ? new Set<string>()
    : await perfilesQueExisten(pedidos).catch((err) => {
        void captureError(err, { context: ctx.context, userId: ctx.userId, level: 'warning' })
        return null
      })
  const inexistente = validos && jugadores.find((j, i) => {
    const id = perfilSugerido(j, i)
    return !!id && !validos.has(id)
  })
  if (inexistente) {
    return { ok: false, error: `No encontramos la cuenta de ${inexistente.nombre.trim()}. Vuelve a buscar su cuenta o elige «Invitado».` }
  }
  return { ok: true, validos }
}

interface QuienesSon {
  creadorId: string; perfilesValidos: ReadonlySet<string> | null; teesDeLaRonda: string; context: string
  cuentasGuardadas?: ReadonlyMap<number, string>
}

/**
 * La cuenta de quien juega en esa posición, o null (invitado). Solo para saber su género: si no se pudo verificar qué cuentas
 * existen, se usa igual la que dice el pedido (una que no existe no tiene género que leer).
 */
function cuentaDe(ctx: QuienesSon, j: JugadorDeRonda, i: number): string | null {
  if (i === 0) return ctx.creadorId
  const guardada = ctx.cuentasGuardadas?.get(i)
  if (guardada) return guardada
  const id = perfilSugerido(j, i)
  return id && (ctx.perfilesValidos?.has(id) ?? true) ? id : null
}

/**
 * El tee de la ronda lo HEREDA quien no eligió uno propio (`filasDeJugadores`). El rojo es solo de damas
 * (`tee-solo-damas.ts`): un varón conocido —el creador o un rival con cuenta verificada— sin tee propio no lo hereda,
 * elige el suyo. Devuelve el error para un 400 (como el gate de inicio del torneo) o ok.
 *
 * Solo se lee el género si hace falta (tee de la ronda que no sirve a un varón y alguien sin tee propio). Sin género
 * conocido (invitado, perfil sin género, lectura que falla) no se adivina: hereda como siempre.
 *
 * `cuentasGuardadas` (editar un Skins): la cuenta de cada jugador que YA estaba en la ronda, por posición en el pedido,
 * leída de la base (`user_id` o `perfil_sugerido_id` de su fila). El pedido no la trae para los que ya estaban.
 */
export async function verificarTeesDeLaRonda(jugadores: readonly JugadorDeRonda[], ctx: QuienesSon): Promise<{ ok: true } | { ok: false; error: string }> {
  if (teeHeredadoPara(ctx.teesDeLaRonda, 'M') != null) return { ok: true }
  const sinTeePropio = jugadores
    .map((j, i) => ({ j, cuenta: j.tees ? null : cuentaDe(ctx, j, i) }))
    .filter((x): x is { j: JugadorDeRonda; cuenta: string } => x.cuenta != null)
  if (sinTeePropio.length === 0) return { ok: true }
  let generos: Map<string, string | null>
  try {
    generos = await generosDePerfiles(sinTeePropio.map(x => x.cuenta))
  } catch (err) {
    void captureError(err, { context: ctx.context, userId: ctx.creadorId, level: 'warning' })
    return { ok: true }
  }
  const sinTee = sinTeePropio.filter(x => teeAlCrear(x.j.tees, ctx.teesDeLaRonda, generos.get(x.cuenta) ?? null) == null)
  if (sinTee.length === 0) return { ok: true }
  const nombres = sinTee.map(x => x.j.nombre.trim()).join(', ')
  return { ok: false, error: `Elige el tee de ${nombres}: el rojo es solo de damas.` }
}

/** Lo que se espera antes de repetir una lectura caída: una inmediata suele caer en el mismo corte. */
export const ESPERA_DEL_REINTENTO_MS = 300

/** Una lectura que, si falla, se repite una vez. */
export async function conUnReintento<T>(leer: () => Promise<T>): Promise<T> {
  return leer().catch(async () => {
    await new Promise(r => setTimeout(r, ESPERA_DEL_REINTENTO_MS))
    return leer()
  })
}

/**
 * En NETO, el mismo freno que la pantalla (`problemaDelNetoSinTee`): un varón conocido en una carta que solo publica el Rojo
 * de damas no tiene hándicap de cancha. Los géneros se leen solo si la carta es de esas, y la carta, solo si hay a quién frenar.
 * Una lectura caída se repite una vez. Si tampoco se puede NO se crea (503, «intenta de nuevo»): dejarla pasar calcularía el neto
 * de ese varón con un rating que no es el suyo, y con dos lecturas seguidas caídas tampoco se iba a poder grabar la ronda.
 * Lo mismo con quien tiene una cuenta guardada que no se pudo leer (`cuentasSinLeer`, editar un Skins): no es un invitado.
 */
export async function verificarNetoConTee(
  supabase: SupabaseClient,
  jugadores: readonly JugadorDeRonda[],
  ctx: QuienesSon & { formato: FormatoJuego; courseId: string | null; recorridos: string[] | null; yaCreada?: boolean; cuentasSinLeer?: ReadonlySet<number> },
): Promise<(ProblemaDeLaRonda & { status: 400 | 503 }) | null> {
  const { courseId } = ctx
  const candidatos = jugadores.map(j => ({
    nombre: j.nombre, tees: j.tees || ctx.teesDeLaRonda, conHandicap: juegaConHcp(ctx.formato, { indice: j.handicap, hcpAMano: j.hcp_a_mano }),
  }))
  const sinSuRating = (j: (typeof candidatos)[number]) => j.conHandicap && !esTeeRojo(j.tees)
  if (!courseId || !candidatos.some(sinSuRating)) return null
  const leerTees = async () => {
    const { data, error } = await supabase.from('course_tees').select('nombre').eq('course_id', courseId)
    if (error) throw error
    return teesDeLosRecorridos((data ?? []) as { nombre: string }[], ctx.recorridos ?? [])
  }
  try {
    const tees = await conUnReintento(leerTees)
    if (!sinTeesParaElGenero(tees, 'M')) return null
    if (candidatos.some((j, i) => ctx.cuentasSinLeer?.has(i) && sinSuRating(j))) throw new Error('cuentas guardadas sin leer')
    const cuentas = jugadores.map((j, i) => cuentaDe(ctx, j, i))
    const generos = await conUnReintento(() => generosDePerfiles(cuentas.filter((c): c is string => c != null)))
    const problema = problemaDelNetoSinTee(tees, candidatos.map((j, i) => ({ ...j, genero: generos.get(cuentas[i] ?? '') ?? null })), ctx.yaCreada)
    return problema && { ...problema, status: 400 }
  } catch (err) {
    void captureError(err, { context: ctx.context, userId: ctx.creadorId, level: 'warning' })
    return { titulo: 'Sin conexión', detalle: 'No pudimos leer la cancha. Intenta de nuevo.', status: 503 }
  }
}
