/**
 * Estado del vínculo con FedeGolf para la UI — FUENTE ÚNICA.
 *
 * `FedegolfStatus` (lib/data/perfil.ts) trae 4 campos sueltos y cada pantalla los
 * combinaba a su manera. Aquí se resuelven una vez, con precedencia fija:
 *   requiere_reconexion > sin_indice_vigente > vinculado_sin_tarjetas > vinculado.
 * "sincronizando" es un estado transitorio del cliente (mientras corre el sync), no de la base.
 */
import type { FedegolfStatus } from '@/lib/data/perfil'
import { hoyEnChile } from '@/lib/fecha-chile'
import { diasHastaFecha } from '@/golf/tournament-live-status'
import { formatDate } from '@/lib/format'

export type EstadoFedegolf =
  | { estado: 'no_vinculado' }
  /**
   * FedeGolf rechazó la clave guardada: hay que reconectar. Conserva lo último sabido,
   * incluido `sinIndiceDesde` si el último sync ya decía "sin índice vigente".
   */
  | { estado: 'requiere_reconexion'; ultimoIndice: number | null; ultimoSync: string | null; sinIndiceDesde: string | null }
  /** FedeGolf responde "sin índice vigente": el número es el último conocido, no el oficial de hoy. */
  | { estado: 'sin_indice_vigente'; ultimoIndice: number | null; desde: string }
  | { estado: 'vinculado_sin_tarjetas'; indice: number | null; ultimoSync: string | null }
  | { estado: 'vinculado'; indice: number | null; ultimoSync: string | null }

/**
 * @param tarjetas cantidad de tarjetas FedeGolf guardadas; null si no se pudo leer (error ≠
 *   vacío: sin dato no se afirma "sin tarjetas").
 */
export function estadoFedegolf(status: FedegolfStatus, tarjetas: number | null): EstadoFedegolf {
  if (status.requiereReconexion) {
    return {
      estado: 'requiere_reconexion',
      ultimoIndice: status.ultimoIndice,
      ultimoSync: status.ultimoSync,
      sinIndiceDesde: status.sinIndiceDesde ?? null,
    }
  }
  if (!status.vinculado) return { estado: 'no_vinculado' }
  if (status.sinIndiceDesde != null) {
    return { estado: 'sin_indice_vigente', ultimoIndice: status.ultimoIndice, desde: status.sinIndiceDesde }
  }
  if (tarjetas === 0) return { estado: 'vinculado_sin_tarjetas', indice: status.ultimoIndice, ultimoSync: status.ultimoSync }
  return { estado: 'vinculado', indice: status.ultimoIndice, ultimoSync: status.ultimoSync }
}

/**
 * El índice FedeGolf VIGENTE (el que puede decidir algo, p. ej. la categoría): el último
 * conocido aunque haya que reconectar, salvo que FedeGolf ya haya dicho "sin índice vigente"
 * (`sin_indice_vigente`, o `requiere_reconexion` con `sinIndiceDesde`). Un índice no vigente
 * se puede MOSTRAR como último conocido, pero no define nada. null sin vínculo o sin número.
 */
export function indiceFedegolfVigente(e: EstadoFedegolf): number | null {
  switch (e.estado) {
    case 'no_vinculado':
    case 'sin_indice_vigente': return null
    case 'requiere_reconexion': return e.sinIndiceDesde ? null : e.ultimoIndice
    default: return e.indice
  }
}

/** Fecha calendario de Chile (AAAA-MM-DD) de un instante ISO; null si no es válido. */
function diaEnChile(iso: string): string | null {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : hoyEnChile(d)
}

/** FedeGolf no informa un índice vigente para el jugador: el texto corto de todas las pantallas. */
export const TEXTO_SIN_INDICE_VIGENTE = 'Sin índice vigente'

/**
 * Frescura del índice en días calendario de Chile: «Actualizado hoy», «Actualizado ayer»,
 * «Actualizado hace N días» o «Actualizado el 3 dic» (una semana o más).
 * Con `sinIndiceDesde` NUNCA dice «hoy»: el índice mostrado es viejo aunque el sync sea de
 * hoy, así que se dice desde cuándo no hay índice vigente. null si no hay fecha.
 */
export function textoActualizado(
  ultimoSync: string | null | undefined,
  ahora: Date,
  sinIndiceDesde?: string | null,
): string | null {
  if (sinIndiceDesde) {
    const dia = diaEnChile(sinIndiceDesde)
    return dia ? `${TEXTO_SIN_INDICE_VIGENTE} desde el ${formatDate(new Date(`${dia}T12:00:00`), 'dia-mes')}` : TEXTO_SIN_INDICE_VIGENTE
  }
  if (!ultimoSync) return null
  const dia = diaEnChile(ultimoSync)
  if (!dia) return null
  const hace = -(diasHastaFecha(dia, ahora) ?? 0)
  if (hace <= 0) return 'Actualizado hoy'
  if (hace === 1) return 'Actualizado ayer'
  if (hace < 7) return `Actualizado hace ${hace} días`
  return `Actualizado el ${formatDate(new Date(`${dia}T12:00:00`), 'dia-mes')}`
}
