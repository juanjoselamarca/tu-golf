import type { SupabaseClient } from '@supabase/supabase-js'
import { calcularCPI, type ResultadoCPI, type RondaCPI } from '@/golf/stats/cpi'
import { fetchRondasIndice } from '@/lib/data/rondas-indice'
import { captureError } from '@/lib/error-tracking'

export interface Profile {
  id: string
  name: string
  indice: number | null
  avatar_url: string | null
  indice_golfers: number | null
  indice_golfers_updated_at: string | null
  nivel: number | null
  nivel_updated_at: string | null
  nivel_expires_at: string | null
  /** Plan del usuario. Lo muestra la fila "Mi plan"; `null` = sin valor en la base → free. */
  subscription_tier: string | null
}

// Fuente ÚNICA de la lista de columnas del perfil. La importan también los hooks
// client-side que re-fetchean el profile (evita que dos copias se desincronicen).
export const PROFILE_COLS =
  'id, name, indice, avatar_url, indice_golfers, indice_golfers_updated_at, nivel, nivel_updated_at, nivel_expires_at, subscription_tier'

export type { ResultadoCPI }

/**
 * Estado de vinculación con FedeGolf. Lo resuelve el server component del perfil
 * (RSC) y lo pasa a la UI para pintar el estado correcto sin round-trip client.
 * `vinculado` refleja que existe una fila activa en fedegolf_credentials del
 * usuario. La UI cliente lo mantiene en sync tras vincular/desvincular.
 */
export interface FedegolfStatus {
  vinculado: boolean
  /**
   * FedeGolf rechazó la clave guardada (activo=false: el usuario la cambió en
   * fedegolf.cl). El índice sigue al día (es público por RUT); las tarjetas no
   * hasta que reconecte. Se muestra como "no vinculado" con copy de reconexión.
   */
  requiereReconexion: boolean
  ultimoIndice: number | null
  ultimoSync: string | null
  /**
   * Desde cuándo FedeGolf responde "sin índice vigente" para el RUT (null = vigente).
   * El índice mostrado es entonces el último conocido: no se rotula "Oficial USGA".
   */
  sinIndiceDesde: string | null
}

export const FEDEGOLF_SIN_VINCULO: FedegolfStatus = {
  vinculado: false, requiereReconexion: false, ultimoIndice: null, ultimoSync: null, sinIndiceDesde: null,
}

/** El vínculo FedeGolf y cuándo se trajeron sus tarjetas por última vez. */
export interface VinculoFedegolf {
  status: FedegolfStatus
  /** `fedegolf_credentials.ultimo_sync_tarjetas`: la frescura de «Tus tarjetas oficiales». */
  ultimoSyncTarjetas: string | null
}

/**
 * Lee el vínculo FedeGolf del usuario. Un error de la base se PROPAGA (error ≠ "no
 * vinculado"): Mi Golf lo muestra como error del bloque. `fetchFedegolfStatus` es la
 * versión que degrada a "no vinculado" para /perfil.
 */
export async function leerVinculoFedegolf(supabase: SupabaseClient, userId: string): Promise<VinculoFedegolf> {
  const { data, error } = await supabase
    .from('fedegolf_credentials')
    .select('ultimo_indice, ultimo_sync, activo, sin_indice_desde, ultimo_sync_tarjetas')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  if (!data) return { status: FEDEGOLF_SIN_VINCULO, ultimoSyncTarjetas: null }
  return { status: statusDeLaFila(data), ultimoSyncTarjetas: data.ultimo_sync_tarjetas ?? null }
}

export async function fetchFedegolfStatus(supabase: SupabaseClient, userId: string): Promise<FedegolfStatus> {
  const { data, error } = await supabase
    .from('fedegolf_credentials')
    .select('ultimo_indice, ultimo_sync, activo, sin_indice_desde')
    .eq('user_id', userId)
    .maybeSingle()

  // Fail-safe: si la query falla (DB/RLS), tratamos como "no vinculado" para no
  // romper el perfil, pero NO perdemos la señal — la reportamos.
  if (error) {
    captureError(error, { context: 'fetchFedegolfStatus', meta: { userId } })
    return FEDEGOLF_SIN_VINCULO
  }
  if (!data) return FEDEGOLF_SIN_VINCULO
  return statusDeLaFila(data)
}

type FilaFedegolf = {
  ultimo_indice: number | null
  ultimo_sync: string | null
  activo: boolean | null
  sin_indice_desde: string | null
}

/** Fila de fedegolf_credentials → FedegolfStatus: la única traducción de sus columnas. */
function statusDeLaFila(data: FilaFedegolf): FedegolfStatus {
  // Clave rechazada: la fila conserva lo último sabido (al reconectar, la UI parte
  // de los mismos valores que la base, ver estadoTrasVincular).
  const activo = data.activo !== false
  return {
    vinculado: activo,
    requiereReconexion: !activo,
    ultimoIndice: data.ultimo_indice ?? null,
    ultimoSync: data.ultimo_sync ?? null,
    sinIndiceDesde: data.sin_indice_desde ?? null,
  }
}

