// Edición inline del handicap de inscripción: en la tabla de jugadores del panel (antes de iniciar y en juego)
// y en Scoring → Resumen. La celda es `CeldaHandicapInscrito`.
// Persistencia vía la ruta del servidor (`updatePlayerHandicap`), que con el torneo
// iniciado lleva la corrección a la tarjeta del grupo y al hándicap del equipo.
// El caller decide qué refrescar al guardar (roster local + board del Resumen, que
// reparte golpes con este número) y qué recargar si otro cambio llegó primero.

import { useCallback, useMemo, useRef, useState } from 'react'
import { useToast } from '@/hooks/useToast'
import { captureError } from '@/lib/error-tracking'
import {
  HandicapCambiadoError,
  HandicapNoGuardadoError,
  updatePlayerHandicap,
} from '@/lib/data/tournaments/scoring'
import {
  courseDataDeInscripcion,
  esHandicapDeInscripcionValido,
  MENSAJE_HANDICAP_UN_DECIMAL,
  mensajeHandicapFueraDeRango,
  parsearHandicap,
  presentacionHandicapInscrito,
  rangoDeHandicapDeInscripcion,
  textoCampoHandicap,
  tieneUnDecimalComoMaximo,
} from '@/golf/handicap-index-range'

/**
 * Editar por el HCP (torneo WHS, «escribes uno, sale el otro»): el comité escribe el HCP de 18 hoyos y se guarda el
 * índice que lo da con su tee (`indiceDesdeHcpVisibleDelInscrito`). Mismo guardado, misma ruta, misma validación.
 */
export interface EdicionPorHcp {
  /** El HCP que se ve hoy (null si no hay): escribir el mismo conserva el índice inscrito, no lo mueve al centro. */
  actual: number | null
  /** HCP entero → índice que lo da; null si ninguno. */
  aIndice: (hcp: number) => number | null
}

/** Qué casilla de la fila se edita: la del índice inscrito (o el HCP en raw) o la del HCP derivado. */
export type CampoEditado = 'inscrito' | 'hcp'

interface UseHcpEditorArgs {
  slug: string
  onSaved: (playerId: string, value: number) => void
  /** `tournaments.hcp_calc_mode`: en WHS la columna guarda el ÍNDICE; en raw, el course handicap. */
  hcpCalcMode: string | null | undefined
  /** Cancha de la ronda 1: en raw el rango creíble sale de SU fórmula. */
  course: Parameters<typeof courseDataDeInscripcion>[0]
  /** Otro cambio del mismo hándicap llegó primero (409): recargar lo que muestra el panel. */
  onConflicto: () => void
}

