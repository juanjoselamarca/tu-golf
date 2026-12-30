import { useEffect, useRef, useState } from 'react'
import { createClient } from '@/lib/supabase'
import { useToast } from '@/hooks/useToast'
import { useConfirmModal } from '@/hooks/useConfirmModal'
import { captureError } from '@/lib/error-tracking'
import { listInscritosDelPanel } from '@/lib/data/tournaments/players'
import { MENSAJE_LLAVE_DESARMADA } from '@/lib/data/tournaments/llave-errores'
import { nombreDelInscrito } from '@/lib/data/tournaments/motivo-para-no-iniciar'
import { jugadorFueraDelTorneo } from '@/golf/tournament-status'
import type { Category, Player, Tournament } from '../types'
import type { Profile } from './useProfileSearch'
import { useContextoDelPanel } from './contextoDelPanel'
import type { LineaDeLaLista, LineaFallida, ResultadoDeInscribir } from './listaPegada'
import { toastDelRetiro, type ToastDelRetiro } from './retiroEnLaLlave'
import type { EfectoDelRetiroEnLaLlave } from '@/golf/torneo/llave'

/** Largo máximo del motivo de un DQ (queda en `players.status_reason`). */
const MOTIVO_DQ_MAX = 200

/** Lo que responde /api/game al retirar o descalificar (`llave`: solo en un torneo con llave en juego). */
type RespuestaDelRetiro = { error?: string; llave?: EfectoDelRetiroEnLaLlave }

interface UsePlayersArgs {
  tournament: Tournament & { codigo?: string | null }
  categories: Category[]
  initialPlayers: Player[]
}

/**
 * Estado + operaciones sobre los jugadores del torneo (inscribir / retirar /
 * descalificar). Extraído verbatim de JugadoresPanel — sin cambio de
 * comportamiento. `inscribirPlayer` recibe el perfil/categoría seleccionados
 * desde el componente (que los obtiene de useProfileSearch) para mantener el
 * orquestador delgado.
 */
