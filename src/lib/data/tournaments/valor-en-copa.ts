// src/lib/data/tournaments/valor-en-copa.ts
//
// Valor por match de la copa (decisión 01-dic-2026): cada grupo de un torneo que se juega como copa es un match que
// vale 1, 2 o 3 puntos (`tournament_groups.valor_en_copa`) y puede llevar la marca «Capitanes»
// (`tournament_groups.es_capitanes`). Las reglas viven en el motor puro (`@/golf/formats/copa-match-play`); acá solo
// se leen y escriben las columnas.
//
// Migración 20261205100000: mientras no esté aplicada, leer cae a «todo vale 1» (las columnas no están: 42703, o anon
// sin su GRANT: 42501) y escribir responde `sin_columnas` (la ruta, 503). Los valores quedan fijos cuando algún match
// tiene un hoyo anotado: lo dice `copa_valores_bloqueados` (fuente única en SQL, también la usa el trigger
// `copa_valores_guard`, que rechaza el UPDATE con HINT `copa_valores_bloqueados`).

import type { SupabaseClient } from '@supabase/supabase-js'
import { VALOR_DE_MATCH_POR_DEFECTO, valorDeMatch, type ValorDeMatch } from '@/golf/formats/copa-match-play'
import { captureError } from '@/lib/error-tracking'
import { esFuncionInexistente } from '@/lib/data/funcion-inexistente'

type Cliente = Pick<SupabaseClient, 'from'>

export interface ValorDelMatch {
  valor: ValorDeMatch
  capitanes: boolean
}

export interface MatchConValor extends ValorDelMatch {
  id: string
  nombre: string
}


/**
 * FUENTE ÚNICA: ¿el error dice «las columnas del valor en copa no están» (migración sin aplicar: 42703 en un SELECT,
 * PGRST204 en un UPDATE; o el anónimo sin su GRANT: 42501)? Entonces todo vale 1, como antes.
 */
export function esSinColumnasDeValorEnCopa(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code ?? ''
  return code === '42703' || code === 'PGRST204' || code === '42501'
}

/**
 * Tolera el error «sin columnas» (todo vale 1). La columna ausente (42703/PGRST204) es esperable mientras la migración
 * espera aprobación; un 42501 NO: con la migración aplicada es un GRANT perdido y se reporta, no se calla.
 */
// Un GRANT perdido no se arregla solo: basta un aviso por proceso (la lectura corre en el polling de la copa).
let sinPermisoReportado = false

function toleraSinColumnas(error: unknown, contexto: string, torneoId: string): boolean {
  if (!esSinColumnasDeValorEnCopa(error)) return false
  if ((error as { code?: string }).code === '42501' && !sinPermisoReportado) {
    sinPermisoReportado = true
    void captureError(error, { context: `valor-en-copa.${contexto}.sin-permiso`, meta: { torneoId } })
  }
  return true
}

/** ¿El error es el rechazo del trigger `copa_valores_guard` (la copa ya empezó)? */
export function esCopaBloqueada(error: unknown): boolean {
  const e = error as { code?: string; hint?: string } | null
  return e?.code === 'P0001' && e?.hint === 'copa_valores_bloqueados'
}

interface FilaDelGrupo {
  id: string
  name?: string | null
  valor_en_copa?: number | null
  es_capitanes?: boolean | null
}

const valorDeFila = (fila: FilaDelGrupo): ValorDelMatch => ({ valor: valorDeMatch(fila.valor_en_copa), capitanes: fila.es_capitanes === true })

/**
 * El valor de cada match (grupo) del torneo. Sin las columnas, un mapa vacío (todo vale 1). Otro error LANZA, igual que
 * el resto de la copa: un marcador con el valor equivocado sería un resultado incorrecto.
 */
export async function leerValoresDeLaCopa(supabase: Cliente, torneoId: string): Promise<Map<string, ValorDelMatch>> {
  const { data, error } = await supabase
    .from('tournament_groups')
    .select('id, valor_en_copa, es_capitanes')
    .eq('tournament_id', torneoId)
  if (error) {
    if (toleraSinColumnas(error, 'leer-valores', torneoId)) return new Map()
    throw error
  }
  return new Map(((data ?? []) as FilaDelGrupo[]).map((fila) => [fila.id, valorDeFila(fila)]))
}

