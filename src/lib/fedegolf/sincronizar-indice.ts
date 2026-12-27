/**
 * Sync del índice oficial de UN usuario contra fedegolf.cl. Lo usan la ruta
 * /api/fedegolf/sync-indice (al abrir la app / botón "Actualizar") y el cron
 * diario /api/cron/fedegolf-indices: una sola lógica de comparar y persistir.
 *
 * El índice necesita la sesión del socio (desde el 18-dic-2026 FedeGolf ya no lo
 * entrega sin login). Con la clave rechazada (activo=false) → 'requiere_reconexion':
 * no se consulta, porque reintentar cada día una clave mala puede bloquearle la
 * cuenta. Si la consulta falla, se confirma la clave y, si FedeGolf la rechaza, se
 * marca igual que en sync-tarjetas.
 *
 * FedeGolf caído, lento o respondiendo raro → 'degradado': se devuelve el último
 * índice conocido, no se persiste nada y se reintenta más tarde.
 *
 * FedeGolf responde bien pero el RUT no tiene índice vigente → 'sin_indice': NO
 * es una falla (no cuenta en la alarma del cron ni se loguea). Se sella el
 * cooldown y se conserva el último índice conocido: FedeGolf no es la única
 * fuente del índice del perfil.
 */
import type { FedegolfIndice } from './types'
import { esFedegolfError, type FedegolfErrorKind } from './http'
import { fedegolfRechazaLaClave } from './clave-rechazada'
import { SYNC_INDICE_COOLDOWN_MS } from './sync-cooldown'

/** Respuesta canónica de "sin cuenta vinculada" (la ruta la emite, useFedegolfRefresh la reconoce). */
export const MENSAJE_NO_VINCULADO = 'No hay cuenta FedeGolf vinculada'

export interface CredencialesFedegolf {
  rut_encrypted: string
  password_encrypted: string
  /** false = FedeGolf rechazó la clave guardada: hay que reconectar. */
  activo: boolean
  ultimo_sync: string | null
  ultimo_indice: number | null
  /** Desde cuándo FedeGolf responde "sin índice vigente" para el RUT. null = vigente. */
  sin_indice_desde: string | null
}

export interface DepsSyncIndice {
  leerCredenciales: () => Promise<CredencialesFedegolf | null>
  /**
   * Freno de reintentos contra fedegolf.cl. Un `degradado` no sella el cooldown
   * (no hubo sync real), así que sin esto un corte de FedeGolf haría que cada
   * usuario vinculado le pegue en cada navegación.
   */
  puedeConsultarFedegolf: () => Promise<boolean>
  decrypt: (valor: string) => string
  getIndice: (rut: string, password: string) => Promise<FedegolfIndice>
  /** Login JSON: lanza FedegolfError('credenciales') solo si FedeGolf rechazó la clave. */
  verificarClave: (rut: string, password: string) => Promise<unknown>
  /** activo=false SOLO si la clave guardada sigue siendo `passwordEncrypted` (pudo re-vincular mientras tanto). */
  marcarClaveRechazada: (passwordEncrypted: string) => Promise<void>
  /**
   * Compare-and-set: persiste ultimo_sync/ultimo_indice (y profiles.indice) SOLO
   * si `ultimo_indice` sigue siendo `anterior`. Devuelve si escribió. Así el cron
   * y el usuario sincronizando a la vez no registran el mismo cambio dos veces.
   */
  guardarSync: (indice: number, anterior: number | null) => Promise<boolean>
  /** Inserta el índice nuevo en indice_historial. */
  registrarIndice: (indice: number) => Promise<void>
  /**
   * Sella ultimo_sync SIN tocar ultimo_indice (FedeGolf respondió "sin índice") y
   * marca sin_indice_desde (`desde` si ya estaba marcado, si no ahora).
   */
  sellarSinIndice: (desde: string | null) => Promise<void>
  reportar: (err: unknown, paso: string) => void
  ahora: () => number
}

export interface OpcionesSyncIndice {
  /** El cron: ignora el cooldown de 24 h y el freno de reintentos. */
  forzar?: boolean
}

type ConVinculo = { reconectar: boolean }

