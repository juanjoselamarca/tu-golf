import { useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { useToast } from '@/hooks/useToast'
import { useConfirmModal } from '@/hooks/useConfirmModal'
import { captureError } from '@/lib/error-tracking'
import { torneoAceptaScores } from '@/golf/tournament-status'
import type { Category, Player } from '../types'

const SIN_CONEXION = 'Sin conexión. Revisa la señal e intenta de nuevo.'

/** Rechazo del servidor (respuesta no-ok): su mensaje se muestra tal cual. Lo distingue de un fallo de red. */
class RechazoDelServidor extends Error {}

/**
 * Cambiar la categoría de un inscrito desde la tabla del panel. En una copa (LB Open) la categoría es el lado
 * (Junior/Senior) y quien se inscribió por link llega sin ella.
 *
 * - Optimista: la tabla cambia al tiro y, si el servidor no la guarda, vuelve a la de antes con un aviso.
 * - Varios jugadores en paralelo (asignar los lados de 40 inscritos seguidos): solo se bloquea el que está guardando.
 * - En juego pide confirmar: la categoría puede definir el tee del jugador y con él sus golpes.
 * - El tee que el servidor soltó al cambiar de equipo (`teeVuelveASugerido`) o el que le fijó en juego para no dejarlo
 *   sin tee (`teeFijado`) se corrige en el estado local: no hay nada que recargar.
 */
export function useCategoriaDeInscrito({ slug, categories, setPlayers, tournamentStatus }: {
  slug: string
  categories: Category[]
  setPlayers: Dispatch<SetStateAction<Player[]>>
  tournamentStatus?: string
}) {
  const { showError, showWarning } = useToast()
  const { confirm, modalProps } = useConfirmModal()
  const enVuelo = useRef(new Set<string>())
  const [guardandoIds, setGuardandoIds] = useState<ReadonlySet<string>>(new Set())

  const marcar = (playerId: string, guardando: boolean) => {
    if (guardando) enVuelo.current.add(playerId)
    else enVuelo.current.delete(playerId)
    setGuardandoIds(new Set(enVuelo.current))
  }

  const ponerCategoria = (playerId: string, categoryId: string | null) => {
    const cat = categoryId ? categories.find((c) => c.id === categoryId) ?? null : null
    setPlayers((ps) => ps.map((p) => (p.id === playerId
      ? { ...p, category_id: categoryId, categories: cat ? { name: cat.name, default_tee_color: cat.default_tee_color ?? null, gender: cat.gender ?? null } : null }
      : p)))
  }

  const cambiarCategoria = async (player: Player, categoryId: string | null) => {
    const antes = player.category_id ?? null
    if (antes === categoryId || enVuelo.current.has(player.id)) return
    if (torneoAceptaScores(tournamentStatus)) {
      const ok = await confirm({
        title: 'El torneo está en juego',
        description: 'Cambiar la categoría puede cambiarle el tee y, con él, los golpes que recibe. ¿Cambiarla igual?',
        confirmText: 'Cambiar',
        variant: 'warning',
      })
      if (!ok) return
    }
    marcar(player.id, true)
    ponerCategoria(player.id, categoryId)
    const enviar = async () => {
      let res: Response
      try {
        res = await fetch(`/api/torneos/${encodeURIComponent(slug)}/players/${player.id}/categoria`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ category_id: categoryId }),
        })
      } catch (err) {
        // `fetch` solo lanza por red (Chrome «Failed to fetch», Safari «Load failed», Firefox «NetworkError…»).
        throw new Error(SIN_CONEXION, { cause: err })
      }
      const body = (await res.json().catch(() => ({}))) as { error?: string; tablaDeSi?: string; teeVuelveASugerido?: boolean; teeFijado?: string }
      if (!res.ok) throw new RechazoDelServidor(body.error || 'No se pudo guardar la categoría. Intenta de nuevo.')
      // Su tee confirmado era el que le sugería el equipo anterior: el servidor lo dejó en null y vuelve a sugerido.
      if (body.teeVuelveASugerido) setPlayers((ps) => ps.map((p) => (p.id === player.id ? { ...p, tee_id: null } : p)))
      // En juego, el equipo nuevo lo dejaba sin tee: el servidor le fijó el que venía jugando (queda confirmado).
      if (body.teeFijado) setPlayers((ps) => ps.map((p) => (p.id === player.id ? { ...p, tee_id: body.teeFijado! } : p)))
      return body.tablaDeSi === 'pendiente'
    }
    try {
      // Tarjeta sin ajustar: la categoría ya quedó, y reenviar la misma vuelve a alinear el tee. Un reintento
      // automático, sin dejar al jugador sin lado entre medio.
      let pendiente = await enviar()
      if (pendiente) pendiente = await enviar().catch(() => true)
      if (pendiente) {
        showWarning(
          'Categoría guardada, falta su tarjeta',
          'No se alcanzó a ajustar su tee. Revisa la señal y vuelve a elegirle la categoría.',
        )
      }
    } catch (err) {
      ponerCategoria(player.id, antes)
      const mensaje = err instanceof RechazoDelServidor ? err.message : SIN_CONEXION
      void captureError(err, { context: 'organizador-jugadores.categoria', level: 'warning', meta: { playerId: player.id } })
      showError('No se guardó la categoría', mensaje)
    } finally {
      marcar(player.id, false)
    }
  }

  return { cambiarCategoria, guardandoIds, confirmModalProps: modalProps }
}