export function useHcpEditor({ slug, onSaved, hcpCalcMode, course, onConflicto }: UseHcpEditorArgs) {
  const { showError, showSuccess, showWarning } = useToast()
  const [editingId, setEditingId] = useState<string | null>(null)
  const editandoRef = useRef<string | null>(null)
  const [editValue, setEditValue] = useState('')
  const [campo, setCampo] = useState<CampoEditado>('inscrito')
  // La conversión del HCP abierto; null = se edita lo inscrito tal cual.
  const porHcpRef = useRef<EdicionPorHcp | null>(null)
  // Lo que el organizador VIO al abrir el editor: la ruta lo exige para no pisar otro cambio.
  const [esperado, setEsperado] = useState<number | null>(null)
  // El texto con que se abrió: salir (blur) sin cambiarlo no guarda ni avisa (tocar por error la celda de otro jugador).
  // Enter con el mismo número SÍ guarda: es el reintento que re-propaga a tarjeta, equipo y tabla de SI.
  const [textoInicial, setTextoInicial] = useState('')
  // Blur y Enter llaman los dos a `save`: el segundo, con el mismo esperado, sería un 409 falso.
  // El ref corta la reentrada en el mismo tick; `guardando` deshabilita el input y lo muestra.
  // Ambos son POR JUGADOR: mientras se guarda A (blur) el organizador ya puede estar editando B.
  const enVuelo = useRef(new Set<string>())
  const [guardando, setGuardando] = useState<ReadonlySet<string>>(() => new Set())

  // Rango desde la fuente única `@/golf/handicap-index-range`: índice (−10..54)
  // en WHS; en raw, también la imagen de ese rango por la fórmula de la cancha,
  // porque ahí la columna guarda un course handicap que pasa de 54 legítimamente.
  const rango = useMemo(
    () => rangoDeHandicapDeInscripcion(hcpCalcMode, courseDataDeInscripcion(course)),
    [hcpCalcMode, course],
  )

  // Rótulo y formato del panel (Índice en WHS, HCP en el resto): el editor habla igual que la columna.
  const { rotulo, enFrase, formatear } = useMemo(() => presentacionHandicapInscrito(hcpCalcMode), [hcpCalcMode])

  const cancel = useCallback(() => {
    editandoRef.current = null
    setEditingId(null)
  }, [])
  const cerrarSi = useCallback((playerId: string) => {
    if (editandoRef.current === playerId) editandoRef.current = null
    setEditingId((id) => (id === playerId ? null : id))
  }, [])

  // Guardados cuya tarjeta quedó pendiente: al tocar el número y salir se reintenta aunque el texto no cambie.
  const pendientes = useRef(new Set<string>())

  const save = useCallback(
    async (playerId: string) => {
      if (enVuelo.current.has(playerId)) return
      // "+2" (notación del golf) y "-2" (como lo guarda la app) son el mismo plus.
      const escrito = parsearHandicap(editValue)
      const porHcp = porHcpRef.current
      let value = escrito
      if (porHcp) {
        // El HCP es entero: con decimales o sin índice que lo dé con su tee, no se adivina.
        const indice = !Number.isInteger(escrito) ? null
          : escrito === porHcp.actual && esperado != null ? esperado
          : porHcp.aIndice(escrito)
        if (indice == null) {
          showWarning('HCP inválido', Number.isInteger(escrito) ? 'Con su tee, ningún índice da ese HCP.' : 'Escribe un HCP entero (14, o +2 si es plus).')
          cerrarSi(playerId)
          return
        }
        value = indice
      }
      if (!esHandicapDeInscripcionValido(value, rango)) {
        showWarning(`${rotulo} inválido`, mensajeHandicapFueraDeRango(rango))
        cerrarSi(playerId)
        return
      }
      // La columna es numeric(4,1): "12.45" se guardaría 12.5 y la tarjeta quedaría con otro número.
      if (!tieneUnDecimalComoMaximo(value)) {
        showWarning(`${rotulo} inválido`, MENSAJE_HANDICAP_UN_DECIMAL)
        cerrarSi(playerId)
        return
      }
      enVuelo.current.add(playerId)
      setGuardando((s) => new Set(s).add(playerId))
      try {
        // El que quedó en la base (lo devuelve la ruta), no el tipeado.
        let { value: guardado, tarjetaPendiente } = await updatePlayerHandicap(slug, playerId, value, esperado, rango)
        // El número quedó, la tabla de SI de su match no: re-guardar el mismo la vuelve a fijar. Un reintento automático.
        if (tarjetaPendiente) {
          tarjetaPendiente = await updatePlayerHandicap(slug, playerId, guardado, guardado, rango)
            .then((r) => r.tarjetaPendiente)
            .catch(() => true)
        }
        onSaved(playerId, guardado)
        if (tarjetaPendiente) {
          pendientes.current.add(playerId)
          showWarning(`${rotulo} guardado, falta su tarjeta`, 'No se alcanzó a ajustar su match. Revisa la señal, toca el número y confirma para reintentar.')
        } else {
          pendientes.current.delete(playerId)
          showSuccess(`${porHcp ? 'HCP' : rotulo} actualizado`, '', { duration: 1500 })
        }
      } catch (e) {
        if (e instanceof HandicapCambiadoError) {
          showWarning('Otro cambio llegó primero', 'Recargamos los datos: revisa y vuelve a intentarlo.')
          onConflicto()
        } else if (e instanceof HandicapNoGuardadoError) {
          // El servidor dice por qué (rango, decimales, demasiados cambios seguidos).
          showError('No se guardó', e.message)
        } else {
          void captureError(e, { context: 'scoring.useHcpEditor.save', meta: { playerId } })
          showError('Error', `No se pudo actualizar el ${enFrase}.`)
        }
      } finally {
        enVuelo.current.delete(playerId)
        setGuardando((s) => {
          const n = new Set(s)
          n.delete(playerId)
          return n
        })
        // Cierra SU editor; si el organizador ya abrió otra fila, esa queda abierta.
        cerrarSi(playerId)
      }
    },
    [cerrarSi, editValue, enFrase, esperado, onConflicto, onSaved, rango, rotulo, showError, showSuccess, showWarning, slug],
  )

  /** Al perder el foco: sin cambios cierra (salvo que falte su tarjeta, ahí reintenta); con cambios guarda. */
  const salir = useCallback(
    (playerId: string) => {
      if (enVuelo.current.has(playerId)) return
      // El navegador puede avisar que la casilla perdió el foco al desmontarla tras guardar: ya no se edita.
      if (editandoRef.current !== playerId) return
      if (editValue.trim() === textoInicial && !pendientes.current.has(playerId)) cerrarSi(playerId)
      else void save(playerId)
    },
    [cerrarSi, editValue, save, textoInicial],
  )

  /** `porHcp`: se abre la casilla del HCP (torneo WHS); sin él, la del índice inscrito. */
  const startEdit = useCallback((playerId: string, current: number | null, porHcp?: EdicionPorHcp) => {
    // En el iPhone tocar otro número puede no avisar que la casilla anterior perdió el foco: se guarda acá.
    const abierta = editandoRef.current
    if (abierta !== null && abierta !== playerId) salir(abierta)
    editandoRef.current = playerId
    setEditingId(playerId)
    setEsperado(current)
    porHcpRef.current = porHcp ?? null
    setCampo(porHcp ? 'hcp' : 'inscrito')
    // Se precarga exactamente como se muestra ("+2.0"), no como lo guarda la base ("-2").
    const texto = porHcp ? textoCampoHandicap(porHcp.actual) : current == null ? '' : formatear(current)
    setEditValue(texto)
    setTextoInicial(texto)
  }, [formatear, salir])

  return { editingId, campo, editValue, setEditValue, startEdit, cancel, save, salir, guardando }
}

export type UseHcpEditorReturn = ReturnType<typeof useHcpEditor>