export type ResultadoSyncIndice =
  | { estado: 'no_vinculado' }
  /** sinIndice: el último sync encontró a FedeGolf sin índice vigente (el valor es el último conocido). */
  | ({ estado: 'cacheado'; indice: number | null; sinIndice: boolean } & ConVinculo)
  /** La clave ya estaba rechazada: no se consultó a FedeGolf. */
  | { estado: 'requiere_reconexion'; indice: number | null; reconectar: true }
  | ({ estado: 'sin_indice'; indice: number | null } & ConVinculo)
  | ({ estado: 'degradado'; indice: number | null; motivo: FedegolfErrorKind | 'credenciales_almacenadas' } & ConVinculo)
  | ({ estado: 'sincronizado'; indice: number; indiceAnterior: number | null; cambio: boolean } & ConVinculo)

/**
 * ¿`nuevo` es un índice distinto del último conocido? Predicado ÚNICO de "cambió
 * el índice" (sync, cron y vincular): decide si se registra historial y se avisa.
 */
export function esCambioDeIndice(nuevo: number | null, anterior: number | null): nuevo is number {
  return nuevo !== null && nuevo !== anterior
}

function motivoDe(err: unknown): FedegolfErrorKind {
  return esFedegolfError(err) ? err.kind : 'respuesta_inesperada'
}

export async function sincronizarIndice(
  deps: DepsSyncIndice,
  { forzar = false }: OpcionesSyncIndice = {},
): Promise<ResultadoSyncIndice> {
  const creds = await deps.leerCredenciales()
  if (!creds) return { estado: 'no_vinculado' }

  const reconectar = !creds.activo
  const cacheado = creds.ultimo_indice
  if (!forzar) {
    if (creds.ultimo_sync && deps.ahora() - new Date(creds.ultimo_sync).getTime() < SYNC_INDICE_COOLDOWN_MS) {
      return { estado: 'cacheado', indice: cacheado, sinIndice: creds.sin_indice_desde !== null, reconectar }
    }
  }
  if (!creds.activo) return { estado: 'requiere_reconexion', indice: cacheado, reconectar: true }
  if (!forzar) {
    // Freno activo = FedeGolf falló hace poco: es degradado, no "ya está actualizado".
    if (!(await deps.puedeConsultarFedegolf())) {
      return { estado: 'degradado', indice: cacheado, motivo: 'no_disponible', reconectar }
    }
  }

  let rut: string
  let password: string
  try {
    rut = deps.decrypt(creds.rut_encrypted)
    password = deps.decrypt(creds.password_encrypted)
  } catch (err) {
    deps.reportar(err, 'decrypt_credenciales')
    return { estado: 'degradado', indice: cacheado, motivo: 'credenciales_almacenadas', reconectar }
  }

  let indice: number | null
  try {
    indice = (await deps.getIndice(rut, password)).indice
  } catch (err) {
    // Caído no se confirma: no hay a quién preguntarle.
    if (motivoDe(err) !== 'no_disponible' && await fedegolfRechazaLaClave(deps.verificarClave, rut, password)) {
      await deps.marcarClaveRechazada(creds.password_encrypted)
      return { estado: 'degradado', indice: cacheado, motivo: 'credenciales', reconectar: true }
    }
    deps.reportar(err, 'get_indice')
    return { estado: 'degradado', indice: cacheado, motivo: motivoDe(err), reconectar }
  }

  // FedeGolf dice "sin índice" (vacío o su marcador 100.0; un formato raro ya
  // lanzó arriba): no se pisa el último índice conocido con null.
  if (indice === null) {
    await deps.sellarSinIndice(creds.sin_indice_desde)
    return { estado: 'sin_indice', indice: cacheado, reconectar }
  }

  const escribio = await deps.guardarSync(indice, cacheado)
  // Si otro proceso ya lo escribió (carrera cron/usuario), el cambio es suyo:
  // acá no se registra ni se avisa de nuevo.
  const cambio = escribio && esCambioDeIndice(indice, cacheado)
  if (cambio) await deps.registrarIndice(indice)
  return { estado: 'sincronizado', indice, indiceAnterior: cacheado, cambio, reconectar }
}
