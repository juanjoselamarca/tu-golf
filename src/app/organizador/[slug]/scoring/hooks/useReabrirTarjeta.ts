// «Reabrir» una tarjeta finalizada desde el panel del organizador, con el torneo en juego: para corregir un hoyo mal
// anotado sin cerrar y reabrir el torneo entero (que reabre TODAS las tarjetas). La hoja confirma antes; tras reabrir,
// la tarjeta vuelve a ofrecer «Cambiar anotador» → «Tomar la tarjeta» → Anotar → corregir → Finalizar.

import { useCallback, useRef, useState } from 'react'
import { pedirReabrirTarjeta } from '@/lib/data/tournaments/reabrir-tarjeta'
import type { TarjetaDeGrupo } from '@/lib/data/tournaments/tarjetas-de-grupo'
import { addToast } from '@/hooks/useToast'

/** Título del aviso (toast) cuando el pedido falla con la hoja ya cerrada. */
export function tituloReaperturaFallida(nombreDelGrupo: string): string {
  return `No se reabrió ${nombreDelGrupo}`
}

export type EnvioReabrir =
  | { estado: 'listo' }
  | { estado: 'enviando' }
  /** `mensaje` va dentro de la hoja (sin franjas); el botón «Reabrir» queda para reintentar. */
  | { estado: 'error'; mensaje: string }

export interface UseReabrirTarjetaArgs {
  tournamentId: string | null
  /** Las tarjetas que el panel muestra (la hoja lee siempre la versión vigente de la suya). */
  tarjetas: TarjetaDeGrupo[]
  /** La tarjeta quedó en curso: el panel la pinta abierta sin esperar la recarga. */
  onReabierta: (grupoId: string) => void
  /** Releer sin tapar la lista (tras reabrir, o si no se sabe si entró). */
  onDesactualizado: () => void
}

export interface UseReabrirTarjetaReturn {
  /** La tarjeta de la hoja abierta; null = hoja cerrada (o el grupo ya no está). */
  tarjeta: TarjetaDeGrupo | null
  envio: EnvioReabrir
  abrir: (grupoId: string) => void
  cerrar: () => void
  confirmar: () => Promise<void>
}

export function useReabrirTarjeta({ tournamentId, tarjetas, onReabierta, onDesactualizado }: UseReabrirTarjetaArgs): UseReabrirTarjetaReturn {
  const [grupoId, setGrupoId] = useState<string | null>(null)
  const [envio, setEnvio] = useState<EnvioReabrir>({ estado: 'listo' })
  // El grupo de la hoja abierta, al día aunque la respuesta llegue con otro render.
  const abierto = useRef<string | null>(null)
  // Un pedido a la vez: el doble toque con guante no manda dos.
  const enVuelo = useRef<string | null>(null)

  const tarjeta = grupoId ? tarjetas.find((t) => t.grupoId === grupoId) ?? null : null

  const abrir = useCallback((id: string) => {
    abierto.current = id
    setGrupoId(id)
    setEnvio(enVuelo.current === id ? { estado: 'enviando' } : { estado: 'listo' })
  }, [])

  const cerrar = useCallback(() => {
    abierto.current = null
    setGrupoId(null)
    setEnvio({ estado: 'listo' })
  }, [])

  const confirmar = useCallback(async () => {
    if (!tarjeta || !tournamentId || enVuelo.current) return
    const grupo = tarjeta.grupoId
    enVuelo.current = grupo
    setEnvio({ estado: 'enviando' })
    try {
      const r = await pedirReabrirTarjeta(tournamentId, grupo)
      const esLaHoja = abierto.current === grupo
      if (r.estado === 'ok') {
        onReabierta(grupo)
        onDesactualizado()
        if (esLaHoja) cerrar()
        return
      }
      // Sin respuesta pudo haber entrado: la recarga muestra cómo quedó.
      if (r.sinRespuesta) onDesactualizado()
      if (!esLaHoja) {
        addToast({ type: 'error', title: tituloReaperturaFallida(tarjeta.nombre), message: r.mensaje, duration: 8000 })
        return
      }
      setEnvio({ estado: 'error', mensaje: r.mensaje })
    } finally {
      enVuelo.current = null
    }
  }, [tarjeta, tournamentId, onReabierta, onDesactualizado, cerrar])

  return { tarjeta, envio, abrir, cerrar, confirmar }
}