export function usePlayers({ tournament, categories, initialPlayers }: UsePlayersArgs) {
  const { showError, showWarning, showSuccess } = useToast()
  const { confirm, pedirTexto, modalProps } = useConfirmModal()
  const [players, setPlayers] = useState<Player[]>(initialPlayers)
  const [loading, setLoading] = useState(false)

  const panel = useContextoDelPanel()
  const publicarInscritos = panel?.setInscritos
  useEffect(() => { publicarInscritos?.(players.filter((p) => !jugadorFueraDelTorneo(p.status)).map((p) => nombreDelInscrito(p, '')).filter(Boolean)) }, [players, publicarInscritos])

  // Solo cuenta la última lectura pedida: la del montaje no puede pisar una posterior (alta, cambio de tee).
  const lecturaVigente = useRef(0)
  const fetchPlayers = async () => {
    const lectura = ++lecturaVigente.current
    try {
      const lista = await listInscritosDelPanel<Player>(createClient(), tournament.id)
      if (lectura === lecturaVigente.current) setPlayers(lista)
    } catch (err) {
      if (lectura !== lecturaVigente.current) return
      // Antes un error de lectura vaciaba la lista ("0 jugadores"). Se conserva
      // la última lista buena y se avisa.
      void captureError(err, { context: 'organizador-jugadores.listar', level: 'warning', meta: { tournamentId: tournament.id } })
      showError('No se pudo actualizar', 'No pudimos recargar la lista de jugadores. Recarga la página cuando tengas señal.')
    }
  }

  // Al montar se relee siempre. La lista del servidor puede ser vieja: al volver con «atrás» (p. ej. desde la
  // Hoja de salida) el navegador restaura la página guardada, con los inscritos de su primera carga. Juanjo,
  // 07-dic: inscribió 12, fue a la hoja, volvió y el panel mostró «0 inscritos» y no pudo armar los matches.
  useEffect(() => {
    void fetchPlayers()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament.id])

  /**
   * Mapea la respuesta de error del endpoint de inscripción a un toast. El cupo
   * lleno (`tournament_full`) se muestra como warning con la acción de ampliar,
   * no como error rojo — es un límite esperado, no una falla.
   */
  const showEnrollError = (reason: string | undefined, message: string | undefined, quien: string) => {
    if (reason === 'tournament_full') {
      showWarning('Cupo lleno', message || 'El torneo alcanzó su cupo máximo. Amplía el cupo para agregar más.')
    } else if (reason === 'already_registered') {
      showError(`${quien} duplicado`, message || 'Ya está inscrito en el torneo.')
    } else if (reason === 'forbidden') {
      showError('Sin permisos', message || 'No tienes permisos para inscribir. Verifica que eres el organizador.')
    } else {
      showError('Error al inscribir', message || `No pudimos inscribir al ${quien.toLowerCase()}.`)
    }
  }

  /**
   * Pide el alta de UN jugador. `null` = se cortó la conexión, ya avisado: sin respuesta no se sabe si el servidor lo
   * inscribió, así que quien llama relee la lista y el aviso manda a mirarla antes de repetir (antes el botón se soltaba sin decir nada).
   */
  const pedirAlta = async (alta: Record<string, unknown>, nombre: string): Promise<Response | null> => {
    try {
      return await fetch(`/api/torneos/${tournament.slug}/players`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(alta),
      })
    } catch (err) {
      void captureError(err, { context: 'organizador-jugadores.inscribir', level: 'warning', meta: { tournamentId: tournament.id } })
      showError('Sin conexión', `Revisa si ${nombre} ya aparece inscrito antes de reintentar.`)
      return null
    }
  }

  const inscribirPlayer = async (
    selectedProfile: Profile | null,
    /** Tee de salida tocado por el organizador; null = hereda el de su categoría o el del torneo. */
    teeId: string | null,
    selectedCat: string,
    onInscribed: () => void,
  ) => {
    if (!selectedProfile) { showWarning('Jugador requerido', 'Busca y selecciona un jugador primero.'); return }

    setLoading(true)
    // Auto-assign default category if none selected
    const catId = selectedCat || categories[0]?.id || null

    try {
      const res = await pedirAlta({ mode: 'registered', userId: selectedProfile.id, categoryId: catId, teeId: teeId ?? undefined }, selectedProfile.name)
      if (!res) { await fetchPlayers(); return }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        showEnrollError(data?.error, data?.message, 'Jugador')
        return
      }
      onInscribed()
      await fetchPlayers()
      if (data?.teeSinGuardar) {
        showWarning('Jugador inscrito sin su tee', `${selectedProfile.name} quedó inscrito, pero no se guardó su tee. Revísalo.`, { duration: 12_000 })
      } else {
        showSuccess('¡Jugador inscrito!', `${selectedProfile.name} fue agregado al torneo correctamente.`)
      }
    } finally {
      setLoading(false)
    }
  }

  /**
   * Inscribe un INVITADO sin cuenta: una fila en `players` con `user_id = null`
   * y `player_name`. El índice lo tipea el organizador y se guarda en
   * `handicap_at_registration` (`handicapInscrito` la lleva a la tarjeta al iniciar; sin
   * hay perfil → el índice viaja a ronda_libre_jugadores.handicap y el leaderboard
   * calcula el neto). Server-side vía `enrollPlayer` (valida cupo).
   */
  const inscribirGuest = async (
    nombre: string,
    handicapIndex: number | null,
    /** Tee de salida tocado por el organizador; null = hereda el de su categoría o el del torneo. */
    teeId: string | null,
    selectedCat: string,
    onInscribed: () => void,
  ) => {
    const name = nombre.trim()
    if (!name) { showWarning('Nombre requerido', 'Escribe el nombre del invitado.'); return }

    setLoading(true)
    const catId = selectedCat || categories[0]?.id || null

    try {
      const res = await pedirAlta({ mode: 'guest', guestName: name, handicapIndex, categoryId: catId, teeId: teeId ?? undefined }, name)
      if (!res) { await fetchPlayers(); return }
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        showEnrollError(data?.error, data?.message, 'Invitado')
        return
      }
      onInscribed()
      await fetchPlayers()
      if (data?.teeSinGuardar) {
        showWarning('Invitado inscrito sin su tee', `${name} quedó inscrito, pero no se guardó su tee. Revísalo.`, { duration: 12_000 })
      } else {
        showSuccess('¡Invitado inscrito!', `${name} fue agregado al torneo.`)
      }
    } finally {
      setLoading(false)
    }
  }

  /**
   * Saca a un jugador del torneo. `gruposFijos` (ver `@/golf/tournament-status`): con el torneo en juego se
   * marca WD por `/api/game` y se conservan su grupo y sus golpes; antes del inicio se elimina la inscripción.
   * Devuelve `true` solo si se hizo: cancelar el confirm o un error devuelven `false` (#810).
   */
  // En una llave, el retiro además adjudica el match (o lo deja al comité): el toast lo dice (`toastDelRetiro`).
  const nombreDe = (id: string) => nombreDelInscrito(players.find((p) => p.id === id), 'Su rival')
  const avisarRetiro = (t: ToastDelRetiro) => (t.tipo === 'warning' ? showWarning : showSuccess)(t.titulo, t.texto)

  const withdrawPlayer = async (playerId: string, gruposFijos: boolean): Promise<boolean> => {
    const _pl = players.find(p => p.id === playerId)
    const playerName = nombreDelInscrito(_pl, 'este jugador')

    if (gruposFijos) {
      const ok = await confirm({
        title: 'Retirar jugador (WD)',
        description: `¿Retirar a ${playerName}? Sus scores se conservan en el historial.`,
        confirmText: 'Retirar (WD)',
        variant: 'warning',
      })
      if (!ok) return false
      // Marca status='withdrawn' — preserva scores
      let res: Response
      try {
        res = await fetch('/api/game', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'withdraw_player', tournament_id: tournament.id, player_id: playerId }),
        })
      } catch (err) {
        void captureError(err, { context: 'organizador-jugadores.retirar', level: 'error', meta: { playerId } })
        showError('Sin conexión', `Revisa el estado de ${playerName} antes de reintentar.`)
        await fetchPlayers()
        return false
      }
      const data = (await res.json().catch(() => ({}))) as RespuestaDelRetiro
      if (!res.ok) {
        showError('Error', data.error || 'No se pudo retirar al jugador.')
        return false
      }
      avisarRetiro(toastDelRetiro('Jugador retirado (WD)', `${playerName} fue marcado como retirado.`, data.llave, nombreDe))
    } else {
      // Torneo aún no empezó: se elimina la inscripción sin penalizar historial. Si está en la llave, el servidor la
      // desarma primero (`borrarInscrito`) y el aviso lo dice; si el torneo ya empezó (pestaña vieja, #810), 409.
      let res: Response
      try {
        res = await fetch(`/api/torneos/${tournament.slug}/players/${playerId}/inscripcion`, { method: 'DELETE' })
      } catch (err) {
        void captureError(err, { context: 'organizador-jugadores.eliminar', level: 'error', meta: { playerId } })
        showError('Sin conexión', `Revisa si ${playerName} sigue inscrito antes de reintentar.`)
        await fetchPlayers()
        return false
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string; llaveDesarmada?: boolean }
      if (!res.ok) {
        showError('No se pudo eliminar', data.error || 'No se pudo eliminar la inscripción. Intenta de nuevo.')
        return false
      }
      if (data.llaveDesarmada) showWarning('Jugador eliminado', MENSAJE_LLAVE_DESARMADA)
    }
    await fetchPlayers()
    return true
  }

  const disqualifyPlayer = async (playerId: string) => {
    const _pl = players.find(p => p.id === playerId)
    const playerName = nombreDelInscrito(_pl, 'este jugador')
    const reason = await pedirTexto({
      title: 'Descalificar (DQ)',
      description: `¿Descalificar a ${playerName}?`,
      confirmText: 'Descalificar (DQ)',
      variant: 'danger',
      campo: { etiqueta: 'Motivo (opcional)', maxLength: MOTIVO_DQ_MAX },
    })
    if (reason === null) return // canceló
    let res: Response
    try {
      res = await fetch('/api/game', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'disqualify_player',
          tournament_id: tournament.id,
          player_id: playerId,
          reason: reason || null,
        }),
      })
    } catch (err) {
      void captureError(err, { context: 'organizador-jugadores.descalificar', level: 'error', meta: { playerId } })
      // Sin respuesta no se sabe si quedó descalificado: se relee la lista en vez de afirmar que no.
      showError('Sin conexión', `Revisa el estado de ${playerName} antes de reintentar.`)
      await fetchPlayers()
      return
    }
    const data = (await res.json().catch(() => ({}))) as RespuestaDelRetiro
    if (!res.ok) {
      showError('Error', data.error || 'No se pudo descalificar al jugador.')
      return
    }
    avisarRetiro(toastDelRetiro('Jugador descalificado (DQ)', `${playerName} fue marcado como descalificado.`, data.llave, nombreDe))
    await fetchPlayers()
  }

  /**
   * Inscribe varios invitados de una vez («Varios»). Va uno por uno, en orden, para respetar el cupo que valida el
   * servidor: si el torneo se llena a mitad de camino, el resto no se intenta. Devuelve cuántos entraron y las
   * líneas que no, cada una con su motivo, para que queden escritas en el campo y no haya que adivinar cuáles
   * fueron (re-pegar la lista entera duplicaba a los que sí entraron). El éxito lo dice la hoja (`role="status"`);
   * acá solo se avisa cuando no entró ninguno.
   */
  const inscribirBatch = async (
    entries: LineaDeLaLista[],
    selectedCat: string,
  ): Promise<ResultadoDeInscribir> => {
    if (entries.length === 0) return { agregados: 0, fallidas: [] }
    setLoading(true)
    const catId = selectedCat || categories[0]?.id || null
    let agregados = 0
    const fallidas: LineaFallida[] = []
    const sinSuTee: string[] = []

    try {
      for (let k = 0; k < entries.length; k++) {
        const entry = entries[k]
        const name = entry.name.trim()
        if (!name) continue
        panel?.setProgresoDelLote({ van: k + 1, total: entries.length })

        try {
          const res = await fetch(`/api/torneos/${tournament.slug}/players`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...(entry.userId ? { mode: 'registered', userId: entry.userId } : { mode: 'guest', guestName: name, handicapIndex: entry.hcp }),
              categoryId: entry.categoriaId ?? catId, teeId: entry.teeId,
            }),
          })
          if (res.ok) {
            agregados++
            const data = await res.json().catch(() => ({}))
            if (data?.teeSinGuardar) sinSuTee.push(name)
          } else {
            const data = await res.json().catch(() => ({}))
            if (data?.error === 'tournament_full') {
              // Lleno: los que quedan tampoco entran, y quedan todos escritos.
              for (const resto of entries.slice(k)) fallidas.push({ ...resto, motivo: 'cupo lleno' })
              break
            }
            if (data?.error === 'rate_limited') {
              // El tope por hora corta a todos los que siguen: insistir solo gasta más intentos.
              for (const resto of entries.slice(k)) fallidas.push({ ...resto, motivo: 'muchas altas seguidas; espera un rato y toca Agregar' })
              break
            }
            fallidas.push({ ...entry, motivo: data?.message || 'no se pudo inscribir' })
          }
        } catch {
          // Sin respuesta no se sabe si el servidor lo inscribió (señal mala en cancha): antes de reintentar hay que
          // mirar la lista, porque el servidor no deduplica invitados por nombre.
          fallidas.push({ ...entry, motivo: 'sin conexión; revisa si ya aparece inscrito antes de reintentar' })
        }
      }

      await fetchPlayers()

      if (sinSuTee.length > 0) {
        showWarning('Inscritos sin su tee', `Elige el tee de ${sinSuTee.join(', ')} en la lista.`, { duration: 12_000 })
      }
      if (agregados === 0 && fallidas.length > 0) {
        showError('No se agregó ninguno', `${fallidas[0].name}: ${fallidas[0].motivo}`)
      }
    } finally {
      panel?.setProgresoDelLote(null)
      setLoading(false)
    }
    return { agregados, fallidas }
  }

  // Traer de otro torneo y la lista con los equipos escritos inscriben sin pasar por el equipo elegido en el formulario.
  const altaDeLote = panel?.altaDeLote
  useEffect(() => { if (altaDeLote) altaDeLote.current = inscribirBatch })

  return {
    players, setPlayers, loading,
    fetchPlayers, inscribirPlayer, inscribirGuest, inscribirBatch, withdrawPlayer, disqualifyPlayer,
    confirmModalProps: modalProps,
  }
}