/** Lo que devuelve POST /api/fedegolf/vincular al vincular OK. */
export interface ResultadoVinculoFedegolf {
  indice: number | null
  /** FedeGolf no tiene índice vigente para el RUT. */
  sinIndice: boolean
  /** FedeGolf respondió la consulta del índice (si no, no hubo sincronización). */
  sincronizado: boolean
}

/**
 * Estado tras vincular, espejo de lo que dejó la base: sin índice nuevo se
 * conserva el último conocido, la marca de "sin índice vigente" mantiene su
 * desde, y sin respuesta de FedeGolf no hay sincronización (el upsert de las
 * credenciales deja ultimo_sync en null, así el próximo sync no espera el cooldown).
 */
export function estadoTrasVincular(s: FedegolfStatus, r: ResultadoVinculoFedegolf, ahora: string): FedegolfStatus {
  return {
    vinculado: true,
    requiereReconexion: false,
    ultimoIndice: r.indice ?? s.ultimoIndice,
    ultimoSync: r.sincronizado ? ahora : null,
    sinIndiceDesde: r.sinIndice ? (s.sinIndiceDesde ?? ahora) : null,
  }
}

export async function fetchProfile(supabase: SupabaseClient, userId: string): Promise<Profile | null> {
  const { data, error } = await supabase.from('profiles').select(PROFILE_COLS).eq('id', userId).single()
  if (error || !data) return null
  return data as Profile
}

/** Guarda nombre e índice federado del perfil. Devuelve las columnas actualizadas, o null si falló. */
export async function actualizarNombreEIndice(
  supabase: SupabaseClient,
  userId: string,
  cambios: { name: string; indice: number | null },
): Promise<Pick<Profile, 'id' | 'name' | 'indice' | 'avatar_url'> | null> {
  const { data, error } = await supabase
    .from('profiles')
    .update(cambios)
    .eq('id', userId)
    .select('id, name, indice, avatar_url')
    .single()
  if (error) captureError(error, { context: 'actualizarNombreEIndice', meta: { userId } })
  return (data as Pick<Profile, 'id' | 'name' | 'indice' | 'avatar_url'> | null) ?? null
}

/** Guarda solo el índice federado (onboarding). Devuelve false si el UPDATE falló. */
export async function actualizarIndice(supabase: SupabaseClient, userId: string, indice: number | null): Promise<boolean> {
  const { error } = await supabase.from('profiles').update({ indice }).eq('id', userId)
  if (error) captureError(error, { context: 'actualizarIndice', meta: { userId } })
  return !error
}

export async function countTournaments(supabase: SupabaseClient, userId: string): Promise<number> {
  const { count } = await supabase.from('players').select('id', { count: 'exact', head: true }).eq('user_id', userId)
  return count ?? 0
}

/**
 * FUENTE ÚNICA de las rondas que lee el CPI. La usan /perfil (`fetchCpi`),
 * /api/cpi, /coach y el caché que escribe import-confirm, así que las cuatro
 * superficies muestran el mismo número. Son las rondas que promedia el índice
 * (`fetchRondasIndice`), en su orden. El diferencial es el persistido (el del índice,
 * con el tope WHS 3.1, #545). `null` si la lectura falla.
 */
export async function fetchRondasCPI(supabase: SupabaseClient, userId: string): Promise<RondaCPI[] | null> {
  const rondas = await fetchRondasIndice(supabase, userId)
  return rondas ? rondas.map(r => ({ played_at: r.played_at, diferencial: r.diferencial })) : null
}

// CPI calculado server-side: misma lógica que /api/cpi pero SIN round-trip HTTP
// ni re-auth. Retorna el ResultadoCPI canónico, o null si la query falla (la UI
// cae a "sin CPI" sin romper la página).
export async function fetchCpi(supabase: SupabaseClient, userId: string): Promise<ResultadoCPI | null> {
  const rondas = await fetchRondasCPI(supabase, userId)
  return rondas ? calcularCPI(rondas) : null
}

/**
 * Género del perfil ('M'/'F' o lo que haya), para elegir entre las fichas VARONES/DAMAS de una cancha. No es fatal:
 * si la lectura falla se reporta y devuelve null, y el matcher cae a VARONES (misma regla que sin género).
 */
export async function leerGeneroDelPerfil(
  supabase: SupabaseClient,
  userId: string,
  /**
   * `senal`: la del plazo del que llama: una lectura que falla porque se abortó no se reporta (ya lo reporta él).
   * `lanzarSiFalla`: una lectura fallida LANZA en vez de devolver null («no pude leer» ≠ «no tiene género», #1236).
   */
  { senal, lanzarSiFalla = false }: { senal?: AbortSignal; lanzarSiFalla?: boolean } = {},
): Promise<string | null> {
  const { data, error } = await supabase.from('profiles').select('genero').eq('id', userId).maybeSingle()
  if (error) {
    if (!senal?.aborted) await captureError(error, { context: 'leerGeneroDelPerfil', level: 'warning', userId })
    if (lanzarSiFalla) throw new Error('no se pudo leer el género del perfil')
    return null
  }
  return (data as { genero?: string | null } | null)?.genero ?? null
}