/**
 * Los matches del torneo con su valor, en el orden de los grupos, para el panel del organizador. `disponible: false` =
 * la migración no está aplicada (se muestran a 1 y no se pueden cambiar).
 */
export async function leerMatchesConValor(
  supabase: Cliente,
  torneoId: string,
): Promise<{ matches: MatchConValor[]; disponible: boolean }> {
  const conValor = await supabase
    .from('tournament_groups')
    .select('id, name, valor_en_copa, es_capitanes')
    .eq('tournament_id', torneoId)
    .order('sort_order')
    .order('id')
  if (!conValor.error) {
    return { matches: ((conValor.data ?? []) as FilaDelGrupo[]).map((f) => ({ id: f.id, nombre: f.name ?? '', ...valorDeFila(f) })), disponible: true }
  }
  if (!toleraSinColumnas(conValor.error, 'leer-matches', torneoId)) throw conValor.error
  const { data, error } = await supabase.from('tournament_groups').select('id, name').eq('tournament_id', torneoId).order('sort_order').order('id')
  if (error) throw error
  return { matches: ((data ?? []) as FilaDelGrupo[]).map((f) => ({ id: f.id, nombre: f.name ?? '', valor: VALOR_DE_MATCH_POR_DEFECTO, capitanes: false })), disponible: false }
}

/**
 * ¿Los valores de la copa ya quedaron fijos (algún match con un hoyo anotado)? `null` = la función no existe todavía
 * (migración sin aplicar). Con el cliente de servicio: la función no está abierta a los clientes.
 */
export async function copaValoresBloqueados(admin: Pick<SupabaseClient, 'rpc'>, torneoId: string): Promise<boolean | null> {
  const { data, error } = await admin.rpc('copa_valores_bloqueados', { p_tournament_id: torneoId })
  if (error) {
    if (esFuncionInexistente(error)) return null
    throw error
  }
  return data === true
}

/** Un cambio del organizador: el valor y la marca de un match, o volver todo a 1 sin marca. */
export type CambioDeValorEnCopa =
  | { tipo: 'match'; grupoId: string; valor: ValorDeMatch; capitanes: boolean }
  | { tipo: 'restablecer' }

export type ResultadoDeValorEnCopa =
  | { ok: true }
  | { ok: false; motivo: 'sin_columnas' | 'bloqueado' | 'no_encontrado' }

/**
 * Escribe un cambio con el cliente del organizador (la RLS «Organizer manage tournament_groups» lo limita a sus
 * torneos). Restablecer es UN UPDATE: o vuelven todos a 1, o ninguno. Otro error LANZA.
 */
export async function escribirValorEnCopa(
  supabase: Cliente,
  torneoId: string,
  cambio: CambioDeValorEnCopa,
): Promise<ResultadoDeValorEnCopa> {
  const base = supabase.from('tournament_groups')
  const { data, error } = cambio.tipo === 'restablecer'
    ? await base.update({ valor_en_copa: VALOR_DE_MATCH_POR_DEFECTO, es_capitanes: false }).eq('tournament_id', torneoId).select('id')
    : await base
      .update({ valor_en_copa: cambio.valor, es_capitanes: cambio.capitanes })
      .eq('id', cambio.grupoId)
      .eq('tournament_id', torneoId)
      .select('id')
  if (error) {
    if (toleraSinColumnas(error, 'escribir', torneoId)) return { ok: false, motivo: 'sin_columnas' }
    if (esCopaBloqueada(error)) return { ok: false, motivo: 'bloqueado' }
    throw error
  }
  if (cambio.tipo === 'match' && (data ?? []).length === 0) return { ok: false, motivo: 'no_encontrado' }
  return { ok: true }
}

/** Lo que responde la ruta a cada rechazo (copy para el organizador). */
export const MENSAJE_VALOR_EN_COPA = {
  sin_columnas: 'El puntaje personalizado todavía no está disponible. Intenta en unos minutos.',
  bloqueado: 'La copa ya empezó: el puntaje quedó fijo.',
  no_encontrado: 'Ese match ya no existe. Recarga la página.',
} as const
