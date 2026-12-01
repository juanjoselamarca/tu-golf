// «Cambiar anotador» de la tarjeta de un grupo, desde el panel del organizador. El organizador elige entre los
// jugadores del grupo con cuenta y él mismo («Tomar la tarjeta»: desde ahí anota o corrige). La RPC
// (`cambiarAnotadorDeGrupo`) recibe el anotador que el panel tenía a la vista: si otro cambio llegó antes, contesta
// 'cambio', el panel se recarga y la hoja lo dice.

import { useCallback, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { cambiarAnotadorDeGrupo } from '@/lib/data/tournaments/cambiar-anotador'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { isTeamFormat } from '@/golf/formats'

/** Copy cuando otro cambio de anotador llegó antes que el de este panel. */
export const MENSAJE_OTRO_CAMBIO = 'Otro cambio llegó antes. Revisa quién anota ahora.'

/**
 * Quién anota la tarjeta, como lo ve el organizador (la fila del panel y la hoja). Sale de la tarjeta
 * (`admin_mode` + `admin_user_id`), no del grupo. Por equipos sin anotador fijo: null (entra quien creó la ronda).
 */
export function quienAnota(
  t: Pick<TarjetaDeGrupo, 'adminMode' | 'anotador' | 'formatoJuego'>,
  userId: string | null,
): string | null {
  if (t.adminMode && t.anotador) return t.anotador.userId === userId ? 'Anotas tú' : `Anota ${t.anotador.nombre ?? 'otra persona'}`
  return isTeamFormat(t.formatoJuego) ? null : 'Anota cada jugador'
}

export interface OpcionDeAnotador {
  userId: string
  /** «Yo» para el organizador; el nombre del jugador para el resto. */
  nombre: string
  esYo: boolean
  /** Ya anota la tarjeta: no se puede elegir. */
  anotaAhora: boolean
}

/**
 * A quiénes se les puede pasar la tarjeta: primero el organizador («Tomar la tarjeta»), después los jugadores del grupo
 * con cuenta (sin repetir al organizador si juega en el grupo). Sin sesión, nadie.
 */
export function opcionesDeAnotador(
  tarjeta: Pick<TarjetaDeGrupo, 'cuentas' | 'anotador'>,
  userId: string | null,
): OpcionDeAnotador[] {
  if (!userId) return []
  const vigente = tarjeta.anotador?.userId ?? null
  return [
    { userId, nombre: 'Yo', esYo: true, anotaAhora: vigente === userId },
    ...tarjeta.cuentas
      .filter((c) => c.userId !== userId)
      .map((c) => ({ userId: c.userId, nombre: c.nombre, esYo: false, anotaAhora: vigente === c.userId })),
  ]
}

export type EnvioCambioDeAnotador =
  | { estado: 'listo' }
  | { estado: 'enviando' }
  /** `mensaje` va dentro de la hoja (sin franjas). */
  | { estado: 'aviso'; mensaje: string }

export interface UseCambiarAnotadorArgs {
  /** Las tarjetas que el panel muestra (la hoja lee siempre la versión vigente de la suya). */
  tarjetas: TarjetaDeGrupo[]
  /** La tarjeta cambió de anotador: el panel la actualiza sin recargar. */
  onCambiado: (grupoId: string, anotadorUserId: string) => void
  /** Lo que el panel ve quedó viejo (otro cambio, tarjeta cerrada): recargar sin tapar la lista. */
  onDesactualizado: () => void
}

export interface UseCambiarAnotadorReturn {
  /** La tarjeta de la hoja abierta; null = hoja cerrada (o el grupo ya no está). */
  tarjeta: TarjetaDeGrupo | null
  elegido: string | null
  envio: EnvioCambioDeAnotador
  abrir: (grupoId: string) => void
  cerrar: () => void
  elegir: (userId: string) => void
  confirmar: () => Promise<void>
}

export function useCambiarAnotador({ tarjetas, onCambiado, onDesactualizado }: UseCambiarAnotadorArgs): UseCambiarAnotadorReturn {
  const [grupoId, setGrupoId] = useState<string | null>(null)
  const [elegido, setElegido] = useState<string | null>(null)
  const [envio, setEnvio] = useState<EnvioCambioDeAnotador>({ estado: 'listo' })
  // Un doble toque con guante no manda dos cambios (el segundo volvería como 'cambio').
  const enVuelo = useRef(false)

  const tarjeta = grupoId ? tarjetas.find((t) => t.grupoId === grupoId) ?? null : null

  const abrir = useCallback((id: string) => {
    setGrupoId(id)
    setElegido(null)
    setEnvio({ estado: 'listo' })
  }, [])

  const cerrar = useCallback(() => {
    setGrupoId(null)
    setElegido(null)
    setEnvio({ estado: 'listo' })
  }, [])

  const elegir = useCallback((userId: string) => {
    setElegido(userId)
    setEnvio((e) => (e.estado === 'enviando' ? e : { estado: 'listo' }))
  }, [])

  const confirmar = useCallback(async () => {
    if (!tarjeta || !elegido || enVuelo.current) return
    if (elegido === (tarjeta.anotador?.userId ?? null)) return
    enVuelo.current = true
    setEnvio({ estado: 'enviando' })
    const grupo = tarjeta.grupoId
    try {
      const r = await cambiarAnotadorDeGrupo(createClient(), grupo, elegido, tarjeta.anotador?.userId ?? null)
      if (r.estado === 'ok') {
        onCambiado(grupo, r.anotador)
        setGrupoId((g) => (g === grupo ? null : g))
        setElegido(null)
        setEnvio({ estado: 'listo' })
        return
      }
      // Sin señal se conserva la elección: reintentar es un toque (si el primero sí entró, la RPC lo dice con 'cambio'
      // y el vigente igual al pedido, que cuenta como ok).
      if (r.estado === 'cambio' || r.motivo !== 'sin_respuesta') setElegido(null)
      if (r.estado === 'cambio') {
        setEnvio({ estado: 'aviso', mensaje: MENSAJE_OTRO_CAMBIO })
        onDesactualizado()
        return
      }
      setEnvio({ estado: 'aviso', mensaje: r.mensaje })
      // Cerrada, demo o el grupo ya no está: lo que el panel muestra quedó viejo (el botón tiene que irse).
      if (r.motivo === 'cerrada' || r.motivo === 'demo' || r.motivo === 'no_existe') onDesactualizado()
    } finally {
      enVuelo.current = false
    }
  }, [tarjeta, elegido, onCambiado, onDesactualizado])

  return { tarjeta, elegido, envio, abrir, cerrar, elegir, confirmar }
}
